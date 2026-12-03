import json
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import execution
import ops
from test_ops import fixture, put, commit
import tempfile

class ExecutionTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.repo,self.ds=fixture(Path(self.tmp.name))
        self.notes={'schema':'M2DOpsNotes/0.1','authority':'agent_assertion_not_verified'}
    def capture(self):
        return ops.seal(ops.snapshot(self.repo,'main','development',self.ds,'main'))
    def test_existing_adapter_retains_denominator_and_legacy_candidates(self):
        o=self.capture()
        r=ops.candidates(o,self.notes)
        self.assertEqual(r['candidates'][0]['id'],'DOM-010')
        e=r['execution']
        self.assertEqual(e['total'],3)
        self.assertEqual(len(e['objectives']),3)
        row=next(x for x in e['objectives'] if x['id']=='DOM-004')
        self.assertEqual(row['registeredAxes']['reconciliation'],'done')
        self.assertIn('technicalValidation',row['unsettledAxes'])
        self.assertIn('technicalValidation',ops.context(o,self.notes,'DOM-004')['execution']['unsettledAxes'])
    def test_second_backlog_uses_issue_identity_not_v09_denominator(self):
        o=self.capture()
        issues=[{'number':1,'html_url':'https://github.com/example/product/issues/1','title':'Bedroom','state':'closed','body':'Add a new scene.'},
                {'number':1,'html_url':'https://github.com/example/other/issues/1','title':'Maintenance','state':'open'},
                {'number':2,'pull_request':{},'title':'not an issue'}]
        r=ops.execution_report(o,self.notes,issues)
        self.assertEqual(r['total'],2)
        self.assertEqual(r['objectives'][0]['registeredAxes']['reconciliation'],'unknown')
        self.assertEqual(r['objectives'][0]['unsettledAxes'],{'reconciliation':'unknown'})
        self.assertEqual(r['objectives'][0]['sourceText'],'Add a new scene.')
        self.assertNotEqual(r['objectives'][0]['id'],r['objectives'][1]['id'])
        self.assertEqual(len(o['entries']),3)
        with self.assertRaises(ValueError):
            ops.execution_report(o,self.notes,issues+[issues[0]])
    def test_affinity_and_shared_evidence_are_suggestions(self):
        o=self.capture()
        o['bundles']=[{'id':'price','contract':['DOM-004 save','DOM-010 price','DOM-0100 unrelated'],
                       'consumer':['Admin V5'],'paths':['app/**']}]
        for e in o['entries'][:2]:
            e['evidence']=[{'source':'test run','sha':'a'*40,'detail':e['id']}]
        r=ops.execution_report(o,self.notes)
        self.assertEqual(len(r['evidenceIndex']),1)
        self.assertEqual(len(next(iter(r['evidenceIndex'].values()))['assertions']),2)
        group=next(g for g in r['affinityGroups'] if g['basis']=='gates')
        self.assertEqual(group['members'],['DOM-004','DOM-010'])
        self.assertNotIn('TST-011',group['members'])
        self.assertIn('advisory',r['authority'])
    def test_asserted_relation_surfaces_conflict_not_readiness(self):
        o=self.capture()
        self.notes['edges']=[{'from':'DOM-004','to':'DOM-010','type':'conflicts_with','reason':'fixture conflict','evidence':['fixture']}]
        groups=ops.execution_report(o,self.notes)['affinityGroups']
        g=next(x for x in groups if x['basis']=='asserted_relation')
        self.assertEqual(g['reference'],'conflicts_with')
        self.assertIn('do not group incompatible work',g['agentReview'])
    def test_scope_exact_ref_changed_even_if_content_identical(self):
        o=self.capture()
        self.notes['receipts']=[{'id':'R','destination':'development',
            'scope':{'app/shared.js':o['trees']['development']['app/shared.js']},
            'claim':'test','evidence':['run'],'objectives':['DOM-010'],
            'requiresExactRef':True,'sourceRef':o['refs']['development']}]
        self.assertEqual(ops.check_receipts(o,self.notes)[0]['status'],'exact_ref_matches')
        put(self.repo,'unrelated.md','note');commit(self.repo,'unrelated')
        self.assertEqual(ops.check_receipts(self.capture(),self.notes)[0]['status'],'exact_ref_changed')
        self.notes['receipts'][0].pop('sourceRef')
        self.assertEqual(ops.check_receipts(o,self.notes)[0]['status'],'insufficient_exact_ref')
        self.notes['receipts'][0]['scope']={'missing':None}
        self.assertEqual(ops.check_receipts(o,self.notes)[0]['status'],'insufficient_scope')
    def test_existing_arc_matrix_source_pins(self):
        o=self.capture()
        p='app/shared.js'
        matrix={'schema':'PlanV09ArcObligationMatrix/1','entries':[{'id':'ARC-01','state':'partial',
            'sources':[{'path':p,'blobSha':o['trees']['development'][p][2]}],
            'consumers':[{'scope':'package-specific'}],
            'consumerObligations':[{'assertions':[{'path':'app/same.js','blobSha':o['trees']['development']['app/same.js'][2]}]}],
            'gap':'hosted proof'}]}
        self.assertEqual(execution.arc_view(matrix,o['trees']['development'])[0]['pinStatus'],'declared_pins_match')
        put(self.repo,ops.ARC_MATRIX,json.dumps(matrix));commit(self.repo,'matrix')
        self.assertEqual(ops.execution_report(self.capture(),self.notes)['arcMappings'][0]['pinStatus'],'declared_pins_match')
        put(self.repo,p,'changed');commit(self.repo,'changed')
        self.assertEqual(ops.execution_report(self.capture(),self.notes)['arcMappings'][0]['pinStatus'],'changed_or_missing')
    def test_cmp017_historical_sequence(self):
        # Actual PR numbers and titles from Product 03/12. #871 title does not
        # mention the ID; explicit objective assignment reflects reviewed scope.
        titles=['test(admin): assert dimension accessible names',
                'docs(cmp-017): record dimension control proof',
                'test(cmp-017): verify material picker accessible names',
                'docs(cmp-017): record material association proof',
                'test(cmp-017): verify object content field names',
                'docs(cmp-017): record object field name proof',
                'test(cmp-017): assert stage limit error feedback',
                'docs(cmp-017): record stage limit feedback proof',
                'test(cmp-017): verify polite save feedback region',
                'docs(cmp-017): record polite save feedback proof',
                'test(cmp-017): verify service load alert role',
                'docs(cmp-017): record service alert proof']
        history=[{'number':871+i,'title':t,'objectives':['CMP-017']} for i,t in enumerate(titles)]
        r=execution.fragmentation(history)
        self.assertEqual(len(r),1)
        self.assertEqual(r[0]['testPRs'],list(range(871,882,2)))
        self.assertEqual(r[0]['documentationPRs'],list(range(872,883,2)))
        self.assertEqual(len(r[0]['potentialPairs']),6)
        self.assertEqual(execution.fragmentation([{'number':1,'title':'test: no identity'},{'number':2,'title':'docs: no identity'}]),[])
if __name__=='__main__':
    unittest.main()
