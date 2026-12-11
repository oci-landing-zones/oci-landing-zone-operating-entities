"""Exercise the builder's common projection against both native source layouts."""
import json
import re
import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OAC = ROOT / 'addons/oci-finops/deployment/database-installation/sql/install/03_visualization/OAC'
FORMATS = json.loads((Path(__file__).parent / 'fixtures/focus_source_formats.json').read_text())['formats']
EXTRA = ['CHARGECLASS', 'COMMITMENTDISCOUNTSTATUS', 'CONTRACTEDCOST', 'CONTRACTEDUNITPRICE', 'REGIONNAME']
EXPECTED = [c['name'] for c in FORMATS['49']['columns'] if c['name'] != 'TAGS'] + EXTRA
ALIASES = dict(zip('INVOICEISSUER PROVIDER PUBLISHER REGION USAGEQUANTITY USAGEUNIT'.split(),
                   'INVOICEISSUERNAME PROVIDERNAME PUBLISHERNAME REGIONID CONSUMEDQUANTITY CONSUMEDUNIT'.split()))
ALIASES.update({'OCI_' + c['name'][2:]: c['name'] for c in FORMATS['53']['columns'] if c['name'].startswith('X_')})


class CommonContractTests(unittest.TestCase):
    def test_both_native_projections_preserve_values_and_common_order(self):
        text = (OAC / 'internal/01_create_oac_oci_focus_cost_detail_api.sql').read_text()
        block = text.split('L_BASE SYS.ODCIVARCHAR2LIST := SYS.ODCIVARCHAR2LIST(', 1)[1].split(');', 1)[0]
        names = re.findall(r"'([A-Z0-9_]+)'", block)
        self.assertEqual(names, EXPECTED)
        branches = text.split('IF L_SOURCE_COLUMNS=53 THEN', 1)[1].split('END IF;', 1)[0].split('      ELSE\n        CASE L_BASE(I)', 1)
        self.assertEqual(len(branches), 2)
        for count, branch in zip((53, 49), branches):
            cases = dict(re.findall(r"WHEN '([A-Z0-9_]+)' THEN L_EXPR := '([^']+)';", branch))
            expressions = [cases.get(name, 'L.' + name) for name in names]
            columns = [c['name'] for c in FORMATS[str(count)]['columns']]
            with self.subTest(count=count), sqlite3.connect(':memory:') as db:
                db.execute('CREATE TABLE source (' + ','.join(columns) + ')')
                values = {name: 'value-' + name for name in columns}
                db.execute('INSERT INTO source VALUES (' + ','.join('?' for _ in columns) + ')', list(values.values()))
                cursor = db.execute('SELECT ' + ','.join(expressions) + ' FROM source L')
                self.assertEqual([c[0] for c in cursor.description], EXPECTED)
                for name, value in zip(names, cursor.fetchone()):
                    source = ALIASES.get(name, name) if count == 53 else name
                    self.assertEqual(value, values.get(source), name)

    def test_all_build_paths_use_the_same_source_projection(self):
        api = (OAC / 'internal/01_create_oac_oci_focus_cost_detail_api.sql').read_text()
        rebuild = (OAC / 'maintenance/rebuild_oci_focus_cost_detail_from_landing.sql').read_text()
        self.assertIn("L_SELECT := BASE_SELECT('OCI_FOCUS_REPORTS');", api)
        self.assertIn('L_SQL := OAC_OCI_FOCUS_COST_DETAIL_API.BASE_SELECT(L_SOURCE);', rebuild)
        self.assertNotIn("FOR C IN (SELECT COLUMN_NAME FROM USER_TAB_COLUMNS", rebuild)

    def test_source_types_are_checked_before_building_any_candidate(self):
        text = (OAC / 'internal/01_create_oac_oci_focus_cost_detail_api.sql').read_text()
        block = text.split('L_BASE_TYPES SYS.ODCIVARCHAR2LIST := SYS.ODCIVARCHAR2LIST(', 1)[1].split(');', 1)[0]
        actual = re.findall(r"'([^']+)'", block)
        expected = [c['type'] for c in FORMATS['49']['columns'] if c['name'] != 'TAGS']
        expected += ['VARCHAR2(100)', 'VARCHAR2(100)', 'NUMBER', 'NUMBER', 'VARCHAR2(256)']
        self.assertEqual(actual, expected)
        self.assertIn('Source column type does not match the common OAC contract', text)

    def test_verifier_checks_fixed_contract_and_variable_tag_slots(self):
        text = (OAC / 'verify/00_check_oac_oci_focus_cost_detail.sql').read_text()
        self.assertIn('OAC COMMON COLUMN CONTRACT PASS', text)
        block = text.split('L_COMMON_COLUMNS SYS.ODCIVARCHAR2LIST := SYS.ODCIVARCHAR2LIST(', 1)[1].split(');', 1)[0]
        self.assertEqual(re.findall(r"'([A-Z0-9_]+)'", block), EXPECTED)
        self.assertIn('L_COMMON_COLUMNS.COUNT+L_SLOT_COLUMNS', text)
        self.assertIn('CHAR_LENGTH', text)


if __name__ == '__main__':
    unittest.main()
