import json
import pathlib
import tempfile
import unittest
from unittest.mock import patch, Mock
import runner as r
import m2d_evidence_migrate as m

class API:
    def __init__(self, pages): self.pages=pages;self.calls=0
    def page(self,n,per_page=100): self.calls+=1;return self.pages[n-1]

def rows(n,offset=0):return [dict(id=i+offset+1,size_in_bytes=1) for i in range(n)]

def pages(total,records):return [dict(total_count=total,artifacts=records[i:i+100]) for i in range(0,len(records),100)]+[dict(total_count=total,artifacts=[])]

class RunnerTests(unittest.TestCase):
    def test_complete(self):
        a=API(pages(101,rows(101)));self.assertEqual(r.inventory(a)[::2],(101,True));self.assertEqual(a.calls,3)
    def test_three_missing_twice(self):
        a=API(pages(103,rows(100)));n,rs,c=r.inventory(a);self.assertEqual((n,len(rs),c),(103,100,False));self.assertEqual(a.calls,4)
    def test_duplicates_fail(self):
        a=API(pages(101,rows(100)+[dict(id=1,size_in_bytes=1)]))
        with self.assertRaises(RuntimeError):r.inventory(a)
    def test_changed_counts_fail(self):
        a=API([dict(total_count=101,artifacts=rows(100)),dict(total_count=100,artifacts=[])])
        with self.assertRaises(RuntimeError):r.inventory(a)
    def test_no_mutation_or_other_repo_path(self):
        a=r.ReadOnlyAPI('token',9999999999)
        for suffix in ['/../runs/1','/1/delete','?per_page=100&page=0','/1?foo=bar','https://example.com']:
            with self.assertRaises(RuntimeError):a.get(suffix)
    def test_primary_reserve(self):
        a=r.ReadOnlyAPI('token',1000,clock=lambda:10);a.limit=1000;a.remaining=200;a.reset=100
        with self.assertRaises(r.QuotaStop):a.budget()
    def test_deadline(self):
        a=r.ReadOnlyAPI('token',10,clock=lambda:10)
        with self.assertRaises(r.QuotaStop):a.budget()
    def test_transient_get_without_rate_headers_retries_once(self):
        headers=[('X-RateLimit-Limit','1000'),('X-RateLimit-Remaining','900'),('X-RateLimit-Reset','100')]
        def connection(status, hdr):
            conn=Mock();resp=conn.getresponse.return_value
            resp.status=status;resp.getheaders.return_value=hdr;resp.read.return_value=b'{}';resp.will_close=False
            return conn
        failing=connection(502,[]);success=connection(200,headers)
        a=r.ReadOnlyAPI('token',100,clock=lambda:10,sleep=lambda _:None)
        with patch.object(a,'budget'),patch.object(r.http.client,'HTTPSConnection',side_effect=[failing,success]) as factory:
            self.assertEqual(a.get('/123')[0],200)
            self.assertEqual(factory.call_count,2)
            self.assertEqual(a.remaining,900)
        a=r.ReadOnlyAPI('token',100,clock=lambda:10,sleep=lambda _:None)
        with patch.object(a,'budget'),patch.object(r.http.client,'HTTPSConnection',side_effect=[connection(200,[]),connection(200,[])]) as factory:
            with self.assertRaisesRegex(RuntimeError,'missing rate headers'):a.get('/123')
            self.assertEqual(factory.call_count,2)
        a=r.ReadOnlyAPI('token',100,clock=lambda:10,sleep=lambda _:None)
        with patch.object(a,'budget'),patch.object(r.http.client,'HTTPSConnection',return_value=connection(429,[])) as factory:
            with self.assertRaises(r.QuotaStop):a.get('/123')
            self.assertEqual(factory.call_count,1)
    def test_select_batch(self):
        self.assertEqual(r.select_batch([{'bytes':9},{'bytes':5},{'bytes':1}],2,10),[{'bytes':9},{'bytes':1}])
    def test_same_source_family_is_metadata(self):
        self.assertTrue(r.same_source({'id':'1','family':'x'},{'id':'1','family':'y'}));self.assertFalse(r.same_source({'id':'1'},{'id':'2'}))
    def test_resolve_configured_folder(self):
        with tempfile.TemporaryDirectory() as t:
            p=pathlib.Path(t)/'config';p.write_text('[m2d-evidence]\ntype=drive\nroot_folder_id=example-id\n');self.assertEqual(r.discover_folder(p),'example-id')
    def test_folder_discovery_ambiguous(self):
        with tempfile.TemporaryDirectory() as t:
            p=pathlib.Path(t)/'config';p.write_text('[m2d-evidence]\ntype=drive\n')
            record={'Name':r.FOLDER_NAME,'ID':'test-id','IsDir':True}
            with patch.object(m,'run',return_value=json.dumps([record,record]).encode()):
                with self.assertRaises(RuntimeError):r.discover_folder(p)
    def test_no_deletion_in_receipt(self):
        with tempfile.TemporaryDirectory() as t:
            root=pathlib.Path(t);receipt={'status':'published_verified','files_sha256':{}};(root/'last-publish-receipt.json').write_text(json.dumps(receipt));data={}
            class Drive:
                def used(self):return 0
                def cmd(self,*args):
                    if args[0]=='copyto':data['body']=pathlib.Path(args[1]).read_bytes();return b''
                    return data['body']
            r.persist_receipt(root,Drive(),[],[], '1','1',1)
            self.assertFalse(json.loads(data['body'])['deletion_authorized'])


