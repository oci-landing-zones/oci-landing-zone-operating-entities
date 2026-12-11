"""Shared duplicate policy and provenance contract for both native formats."""
import re
import unittest
from test_focus_source_formats import INTERNAL, SQL, preprocess


class SameFileDuplicateTests(unittest.TestCase):
    def test_provenance_key_records_both_original_and_qualified_references(self):
        ddl = (INTERNAL / '01_create_oci_storage.sql').read_text()
        key = ddl.split('CONSTRAINT OCI_FOCUS_REMED_ROW_PK PRIMARY KEY', 1)[1].split('),', 1)[0]
        self.assertIn('ORIGINAL_REFERENCE, FINAL_REFERENCE', key)

    def test_duplicate_decision_is_shared_and_compares_complete_row_evidence(self):
        sql = (INTERNAL / '02a_install_remediation_api.sql').read_text()
        decisions = []
        for count in (49, 53):
            native = preprocess(sql, count)
            body = native.rsplit('  PROCEDURE INSERT_ROW(', 1)[1].split('  END INSERT_ROW;', 1)[0]
            decision = body.split('    L_FINAL := L_ORIGINAL;', 1)[1]
            decision = re.sub(r'\bX_REFERENCENUMBER\b', 'OCI_REFERENCENUMBER', decision)
            decisions.append(decision)
            self.assertIn('FOR R IN (', decision)
            self.assertIn('DBMS_LOB.COMPARE(L_RAW,R.RAW_ROW_JSON)=0', decision)
            self.assertIn('-20877', decision)
            self.assertIn('JSON_OBJECT(* RETURNING CLOB)', body)
            self.assertNotIn('COMMIT;', body)
        self.assertEqual(*decisions)

    def test_both_workers_send_identical_duplicates_to_manual_review(self):
        for filename in ('03_install_row_remediation.sql', '04_install_recovery.sql'):
            text = (INTERNAL / filename).read_text()
            self.assertIn('L_ERROR_CODE NOT IN (-20810,-20872,-20873,-20877)', text)
            self.assertNotIn('CHECK_FILE_WITH_WAIT', text)
        verifier = (SQL / '02_providers/OCI/00_ingestion/verify/00_verify_oci_ingestion.sql').read_text()
        self.assertIn("C.POSITION=6 AND C.COLUMN_NAME='FINAL_REFERENCE'", verifier)
        self.assertIn('L_ROW_KEYS <> 9', verifier)


if __name__ == '__main__':
    unittest.main()
