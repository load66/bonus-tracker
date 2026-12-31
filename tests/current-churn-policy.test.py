"""Verify a policy refresh can never infer or publish new eligibility rules."""
import copy
import datetime as dt
import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("watch", Path(__file__).resolve().parents[1] / "scripts/update-churn-policies.py")
watch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(watch)

class PublicPolicyTests(unittest.TestCase):
    def test_refresh_preserves_reviewed_terms(self):
        now = dt.datetime(2026, 10, 11, tzinfo=dt.timezone.utc)
        row = {"officialUrl": "https://www.usbank.com/synthetic/", "reviewedHash": "a"*64,
               "expiresAt": "2026-12-31", "rules": [{"basis": "bonus-received", "periodValue": 6}]}
        baseline = {"schemaVersion": 1, "records": [row]}
        for expected, value in [("verified", "a"*64), ("changed", "b"*64)]:
            data = watch.refresh(copy.deepcopy(baseline), now, lambda _: value)
            r = data["records"][0]
            self.assertEqual(r["status"], expected)
            self.assertEqual(r["rules"], row["rules"])
            self.assertEqual(r["reviewedHash"], row["reviewedHash"])
            self.assertEqual(r["checkedAt"], now.isoformat())
        def fail(_):
            raise OSError("Synthetic offline")
        self.assertEqual(watch.refresh(copy.deepcopy(baseline), now, fail)["records"][0]["status"], "unavailable")
        self.assertEqual(watch.refresh(copy.deepcopy(baseline), dt.datetime(2027,1,1,tzinfo=dt.timezone.utc), fail)["records"][0]["status"], "expired")
    def test_public_document_hash(self):
        p = "Synthetic bank eligibility terms " * 80
        self.assertEqual(watch.document_hash("<p>"+p+"</p><script>var x=1</script>"),
                         watch.document_hash("<p>"+p+"</p><script>var x=2</script>"))
        self.assertNotEqual(watch.document_hash("<p>"+p+"</p>"), watch.document_hash("<p>"+p+"changed</p>"))
        with self.assertRaises(ValueError):
            watch.document_hash("<p>Incomplete</p>")
    def test_trusted_urls(self):
        self.assertTrue(watch.official_url("https://accountoffers.wellsfargo.com/checkingoffer/"))
        for url in ["http://www.usbank.com/", "https://www.usbank.com.evil.test/", "https://user@www.usbank.com/", "https://www.usbank.com:444/"]:
            self.assertFalse(watch.official_url(url))

if __name__ == "__main__":
    unittest.main()
