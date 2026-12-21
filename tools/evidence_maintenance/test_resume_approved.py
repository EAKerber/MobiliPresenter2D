import unittest
from unittest.mock import patch
import resume_approved as resume
import dispatch_approved as dispatch


class ResumeTests(unittest.TestCase):
    def test_restricts_to_original_unfinished_ids(self):
        selected = [{'id': '1'}, {'id': '381'}, {'id': '382'}]
        candidates = {'1': {'artifact': selected[0]}, '381': {'artifact': selected[1]}}
        with patch.object(resume.runner, 'same_source', return_value=True):
            with patch.object(resume, 'execution') as execution:
                execution.require.side_effect = lambda ok, msg: None if ok else self.fail(msg)
                self.assertEqual(resume.remaining(selected, candidates, {str(i) for i in range(1, 381)}, {str(i) for i in range(1, 381)}), [selected[1]])

    def test_unresolved_intent_rejected(self):
        with self.assertRaisesRegex(RuntimeError, 'unresolved deletion intent'):
            resume.remaining([], {}, set(), {'1'})

    def test_dispatch_requires_correct_context(self):
        with patch.dict('os.environ', {}, clear=True):
            with self.assertRaisesRegex(RuntimeError, 'wrong execution context'):
                dispatch.main()


if __name__ == '__main__':
    unittest.main()
