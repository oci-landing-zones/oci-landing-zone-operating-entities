// A renamed common domain contains the principals referenced by workload policies.
// contains: "passed": true
local lz = import 'gen/landing_zone.libsonnet';
local oke = (import 'gen/workload-extensions/oke/simple/published_profiles.libsonnet').oke_platform;
local oke_multi = import 'gen/workload-extensions/oke/simple/multi-stack/output_builder.libsonnet';
local oke_profiles = import 'gen/workload-extensions/oke/simple/multi-stack/profiles.libsonnet';
local ocvs_profiles = import 'gen/workload-extensions/ocvs/profiles.libsonnet';
local ocvs = ocvs_profiles.prod_hub_e.config.environments.prod.platforms.ocvs;
local domain = { identity_domains: { common: { display_name: 'workforce' } } };
local config = {
  hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/21' } },
  environments: {
    prod: {
      projects: { data: {} },
      platforms: {
        oke: oke,
        ocvs: ocvs { network: { vcn: '10.0.160.0/21' } },
      },
    },
    preprod: {
      platforms: {
        oke: oke { network: { vcn: '10.0.192.0/20' } },
      },
    },
  },
};
local baseline = lz(config).iam;
local renamed = lz(config + domain).iam;
local workload_groups = [
  'GRP-LZ-' + env + '-PLATFORM-OKE-' + role + '-KEY'
  for env in ['PROD', 'PREPROD']
  for role in ['ADMINS', 'RBAC-ADMIN', 'RBAC-VIEWER']
] + ['GRP-LZ-PROD-PLATFORM-OCVS-ADMINS-KEY'];
local classic_groups = baseline.groups_configuration.groups;
local expected = {
  [key]: classic_groups[key]
  for key in workload_groups
};
assert lz(config { identity_domains: { common: { display_name: 'id_lz_common' } } }).iam == baseline;
assert renamed.groups_configuration == baseline.groups_configuration;
assert renamed.identity_domain_groups_configuration == baseline.identity_domain_groups_configuration {
  groups+: expected,
};
assert renamed.identity_domain_groups_configuration.default_identity_domain_id == 'COMMON-DOMAIN';
assert renamed.identity_domain_groups_configuration.ignore_external_membership_updates;
local policies = [
  statement
  for policy in std.objectValues(renamed.policies_configuration.supplied_policies)
  for statement in policy.statements
];
assert std.all([
  std.any([
    std.length(std.findSubstr("'workforce'/'%s'" % group.name, statement)) > 0
    for statement in policies
  ])
  for group in std.objectValues(expected)
]);

local profile = oke_profiles.multi_stack;
local baseline_oke = oke_multi(profile).oke_identity;
local renamed_oke = oke_multi(profile {
  cis1_config+: domain,
  iam_cis2_config+: domain,
}).oke_identity;
assert renamed_oke.groups_configuration == baseline_oke.groups_configuration;
assert renamed_oke.identity_domain_groups_configuration == {
  default_identity_domain_id: 'COMMON-DOMAIN',
  groups: baseline_oke.groups_configuration.groups,
};
{ passed: true }
