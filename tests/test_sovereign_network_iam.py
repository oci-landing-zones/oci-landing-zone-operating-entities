import json
from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / "blueprints/one-oe/runtime/one-stack/oneoe_iam.json"
SOVEREIGN = ROOT / "addons/oci-sovereign-landing-zone/examples/regional-iam.json"


def group_grants(path, group):
    policies = json.loads(path.read_text())["policies_configuration"]["supplied_policies"]
    for policy in policies.values():
        for statement in policy["statements"]:
            subject, _, grant = statement.partition(" to ")
            if f"'id_lz_common'/'{group}'" in subject:
                yield policy["compartment_id"], subject, grant


class SovereignNetworkIAMTests(unittest.TestCase):
    def test_network_role_matches_one_oe_with_frankfurt_condition(self):
        base = list(group_grants(BASE, "grp-lz-network-admin"))
        self.assertTrue(base)
        expected = []
        for compartment, _, grant in base:
            action, _, condition = grant.partition(" where ")
            if condition.startswith("all{"):
                condition = condition.removeprefix("all{").removesuffix("}")
            expected.append((compartment, action, condition))

        actual = []
        region = "request.region = 'str'"
        for compartment, subject, grant in group_grants(SOVEREIGN, "grp-str-network-admins"):
            self.assertEqual(subject, "allow group 'id_lz_common'/'grp-str-network-admins'")
            action, _, condition = grant.partition(" where ")
            if condition == region:
                remaining = ""
            else:
                prefix = "all {" + region + ", "
                self.assertTrue(condition.startswith(prefix) and condition.endswith("}"), grant)
                remaining = condition[len(prefix):-1]
            actual.append((compartment, action, remaining))

        self.assertCountEqual(expected, actual)

    def test_security_role_uses_tagged_network_compartments_in_frankfurt(self):
        group = "grp-str-security-admins"
        grants = list(group_grants(SOVEREIGN, group))
        scopes = {grant.partition(" where ")[0] for _, _, grant in grants}
        network_tag = "sets-intersect(target.resource.compartment.tag.tagns-lz-role.tag-lz-role, ('lz-network-admin'))"
        for action in (
            "read virtual-network-family", "use subnets", "use network-security-groups",
            "use vnics", "manage private-ips", "read keys",
        ):
            with self.subTest(action=action):
                scope = f"{action} in compartment cmp-landingzone"
                expected = f"{scope} where all {{request.region = 'str', {network_tag}}}"
                self.assertIn(("TENANCY-ROOT", f"allow group 'id_lz_common'/'{group}'", expected), grants)
                self.assertNotIn(f"{scope}:cmp-lz-security", scopes)

    def test_security_role_manages_vault_resources_with_one_oe_scope_in_frankfurt(self):
        regional = list(group_grants(SOVEREIGN, "grp-str-security-admins"))
        base = list(group_grants(BASE, "grp-lz-security-admin"))
        for resource in ("vaults", "keys", "secret-family"):
            prefix = f"manage {resource} in "
            with self.subTest(resource=resource):
                original, = [grant for _, _, grant in base if grant.startswith(prefix)]
                scope, condition = original.split(" where ")
                expected = f"{scope} where all {{request.region = 'str', {condition}}}"
                actual = [grant for _, _, grant in regional if grant.startswith(prefix)]
                self.assertEqual(actual, [expected])
