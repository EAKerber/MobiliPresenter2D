import unittest
from cleanup_review import public_failure_code


class PublicFailureTests(unittest.TestCase):
    def test_codes_never_include_exception_text(self):
        self.assertEqual(public_failure_code(RuntimeError("invalid_grant SECRET")), "drive_auth")
        self.assertEqual(public_failure_code(RuntimeError("SECRET")), "unclassified")
        self.assertEqual(public_failure_code(ValueError("Drive identity sentinel mismatch SECRET")), "drive_identity")

    def test_transport(self):
        self.assertEqual(public_failure_code(RuntimeError("HTTP 503 SECRET")), "transport")


if __name__ == "__main__":
    unittest.main()
