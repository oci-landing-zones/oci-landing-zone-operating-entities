from __future__ import annotations

import importlib.util
import json
from pathlib import Path
import unittest

from tests.gen.helpers import REPO_ROOT, jsonnet_command, run_cmd


PROFILE_DIR = Path('gen/blueprints/one-oe/runtime/one-stack')
SNAPSHOT_DIR = Path('blueprints/one-oe/runtime/one-stack')


def evaluate(expression: str, *, success: bool = True):
    return run_cmd([jsonnet_command(), '-J', str(REPO_ROOT), '-e', expression], expect_success=success)


class HubDTests(unittest.TestCase):
    def test_published_networks_match_approved_snapshots(self):
        spec = importlib.util.spec_from_file_location('hub_d_formatter', REPO_ROOT / 'gen/format_json.py')
        formatter = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(formatter)
        for variant in ('hub_d', 'hub_d_fw'):
            with self.subTest(variant=variant):
                filename = f'oneoe_network_{variant}.json'
                result = evaluate(f"import '{PROFILE_DIR / (filename + 'net')}'")
                expected = (REPO_ROOT / SNAPSHOT_DIR / filename).read_text()
                actual = json.loads(result.stdout)
                self.assertEqual(json.loads(expected), actual)
                self.assertEqual(expected, formatter.format_json(actual))

    def test_custom_topology_uses_supplied_targets_and_ha_subnet(self):
        config = {
            'region': 'eu-amsterdam-1', 'region_short_name': 'ams',
            'hub': {
                'kind': 'hub_d', 'network': {'vcn': '172.16.0.0/21'},
                'floating_ip_targets': {'trust': 'TRUST-TARGET', 'untrust': 'UNTRUST-TARGET'},
            },
            'environments': {'qa': {
                'project_network': {'network': {'vcn': '172.16.64.0/21'}, 'subnet_routing': 'hub'},
                'projects': {'app1': {}},
            }},
        }
        result = json.loads(evaluate(
            "local lz = import 'gen/landing_zone.libsonnet'; lz(%s).network" % json.dumps(config)
        ).stdout)
        self.assertNotIn('nlb_configuration', result)
        hub = result['network_configuration']['network_configuration_categories']['0-shared']['vcns']['VCN-AMS-LZ-HUB-KEY']
        self.assertEqual('172.16.6.0/28', hub['subnets']['SN-AMS-LZ-HUB-HA-KEY']['cidr_block'])
        rules = hub['route_tables']['RT-AMS-LZ-HUB-INGRESS-KEY']['route_rules']
        self.assertEqual({'0.0.0.0/0', '172.16.64.0/21'}, {r['destination'] for r in rules.values()})
        self.assertEqual({'TRUST-TARGET'}, {r['network_entity_id'] for r in rules.values()})
        igw = hub['route_tables']['RT-AMS-LZ-HUB-IGW-KEY']['route_rules']
        self.assertEqual(['UNTRUST-TARGET'], [r['network_entity_id'] for r in igw.values()])
        source = hub['network_security_groups']['NSG-AMS-LZ-HUB-TRUST-KEY']['ingress_rules']['from_qa']['src']
        self.assertEqual('172.16.64.0/21', source)
        spoke = result['network_configuration']['network_configuration_categories']['1-qa']['vcns']['VCN-AMS-LZ-QA-PROJECTS-KEY']
        spoke_rules = spoke['route_tables']['RT-AMS-LZ-QA-PROJ-GENERIC-KEY']['route_rules']
        self.assertTrue(any(rule['destination'] == '172.16.64.0/21' and rule.get('network_entity_key') == 'DRG-AMS-LZ-HUB-KEY' for rule in spoke_rules.values()))

    def test_initial_hub_has_no_floating_routes_or_nlbs(self):
        expression = """
        local lz = import 'gen/landing_zone.libsonnet';
        lz({hub: {kind: 'hub_d', network: {vcn: '10.20.0.0/21'}}}).network
        """
        result = json.loads(evaluate(expression).stdout)
        self.assertNotIn('nlb_configuration', result)
        hub = result['network_configuration']['network_configuration_categories']['0-shared']['vcns']['VCN-FRA-LZ-HUB-KEY']
        for name in ('INGRESS', 'IGW', 'HA'):
            self.assertEqual({}, hub['route_tables'][f'RT-FRA-LZ-HUB-{name}-KEY']['route_rules'])
        for name in ('LB', 'MGMT'):
            self.assertFalse(any(r['destination'] == '0.0.0.0/0' for r in hub['route_tables'][f'RT-FRA-LZ-HUB-{name}-KEY']['route_rules'].values()))

    def test_floating_targets_validate_at_config_boundary(self):
        for kind, targets, message in (
            ('hub_d', {'trust': 'target'}, 'config.hub.floating_ip_targets.untrust'),
            ('hub_d', {'trust': '', 'untrust': 'target'}, 'must be a non-empty string'),
            ('hub_d', {'trust': 'target', 'untrust': 'target', 'extra': 'target'}, 'unsupported keys'),
            ('hub_c', {'trust': 'target', 'untrust': 'target'}, 'only supported with hub_d'),
        ):
            with self.subTest(kind=kind, targets=targets):
                config = {'hub': {'kind': kind, 'network': {'vcn': '10.0.0.0/21'}, 'floating_ip_targets': targets}}
                proc = evaluate("local c = import 'gen/config.libsonnet'; c.normalize(%s).hub" % json.dumps(config), success=False)
                self.assertNotEqual(0, proc.returncode)
                self.assertIn(message, proc.stderr)


if __name__ == '__main__':
    unittest.main()
