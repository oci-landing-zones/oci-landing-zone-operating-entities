// The common domain display name reaches the core and workload IAM outputs.
// contains: "passed": true
local lz = import 'gen/landing_zone.libsonnet';
local oke = import 'gen/workload-extensions/oke/simple/single-stack/profiles.libsonnet';
local ocvs = import 'gen/workload-extensions/ocvs/profiles.libsonnet';
local exacs = import 'gen/workload-extensions/exacs/single-stack/profiles.libsonnet';
local exacc = import 'gen/workload-extensions/exacc/single-stack/profiles.libsonnet';

local domain = 'workforce.eu_1';
local with_domain(config) = config { identity_domains: { common: { display_name: domain } } };
local base = {
  hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/21' } },
  environments: { prod: { projects: { data: {} } } },
  bastion: { client_cidr_block_allow_list: ['203.0.113.10/32'] },
};
local unchanged = lz(base);
local renamed = lz(with_domain(base));
local domains = renamed.iam.identity_domains_configuration.identity_domains;
local group_config = renamed.iam.identity_domain_groups_configuration;
assert lz(base { identity_domains: { common: {} } }) == unchanged;
assert lz(base { identity_domains: { common: { display_name: 'id_lz_common' } } }) == unchanged;
assert std.objectFields(domains) == ['COMMON-DOMAIN'];
assert domains['COMMON-DOMAIN'] == unchanged.iam.identity_domains_configuration.identity_domains['COMMON-DOMAIN'] { display_name: domain };
assert group_config.default_identity_domain_id == 'COMMON-DOMAIN';
assert group_config == unchanged.iam.identity_domain_groups_configuration;

local vaults = renamed.security_cis2.vaults_configuration;
local key = 'KEY-LZ-SHARED-OSS-AUDIT-BKT-KEY';
local default_key = unchanged.security_cis2.vaults_configuration.keys[key];
assert default_key.group_grantees == ['grp-lz-security-admin'];
assert vaults.keys[key] == { [field]: default_key[field] for field in std.objectFields(default_key) if field != 'group_grantees' };
local compartments = renamed.iam.compartments_configuration.compartments;
local landing_zone = compartments['CMP-LANDINGZONE-KEY'];
local security_compartment = landing_zone.children[vaults.default_compartment_id];
local role_tag = 'tagns-lz-role.tag-lz-role';
local security_policy = renamed.iam.policies_configuration.supplied_policies['PCY-LZ-SECURITY-ADMIN-KEY'];
assert vaults.default_compartment_id == 'CMP-LZ-SECURITY-KEY';
assert security_compartment.defined_tags[role_tag] == 'lz-security-admin';
assert security_policy.compartment_id == 'CMP-LANDINGZONE-KEY';
assert std.member(
  security_policy.statements,
  "allow group '%s'/'grp-lz-security-admin' to use key-delegate in compartment %s where sets-intersect(target.resource.compartment.tag.%s, ('%s'))" % [
    domain, landing_zone.name, role_tag, security_compartment.defined_tags[role_tag],
  ]
);

local cases = [
  { config: oke.single_stack.iam_cis2_config, admin: 'grp-lz-prod-oke-admins' },
  { config: ocvs.prod_hub_e.config, admin: 'grp-lz-prod-ocvs-admins' },
  { config: exacs.uc1.config, admin: 'grp-lz-global-exacs-infra-admin' },
  { config: exacc.single_stack.uc1_config, admin: 'grp-lz-global-exacc-infra-admin' },
];
local statements(iam) = [
  statement
  for policy in std.objectValues(iam.policies_configuration.supplied_policies)
  for statement in policy.statements
];
local expected(statements) = [std.strReplace(statement, "'id_lz_common'/", "'%s'/" % domain) for statement in statements];
assert statements(renamed.iam) == expected(statements(unchanged.iam));
assert std.all([
  local config = case.config + { bastion: base.bastion };
  local policies = statements(lz(with_domain(config)).iam);
  local principal = "'%s'/'%s'" % [domain, case.admin];
  local bastion_grant = 'to use bastion in compartment cmp-landingzone:cmp-lz-security';
  policies == expected(statements(lz(config).iam)) &&
  std.length([p for p in policies if std.length(std.findSubstr(principal, p)) > 0 && std.length(std.findSubstr(bastion_grant, p)) > 0]) > 0
  for case in cases
]);
{ passed: true }