class PagedAPI:
    def __init__(self, primary, alternate):
        self.data={100:primary,99:alternate}
        self.rounds={100:0,99:0}
    def page(self,n,per_page=100):
        if n==1:self.rounds[per_page]+=1
        rounds=self.data[per_page]
        total,items=rounds[min(self.rounds[per_page]-1,len(rounds)-1)]
        return {'total_count':total,'artifacts':items[(n-1)*per_page:n*per_page]}

class InventoryAuditTests(unittest.TestCase):
    def test_complete_primary_needs_no_alternate(self):
        a=PagedAPI([(101,rows(101))],[(0,[])])
        n,items,complete,d=r.audit_inventory(a)
        self.assertEqual((n,len(items),complete,d['status']),(101,101,True,'complete'))
        self.assertEqual(a.rounds[99],0)

    def test_stable_shortfall_remains_blocked(self):
        data=[(101,rows(100))]
        n,items,complete,d=r.audit_inventory(PagedAPI(data,data))
        self.assertEqual((n,len(items),complete),(101,100,False))
        self.assertEqual((d['status'],d['alternate_stable'],d['alternate_enumerated']),
                         ('inventory_discrepancy',True,100))

    def test_only_stable_complete_superset_can_recover(self):
        a=PagedAPI([(101,rows(100))],[(101,rows(101))])
        n,items,complete,d=r.audit_inventory(a)
        self.assertEqual((n,len(items),complete,d['status']),(101,101,True,'alternate_complete'))
        self.assertEqual(a.rounds[99],2)

    def test_conflict_or_missing_primary_id_blocks_recovery(self):
        changed=rows(101);changed[0]['size_in_bytes']=2
        for alternate in (changed,rows(101,offset=1)):
            with self.subTest(alternate=alternate[0]):
                _,_,complete,d=r.audit_inventory(PagedAPI([(101,rows(100))],[(101,alternate)]))
                self.assertFalse(complete)
                self.assertEqual(d['status'],'inventory_discrepancy')

    def test_unstable_alternate_or_changed_total_blocks_recovery(self):
        for alternate in ([(101,rows(101)),(101,rows(101,1))],[(102,rows(102))]):
            with self.subTest(alternate=alternate[0][0]):
                _,_,complete,d=r.audit_inventory(PagedAPI([(101,rows(100))],alternate))
                self.assertFalse(complete)
                self.assertIn(d['status'],('alternate_unstable','inventory_discrepancy'))

    def test_readonly_api_allows_only_known_page_sizes(self):
        a=r.ReadOnlyAPI('token',9999999999)
        with self.assertRaises(RuntimeError):a.page(1,98)
        with self.assertRaises(RuntimeError):a.page(0,99)

class CampaignTests(unittest.TestCase):
    def test_progress_and_remaining_required(self):
        self.assertTrue(r.continuation_allowed('migrate',1,[{'bytes':1}]))
        self.assertFalse(r.continuation_allowed('migrate',0,[{'bytes':1}]))
        self.assertFalse(r.continuation_allowed('migrate',1,[]))
        self.assertFalse(r.continuation_allowed('migrate',1,[{'bytes':r.SOURCE_CAP+1}]))
        self.assertFalse(r.continuation_allowed('pilot',1,[{'bytes':1}]))
        self.assertFalse(r.continuation_allowed('survey',1,[{'bytes':1}]))

    def test_output_contains_only_boolean(self):
        with tempfile.TemporaryDirectory() as temp:
            output=pathlib.Path(temp)/'output'
            with patch.dict('os.environ',{'GITHUB_OUTPUT':str(output)}):
                r.write_continuation(True)
                r.write_continuation(False)
            self.assertEqual(output.read_text(),'continue_campaign=true\ncontinue_campaign=false\n')

class DispatchWireTests(unittest.TestCase):
    def test_actual_dispatch_payload_uses_string_inputs(self):
        import re
        import subprocess
        workflow = (pathlib.Path(__file__).resolve().parents[2] / '.github/workflows/evidence-maintenance.yml').read_text()
        self.assertIn("options: ['1', '2', '3', '4', '5', '6', '7', '8']", workflow)
        self.assertIn("inputs.remaining_runs != '1'", workflow)
        command = re.search(r"^          (jq -n .+?\n\s+'.+?') \|$", workflow, re.M)
        self.assertIsNotNone(command)
        sha = 'a' * 40
        for left in range(2, 9):
            for batches in range(1, 5):
                with self.subTest(left=left, batches=batches):
                    raw = subprocess.check_output(['bash', '-euc', command.group(1)],
                        env={**__import__('os').environ, 'GITHUB_SHA':sha,
                             'MAX_BATCHES':str(batches), 'RUNS_LEFT':str(left)})
                    self.assertEqual(json.loads(raw), {'ref':'main','inputs':{
                        'mode':'migrate', 'max_batches':str(batches),
                        'auto_continue':'true', 'remaining_runs':str(left-1),
                        'campaign_sha':sha}})
