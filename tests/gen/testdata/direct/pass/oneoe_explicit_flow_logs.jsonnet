// Flow logs target network dependency keys in the same apply.
// contains: "passed": true
local lz = import 'gen/landing_zone.libsonnet';
local oneoe = import 'gen/blueprints/one-oe/runtime/one-stack/profiles.libsonnet';
local published_cis1 = import 'gen/blueprints/one-oe/runtime/one-stack/oneoe_observability_cis1.jsonnet';
local published_cis2 = import 'gen/blueprints/one-oe/runtime/one-stack/oneoe_observability_cis2.jsonnet';
local regional = import 'gen/addons/oci-lz-dr/one-oe/runtime/oneoe_bcdr_network_hub_a.jsonnet';
local regional_cis1 = import 'gen/addons/oci-lz-dr/one-oe/runtime/oneoe_bcdr_observability_cis1.jsonnet';
local regional_cis2 = import 'gen/addons/oci-lz-dr/one-oe/runtime/oneoe_bcdr_observability_cis2.jsonnet';
local oke_multi = import 'gen/workload-extensions/oke/simple/multi-stack/output_builder.libsonnet';
local oke_profiles = import 'gen/workload-extensions/oke/simple/multi-stack/profiles.libsonnet';
local oke_platform = (import 'gen/workload-extensions/oke/simple/published_profiles.libsonnet').oke_platform;
local exacs_multi = import 'gen/workload-extensions/exacs/multi-stack/published.libsonnet';
local exacs_profiles = import 'gen/workload-extensions/exacs/multi-stack/profiles.libsonnet';

local shared_group = 'LGRP-LZ-VCN-FLOW-KEY';
local prod_group = 'LGRP-LZ-PROD-VCN-FLOW-KEY';
local qa_group = 'LGRP-LZ-QA-VCN-FLOW-KEY';

local flow_logs(observability) =
  local logging = observability.logging_configuration;
  assert std.get(logging, 'flow_logs', {}) == {} : 'Generated networks must use explicit service logs';
  [
    log for log in std.objectValues(logging.service_logs)
    if log.service == 'flowlogs'
  ];

local expected_logs(network, groups) =
  local categories = network.network_configuration.network_configuration_categories;
  {
    [target[0]]: { category: target[1], log_group_id: groups[category] }
    for category in std.objectFields(categories)
    for vcn in std.objectFields(std.get(categories[category], 'vcns', {}))
    for target in [[vcn, 'vcn']] + [
      [subnet, 'subnet']
      for subnet in std.objectFields(categories[category].vcns[vcn].subnets)
    ]
  };
local verify(network, observability, groups) =
  local logs = flow_logs(observability);
  local actual = {
    [log.resource_id]: { category: log.category, log_group_id: log.log_group_id }
    for log in logs
  };
  assert actual == expected_logs(network, groups) : 'Flow log targets and groups must match the network';
  std.all([std.objectHas(observability.logging_configuration.log_groups, log.log_group_id) for log in logs]);

local cost_config = {
  hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/21' } },
  shared_platforms: { tools: { network: { vcn: '10.20.0.0/21', subnets: { app: '10.20.0.0/24' } } } },
  environments: {
    prod: {
      project_network: { network: { vcn: '10.1.0.0/21' } },
      projects: { data: { subnets: { api: '10.1.5.0/24' } } },
      platforms: { oke: oke_platform },
    },
    qa: { platforms: { tools: { network: { vcn: '10.30.0.0/21', subnets: { app: '10.30.0.0/24' } } } } },
  },
  cost_governance: {
    default_owner_email: 'observability@example.com',
    cost_center_assignments: {
      PLATFORM: { platform: ['observability'], environment: ['shared'] },
      PRODUCTION: { platform: ['observability'], environment: ['prod'] },
      QUALITY: { platform: ['observability'], environment: ['qa'] },
    },
    cost_center_business_units: { PLATFORM: 'Cloud', PRODUCTION: 'Product', QUALITY: 'Product' },
  },
};
local design = lz(cost_config);
local config_groups = {
  '0-shared': shared_group,
  '1-prod': prod_group,
  '2-qa-platform-tools': qa_group,
  '3-shared-platform-tools': shared_group,
  'prod-platform-oke': prod_group,
};
local group_environments = {
  [shared_group]: 'shared',
  [prod_group]: 'prod',
  [qa_group]: 'qa',
};
local environment_centers = { shared: 'PLATFORM', prod: 'PRODUCTION', qa: 'QUALITY' };
local tag_prefix = 'tagns-lz-cost-governance.tag-lz-';
assert std.all([
  verify(design.network, observability, config_groups) && std.all([
    local environment = group_environments[log.log_group_id];
    local center = environment_centers[environment];
    log.defined_tags == {
      [tag_prefix + 'environment']: environment,
      [tag_prefix + 'project']: 'notapplicable',
      [tag_prefix + 'platform']: 'observability',
      [tag_prefix + 'cost-center']: center,
      [tag_prefix + 'business-unit']: cost_config.cost_governance.cost_center_business_units[center],
      [tag_prefix + 'owner']: 'observability@example.com',
    }
    for log in flow_logs(observability)
  ])
  for observability in [design.observability_cis1, design.observability_cis2]
]);

