"""Version recording must follow a fully verified Python installation."""

from contextlib import ExitStack, redirect_stdout
from io import StringIO
from pathlib import Path
import json
import re
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
DEPLOYMENT = ROOT / 'addons/oci-finops/deployment/database-installation'
sys.path.insert(0, str(DEPLOYMENT / 'python'))
import finops_addon as addon
import finops_sql as sql


class CapturedInput(StringIO):
    def close(self):
        self.saved = self.getvalue()
        super().close()


class FakeSQLPlus:
    """External process boundary only: capture stdin and return supplied output."""
    def __init__(self, output, returncode=0):
        self.stdin = CapturedInput()
        self.stdout = StringIO(output)
        self.returncode = returncode

    def wait(self):
        return self.returncode


class InstallationVersionTests(unittest.TestCase):
    def setUp(self):
        self.config = json.loads((DEPLOYMENT / 'config/database-install.example.json').read_text())
        self.config['database']['tns_admin'] = '/test/wallet'
        self.output = StringIO()
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.processes = []

    def run_install(self, outputs, *, optional_modules=None, child_demo=False):
        def popen(*args, **kwargs):
            output, code = outputs[len(self.processes)]
            process = FakeSQLPlus(output, code)
            self.processes.append(process)
            return process

        with ExitStack() as stack:
            for name, result in (
                ('validate_database_config', []), ('prompt_yes_no', True),
                ('load_oci_sdk', (None, {}, None)),
                ('read_password_from_vault', 'Offline-Test-Secret-42'),
                ('inspect_admin_bootstrap_state', 'resume_ready'),
                ('execute_resource_preflight', ([{'label': 'Account and subscription APIs',
                    'status': 'LIMITED', 'detail': 'role=CHILD; offline fixture'}] if child_demo else [])),
                ('resource_preflight_passed', True),
                ('resolved_focus_source', {'mode': 'ORACLE_MANAGED', 'region': 'eu-frankfurt-1',
                                           'namespace': 'bling', 'bucket': 'offline-fixture',
                                           'prefix': 'FOCUS Reports', 'realm_domain': 'oraclecloud.com'}),
            ):
                stack.enter_context(patch.object(addon, name, return_value=result))
            stack.enter_context(patch.object(sql.shutil, 'which', return_value='/test/sqlplus'))
            stack.enter_context(patch.object(sql, 'LOG_DIR', Path(self.temp.name)))
            # Keep paths relative to the runner's root for its log message.
            stack.enter_context(patch.object(sql, 'REPO_ROOT', Path(self.temp.name)))
            stack.enter_context(patch.object(sql.subprocess, 'Popen', side_effect=popen))
            stack.enter_context(patch.object(addon, 'DEPLOYMENT_DIR', Path(self.temp.name) / 'deployment'))
            stack.enter_context(redirect_stdout(self.output))
            if optional_modules is not None:
                addon.install_optional_modules(self.config, optional_modules)
            else:
                addon.install_database(self.config, child_demo_skip_commercial=child_demo)

    def test_core_ledger_has_only_version_pk_and_completion_timestamp(self):
        ddl = (DEPLOYMENT / 'sql/install/01_core/01a_create_finops_core_tables.sql').read_text()
        table = re.search(r'CREATE TABLE FINOPS_CORE_INSTALLATION\s*\((.*?)\n\);', ddl, re.S)
        self.assertIsNotNone(table, 'Core must create the installation ledger')
        columns = table.group(1).strip().split(',')
        self.assertEqual(len(columns), 2)
        self.assertRegex(columns[0], r'SOLUTION_VERSION\s+VARCHAR2\(20\)\s+PRIMARY KEY')
        self.assertRegex(columns[1], r'COMPLETED_AT\s+TIMESTAMP WITH TIME ZONE\s+NOT NULL')
        self.assertNotIn('INSERT INTO FINOPS_CORE_INSTALLATION', ddl)

    def test_python_records_version_only_after_module_session_succeeds(self):
        self.run_install([
            ('FINOPS_SQLPLUS_STEPS_COMPLETE\n', 0),
            ('FINOPS_SQLPLUS_STEPS_COMPLETE\n', 0),
        ])
        self.assertEqual(len(self.processes), 2)
        install, record = [p.stdin.saved for p in self.processes]
        self.assertNotIn('INSERT INTO FINOPS_CORE_INSTALLATION', install)
        self.assertIn('@02_providers/OCI/00_ingestion/01_start_oci_focus_pipelines.sql', install)
        self.assertIn('INSERT INTO FINOPS_CORE_INSTALLATION', record)
        self.assertIn("VALUES ('2.0', SYSTIMESTAMP)", record)
        self.assertLess(record.index('USER_OBJECTS'), record.index('INSERT INTO FINOPS_CORE_INSTALLATION'))
        self.assertLess(record.index('USER_ERRORS'), record.index('INSERT INTO FINOPS_CORE_INSTALLATION'))
        self.assertLess(record.index('INSERT INTO FINOPS_CORE_INSTALLATION'), record.index('COMMIT;'))
        self.assertNotIn('@', record.split('CONNECT ', 1)[1].split('\n', 1)[1])
        self.assertNotIn('MERGE', record)

    def test_module_failure_never_submits_version_insert(self):
        with self.assertRaises(sql.DeploymentError):
            self.run_install([('ORA-20910: module verification failed\n', 1)])
        self.assertEqual(len(self.processes), 1)
        self.assertNotIn('INSERT INTO FINOPS_CORE_INSTALLATION', self.processes[0].stdin.saved)

    def test_missing_include_with_zero_exit_never_records_version(self):
        with self.assertRaises(sql.DeploymentError):
            self.run_install([('SP2-0310: unable to open file\nFINOPS_SQLPLUS_STEPS_COMPLETE\n', 0)])
        self.assertEqual(len(self.processes), 1)

    def test_early_success_exit_never_records_version(self):
        with self.assertRaises(sql.DeploymentError):
            self.run_install([('PL/SQL procedure successfully completed.\n', 0)])
        self.assertEqual(len(self.processes), 1)

    def test_registration_failure_prevents_installation_success(self):
        for error in ('ORA-00001: unique constraint violated', 'ORA-20900: invalid objects remain'):
            with self.subTest(error=error):
                self.processes = []
                self.output = StringIO()
                with self.assertRaises(sql.DeploymentError):
                    self.run_install([('FINOPS_SQLPLUS_STEPS_COMPLETE\n', 0), (error+'\n', 1)])
                self.assertEqual(len(self.processes), 2)
                self.assertNotIn('Database installation finished.', self.output.getvalue())

    def test_optional_module_install_does_not_register_solution_again(self):
        self.run_install([('PL/SQL procedure successfully completed.\n', 0)],
                         optional_modules=['oci_budgets'])
        self.assertEqual(len(self.processes), 1)
        commands = self.processes[0].stdin.saved
        self.assertIn('@02_providers/OCI/03_budgets/03_install_oci_budgets.sql', commands)
        self.assertNotIn('FINOPS_CORE_INSTALLATION', commands)

    def test_child_demo_does_not_register_a_full_solution_installation(self):
        self.run_install([('FINOPS_SQLPLUS_STEPS_COMPLETE\n', 0)], child_demo=True)
        self.assertEqual(len(self.processes), 1)
        self.assertNotIn('INSERT INTO FINOPS_CORE_INSTALLATION', self.processes[0].stdin.saved)
        self.assertNotIn('@02_providers/OCI/02_account_contracts/02_install_oci_account_contracts.sql',
                         self.processes[0].stdin.saved)

    def test_oracle_errors_with_zero_exit_also_block_registration(self):
        for error in ('ORA-20910: verification failed', 'PLS-00103: compilation failed'):
            with self.subTest(error=error):
                self.processes = []
                with self.assertRaises(sql.DeploymentError):
                    self.run_install([(error+'\nFINOPS_SQLPLUS_STEPS_COMPLETE\n', 0)])
                self.assertEqual(len(self.processes), 1)


if __name__ == '__main__':
    unittest.main()
