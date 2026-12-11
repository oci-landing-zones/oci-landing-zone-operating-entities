"""Source-format selection and native-schema regression checks."""
from contextlib import redirect_stdout
from copy import deepcopy
from io import StringIO
from pathlib import Path
import hashlib
import json
import re
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
DEPLOYMENT = ROOT / 'addons/oci-finops/deployment/database-installation'
SQL = DEPLOYMENT / 'sql/install'
INTERNAL = SQL / '02_providers/OCI/00_ingestion/internal'
sys.path.insert(0, str(DEPLOYMENT / 'python'))
import finops_addon as addon
import finops_sql as sql
import test_installation_version as lifecycle


def preprocess(text, count):
    """Select only the feature's simple conditional-compilation branches."""
    output = []
    active = True
    stack = []
    for line in text.splitlines(keepends=True):
        stripped = line.strip()
        if stripped == '$IF $$finops_focus_columns = 53 $THEN':
            stack.append(active)
            active = active and count == 53
        elif stripped == '$ELSE':
            active = stack[-1] and not active
        elif stripped == '$END':
            active = stack.pop()
        elif active:
            output.append(line)
    if stack:
        raise AssertionError('Unbalanced source-format directives')
    return ''.join(output)


class SourceFormatTests(unittest.TestCase):
    def test_native_53_runs_oac_start_and_full_version_recording(self):
        harness = lifecycle.InstallationVersionTests()
        harness.setUp()
        self.addCleanup(harness.doCleanups)
        harness.config['settings']['focus_column_count'] = 53
        harness.run_install([('FINOPS_SQLPLUS_STEPS_COMPLETE\n', 0)] * 2)
        self.assertEqual(len(harness.processes), 2)
        commands = harness.processes[0].stdin.saved
        self.assertIn('@02_providers/OCI/00_ingestion/00_install_oci_ingestion.sql', commands)
        self.assertIn('@03_visualization/OAC/', commands)
        self.assertIn('@02_providers/OCI/00_ingestion/01_start_oci_focus_pipelines.sql', commands)
        self.assertNotIn('INSERT INTO FINOPS_CORE_INSTALLATION', commands)
        self.assertIn('INSERT INTO FINOPS_CORE_INSTALLATION', harness.processes[1].stdin.saved)
        self.assertNotIn('Pipelines remain STOPPED', harness.output.getvalue())

    def test_invalid_or_empty_format_cancels_before_oci_access(self):
        with tempfile.TemporaryDirectory() as directory:
            for value in ('', '50', '54', 'abc', '49.0'):
                answers = iter((value,))
                def answer(*args, **kwargs):
                    try:
                        return next(answers)
                    except StopIteration:
                        self.fail('Unsupported input must cancel without asking another question')
                path = Path(directory) / 'config.json'
                with self.subTest(value=value), patch.object(addon, 'prompt_value', side_effect=answer), \
                     patch.object(addon, 'load_oci_sdk') as access, \
                     patch.object(addon, 'save_database_config') as save, redirect_stdout(StringIO()):
                    with self.assertRaisesRegex(sql.DeploymentError, 'contact Oracle'):
                        addon.configure_interactive(path)
                    access.assert_not_called()
                    save.assert_not_called()
                    self.assertFalse(path.exists())

    def test_valid_format_is_requested_before_authentication(self):
        for value in ('49', '53'):
            answers = iter((value, '2', 'offline'))
            output = StringIO()
            with tempfile.TemporaryDirectory() as directory, \
                 patch.object(addon, 'prompt_value', side_effect=lambda *a, **k: next(answers)) as question, \
                 patch.object(addon, 'load_oci_sdk', side_effect=RuntimeError('OCI boundary')), redirect_stdout(output):
                with self.assertRaisesRegex(RuntimeError, 'OCI boundary'):
                    addon.configure_interactive(Path(directory) / 'config.json')
            self.assertEqual(question.call_args_list[0].args, (
                'How many columns does your OCI FOCUS report contain? Enter 49 or 53',))
            self.assertIn('This solution supports OCI FOCUS 1.0 reports.', output.getvalue())

    def test_selected_count_reaches_sql_json_without_changing_other_inputs(self):
        for count in (49, 53):
            config = {'deployment': {'focus_column_count': count}}
            payload = sql.database_sql_parameters(config)
            self.assertEqual(payload['focus_column_count'], count)
            self.assertEqual(payload['tag_profile']['profile_name'], 'DEFAULT_COST_GOVERNANCE')

    def test_saved_format_requires_an_exact_supported_integer(self):
        config = json.loads((DEPLOYMENT / 'config/database-install.example.json').read_text())
        for value in (None, '', '49', True, 50, 49.0):
            config['settings']['focus_column_count'] = value
            self.assertTrue(any('focus_column_count' in error for error in addon.validate_database_config(config)))
        for value in (49, 53):
            config['settings']['focus_column_count'] = value
            self.assertFalse(any('focus_column_count' in error for error in addon.validate_database_config(config)))

    def test_native_landing_contracts_and_pipeline_order(self):
        fixture = json.loads((Path(__file__).parent / 'fixtures/focus_source_formats.json').read_text())
        for count in (49, 53):
            source = preprocess((INTERNAL / '01_create_oci_storage.sql').read_text(), count)
            landing = re.search(r'CREATE TABLE OCI_FOCUS_REPORTS \((.*?)CONSTRAINT OCI_FOCUS_REPORTS_PK', source, re.S).group(1)
            columns = [{'name': n, 'type': t, 'not_null': 'NOT NULL' in tail}
                       for n,t,tail in re.findall(r'^\s*(\w+)\s+(VARCHAR2\(\d+\)|TIMESTAMP\(6\)|NUMBER|JSON)([^\n]*)', landing, re.M)]
            self.assertEqual(columns, fixture['formats'][str(count)]['columns'])
            pipeline = preprocess((INTERNAL / '07_create_and_start_year_pipelines.sql').read_text(), count)
            fields = re.search(r"L_FIELD_LIST := q'\[(.*?)\]';", pipeline, re.S).group(1)
            self.assertEqual(hashlib.sha256(fields.encode()).hexdigest(),
                             fixture['formats'][str(count)]['pipeline_field_list_sha256'])

    def test_legacy_conversions_and_worker_flow_are_preserved(self):
        fixture = json.loads((Path(__file__).parent / 'fixtures/focus_source_formats.json').read_text())
        for filename, digest in fixture['legacy_runtime_sha256'].items():
            source = preprocess((INTERNAL / filename).read_text(), 49)
            if filename == '02a_install_remediation_api.sql':
                # The shared duplicate decision intentionally changes; conversion,
                # admission and file-state code before INSERT_ROW stays identical.
                source = source.rsplit('  PROCEDURE INSERT_ROW(', 1)[0]
                digest = fixture['legacy_row_api_before_insert_sha256']
            else:
                # Both workers only add the new identical-duplicate manual code.
                source = source.replace('-20873,-20877)', '-20873)')
            self.assertEqual(hashlib.sha256(source.encode()).hexdigest(), digest, filename)
        path = SQL / '02_providers/OCI/01_tags/01_tag_values/internal/02_create_oci_tag_value_api.sql'
        source = preprocess(path.read_text(), 49)
        self.assertEqual(hashlib.sha256(source.encode()).hexdigest(), fixture['legacy_tag_api_sha256'])


if __name__ == '__main__':
    unittest.main()