local core_groups = { '0-shared': shared_group, '1-prod': prod_group, '2-preprod': 'LGRP-LZ-PREPROD-VCN-FLOW-KEY' };
assert verify(lz(oneoe.hub_e.config).network, published_cis1, core_groups);
assert verify(lz(oneoe.hub_e.config).network, published_cis2, core_groups);
assert verify(regional, regional_cis1, core_groups);
assert verify(regional, regional_cis2, core_groups);

local oke = oke_multi(oke_profiles.multi_stack);
local oke_group = 'LGRP-LZ-PROD-PLATFORM-OKE-VCN-FLOW-KEY';
local foundation_groups = published_cis1.logging_configuration.log_groups;
local group_location(group) = [group.compartment_id, group.name];
local foundation_locations = [group_location(group) for group in std.objectValues(foundation_groups)];
local platform_log_groups(observability) =
  local groups = observability.logging_configuration.log_groups;
  assert std.objectFields(groups) == std.set([log.log_group_id for log in flow_logs(observability)]);
  assert std.setInter(std.objectFields(groups), std.objectFields(foundation_groups)) == [];
  std.all([!std.member(foundation_locations, group_location(group)) for group in std.objectValues(groups)]);
assert std.all([
  local group = observability.logging_configuration.log_groups[oke_group];
  std.objectFields(observability) == ['logging_configuration'] &&
  verify(oke.oke_network, observability, { 'prod-platform-oke': oke_group }) &&
  platform_log_groups(observability) &&
  group.name == 'lgrp-lz-prod-oke-vcn-flow' &&
  group.compartment_id == foundation_groups[prod_group].compartment_id
  for observability in [oke.oke_observability_cis1, oke.oke_observability_cis2]
]);
local exacs_groups = {
  'shared-platform-exacs': 'LGRP-LZ-SHARED-PLATFORM-EXACS-VCN-FLOW-KEY',
  'prod-platform-exacs': 'LGRP-LZ-PROD-PLATFORM-EXACS-VCN-FLOW-KEY',
  'preprod-platform-exacs': 'LGRP-LZ-PREPROD-PLATFORM-EXACS-VCN-FLOW-KEY',
};
assert std.all([
  local deployment = exacs_multi.render(profile.config);
  verify(deployment.network, deployment.observability, exacs_groups) &&
  platform_log_groups(deployment.observability)
  for profile in [exacs_profiles.uc1, exacs_profiles.uc2, exacs_profiles.uc3]
]);

local exacs_prod = exacs_profiles.uc3.config.environments.prod;
local two_exacs = exacs_multi.render(exacs_profiles.uc3.config + {
  environments: {
    prod: exacs_prod + {
      platforms+: {
        db2: exacs_prod.platforms.exacs + { network: { vcn: '10.0.216.0/21' } },
      },
    },
  },
});
local two_exacs_groups = {
  'prod-platform-exacs': exacs_groups['prod-platform-exacs'],
  'prod-platform-db2': 'LGRP-LZ-PROD-PLATFORM-DB2-VCN-FLOW-KEY',
};
local two_exacs_categories = two_exacs.network.network_configuration.network_configuration_categories;
assert std.objectFields(two_exacs_categories) == std.objectFields(two_exacs_groups);
assert std.set([category.category_compartment_id for category in std.objectValues(two_exacs_categories)]) == ['CMP-LZ-PROD-NETWORK-KEY'];
assert std.length(flow_logs(two_exacs.observability)) == 6 : 'Each ExaCS VCN and subnet must have one flow log';
assert verify(two_exacs.network, two_exacs.observability, two_exacs_groups);
assert platform_log_groups(two_exacs.observability);

{ passed: true }
