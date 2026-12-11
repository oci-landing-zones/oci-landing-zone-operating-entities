"""Shared transient-state waiting contract for both native input layouts."""
import unittest
from test_focus_source_formats import INTERNAL, preprocess


class TransientWaitTests(unittest.TestCase):
    def test_recovery_wait_variables_belong_to_the_active_file_worker(self):
        text = (INTERNAL / '04_install_recovery.sql').read_text()
        declarations = text.split('CREATE OR REPLACE PROCEDURE OCI_FOCUS_RECOVER_ACTIVE_FILE', 1)[1].split('\nBEGIN', 1)[0]
        self.assertIn('L_WAIT_TIMED_OUT BOOLEAN;', declarations)
        self.assertIn('L_ROW_WAIT_STARTED NUMBER;', declarations)

    def test_wait_checkpoint_is_shared_and_bounded(self):
        text = (INTERNAL / '02a_install_remediation_api.sql').read_text()
        self.assertIn('L_POLL_SECONDS CONSTANT PLS_INTEGER := 5;', text)
        self.assertIn('L_MAX_SECONDS CONSTANT PLS_INTEGER := 60;', text)
        self.assertIn("L_ORACLE_STATUS NOT IN ('RUNNING','PENDING')", text)
        self.assertIn('IF L_COUNT = 1 THEN P_ORACLE_STATUS := L_STATUS; END IF;', text)
        self.assertIn('DBMS_LOCK.SLEEP(LEAST(L_POLL_SECONDS, L_MAX_SECONDS-L_ELAPSED));', text)
        branches = [preprocess(text, count).split('  PROCEDURE CHECK_FILE_WITH_WAIT(', 2)[2].split('  END CHECK_FILE_WITH_WAIT;', 1)[0] for count in (49, 53)]
        self.assertEqual(*branches)

    def test_both_row_loops_wait_before_starting_a_transaction(self):
        for count in (49, 53):
            for name in ('03_install_row_remediation.sql', '04_install_recovery.sql'):
                text = preprocess((INTERNAL / name).read_text(), count)
                loop = text[text.index('FOR S IN (SELECT ROWIDTOCHAR(ROWID)'):]
                with self.subTest(count=count, worker=name):
                    self.assertLess(loop.index('CHECK_FILE_WITH_WAIT('), loop.index('SAVEPOINT REMED_ROW;'))
                    timeout = loop.split('IF L_WAIT_TIMED_OUT THEN', 1)[1].split('END IF;', 1)[0]
                    self.assertIn('OCI_FOCUS_REMED_MUTEX.LEAVE;', timeout)
                    self.assertIn('RETURN;', timeout)
                    self.assertNotIn('DELETE FROM OCI_FOCUS_REMED_STAGE', timeout)
        recovery = (INTERNAL / '04_install_recovery.sql').read_text()
        self.assertIn('L_ROW_WAIT_STARTED := NULL;', recovery)
        self.assertEqual(recovery.count('CHECK_FILE_WITH_WAIT('), 2)

    def test_adapter_keeps_the_shared_stage_reserved_after_timeout(self):
        text = (INTERNAL / '05_install_reporting_adapter.sql').read_text()
        self.assertIn('FUNCTION DEFER_WAITING_FILE RETURN BOOLEAN', text)
        self.assertRegex(text, r'OCI_FOCUS_RECOVER_ACTIVE_FILE;\s+IF DEFER_WAITING_FILE THEN')
        self.assertEqual(text.count('IF DEFER_WAITING_FILE THEN'), 2)
        self.assertIn("F.FILE_STATE='DEFERRED'", text)
        self.assertIn("F.ERROR_MESSAGE LIKE 'Transient Oracle state wait timed out:%'", text)


if __name__ == '__main__':
    unittest.main()
