import unittest
from unittest.mock import patch

from tools import development_public_menu_semantic_audit as audit


class MainLineageTest(unittest.TestCase):
    def test_accepts_same_or_descendant_main(self):
        for current in (audit.MAIN, "new-main"):
            with self.subTest(current=current), patch.object(audit, "git", side_effect=[current, audit.MAIN]) as git:
                self.assertEqual(audit.verify_main_lineage(), current)
                self.assertEqual(git.call_args_list[1].args, ("merge-base", audit.MAIN, current))

    def test_rejects_rewritten_main(self):
        with patch.object(audit, "git", side_effect=["new-main", "other-base"]):
            with self.assertRaisesRegex(RuntimeError, "HISTORIC_MAIN_NOT_ANCESTOR"):
                audit.verify_main_lineage()

    def test_missing_history_fails_closed(self):
        with patch.object(audit, "git", side_effect=RuntimeError("GIT_COMMAND_FAILED")):
            with self.assertRaisesRegex(RuntimeError, "GIT_COMMAND_FAILED"):
                audit.verify_main_lineage()


if __name__ == "__main__":
    unittest.main()
