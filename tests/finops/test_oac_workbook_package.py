"""Validate the distributed OAC archive and its common reporting contract."""
import json
import re
import unittest
import xml.etree.ElementTree as ET
import zipfile
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PACKAGE = ROOT / 'addons/oci-finops/deployment/oac-configuration/export/FOCUSPLATFORM_OAC_FINOPS_DASHBOARDS.dva'
NS = {'ds': 'com.oracle.bi/datasetimport/v1'}


def strings(node):
    if isinstance(node, dict):
        for value in node.values():
            yield from strings(value)
    elif isinstance(node, list):
        for value in node:
            yield from strings(value)
    elif isinstance(node, str):
        yield node


class WorkbookPackageTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.models = {}
        cls.queries = {}
        with zipfile.ZipFile(PACKAGE) as archive:
            assert archive.testzip() is None
            cls.options = dict(line.split('=', 1) for line in archive.read(
                'META-INF/creation/options.txt').decode().splitlines() if '=' in line)
            cls.manifest = archive.read('content/MANIFEST.MF').decode()
            for name in archive.namelist():
                if re.fullmatch(r'datasets/embedded\d+/metadata.json', name):
                    model = json.loads(archive.read(name))
                    key = model['datamodelTwoPartName'].split('.')[-1].strip("'")
                    xml = ET.fromstring(model['dmo']['type-options-xml'])
                    cls.models[key] = xml
                    cls.queries[key] = xml.find('.//ds:dbquery', NS).text
            text = zlib.decompress(archive.read(next(
                name for name in archive.namelist() if name.endswith('.arc')))).decode('utf-8', errors='replace')
            decoder = json.JSONDecoder()
            for match in re.finditer(r'\{', text):
                try:
                    value, _ = decoder.raw_decode(text, match.start())
                except ValueError:
                    continue
                if isinstance(value, dict) and {'criteria', 'layouts', 'parameters'} <= value.keys():
                    cls.project = value
                    break
            else:
                raise AssertionError('Workbook definition missing')

    def test_archive_has_one_workbook_and_no_exported_rows_or_credentials(self):
        self.assertIn('NumberOfObjects: 1', self.manifest)
        self.assertIn('Object1: FOCUSPLATFORM_FINOPS_DASHBOARD_2.0', self.manifest)
        self.assertEqual(len(self.models), 12)
        for key in ('datasetexportdata', 'datasetexportcredentials', 'ispreserveacl'):
            self.assertEqual(self.options[key], 'false', key)

    def test_common_source_metadata_matches_both_native_projections(self):
        fixture = json.loads((Path(__file__).parent / 'fixtures/focus_source_formats.json').read_text())
        expected = [c['name'] for c in fixture['formats']['49']['columns'] if c['name'] != 'TAGS']
        expected += ['CHARGECLASS', 'COMMITMENTDISCOUNTSTATUS', 'CONTRACTEDCOST', 'CONTRACTEDUNITPRICE', 'REGIONNAME']
        expected += ['TAG_' + str(i) for i in range(1, 7)]
        model = self.models['DS_FOCUSPLATFORM_OCI_COST_DETAIL']
        columns = [c.find('ds:name', NS).text for c in model.findall('ds:tables/ds:table/ds:columns/ds:column', NS)]
        self.assertEqual(columns, expected)
        self.assertEqual(len(columns), 59)
        self.assertEqual(self.queries['DS_FOCUSPLATFORM_OCI_COST_DETAIL'],
                         'SELECT * FROM FOCUSPLATFORM.OAC_OCI_FOCUS_COST_DETAIL')
        for query in self.queries.values():
            self.assertNotIn('FOCUSPLATFORM_FINAL', query.upper())
            self.assertNotIn('QATAR', query.upper())

    def test_seven_canvases_start_on_overview(self):
        snapshots = self.project['snapshots']['children']
        self.assertEqual([s['name'] for s in snapshots], [
            'Overview', 'Monthly Comparison', 'Tag Analysis', 'Budgets', 'Advisor', 'Forecast', 'Anomalies'])
        story = self.project['stories']['children'][0]
        self.assertEqual(story['currentStoryPageID'], 'snapshot!canvas!3')
        self.assertEqual(story['children'][0]['storyPageID'], 'snapshot!canvas!3')

    def test_source_currency_parameters_replace_fixed_usd_selections(self):
        parameters = {p['name']: p for p in self.project['parameters']['settings']}
        for name, column in [('Forecast currency', 'CURRENCY_CODE'), ('Advisor currency', 'CURRENCY_CODE_12')]:
            parameter = parameters[name]
            self.assertFalse(parameter['isMultiValue'])
            self.assertTrue(parameter['enforceValidation'])
            self.assertEqual(parameter['initialValue']['type'], 'firstPossibleValue')
            self.assertEqual(parameter['possibleValue'], {'type': 'column', 'value': [{'value': column}]})
        bindings = {(c['name'], f.get('columnID')): f.get('filterControlDefaultValues', {}).get('listParameterBinding')
                    for c in self.project['filterControlCollections']['children']
                    for f in c.get('filterControls', {}).get('children', [])}
        self.assertEqual(bindings['canvas!17', 'CURRENCY_CODE'], 'Forecast currency')
        self.assertEqual(bindings['view!164', 'CURRENCY_CODE_12'], 'Advisor currency')

    def test_visible_labels_use_requested_titles_and_source_amounts(self):
        views = {v['viewName']: v for v in self.project['views']['children']}
        self.assertEqual(views['view!30']['viewCaption']['caption']['text'], '<p><strong>Commitment</strong></p>')
        self.assertEqual(views['view!164']['viewCaption']['caption']['text'], '<p>Potential savings by resource</p>')
        columns = {c['columnID']: c for c in self.project['criteria']['columns']['children']}
        self.assertEqual(columns['PotentialsavingsUSD']['columnHeading']['caption']['text'], 'Potential savings')
        self.assertEqual(columns['EstimatedsavingsUSD']['columnHeading']['caption']['text'], 'Estimated savings')
        captions = [text for v in views.values() for text in strings(v.get('viewCaption', {}))]
        self.assertFalse(any('Demo 2026' in text for text in captions))


if __name__ == '__main__':
    unittest.main()
