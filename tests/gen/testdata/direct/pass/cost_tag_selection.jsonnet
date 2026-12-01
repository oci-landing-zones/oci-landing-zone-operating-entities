// FinOps selection controls resource metadata and budgets while preserving access tags.
// contains: "tag_selection_contracts": true
local lz = import 'gen/landing_zone.libsonnet';
local published = import 'gen/blueprints/one-oe/runtime/one-stack/output_builder.libsonnet';
local multi = import 'gen/landing_zone_multi.jsonnet';
local profile = (import 'gen/workload-extensions/oke/simple/published_profiles.libsonnet').cis1_config;
local ocvs_profile = (import 'gen/workload-extensions/ocvs/profiles.libsonnet').prod_hub_e.config;
local prefix = 'tagns-lz-cost-governance.tag-lz-';
local role = 'tagns-lz-role.tag-lz-role';
local oke_tag = 'tagns-lz-oke.platform';
local namespace_key = 'TAGNS-LZ-COST-GOVERNANCE-KEY';
local defaults = lz(profile);
local enabled = lz(profile + {
  cost_governance: { enable_tags: true, tag_resource_labels: true, owner_email: 'owner@example.com' },
});
local ocvs_enabled = lz(ocvs_profile + {
  cost_governance: { tag_resource_labels: true },
});
local disabled_config = profile + {
  cost_governance: { enable_tags: false, tag_resource_labels: true },
};
local disabled = lz(disabled_config);
local published_disabled = published({ config: disabled_config });
local governance_only = lz(profile + {
  cost_governance: { enable_tags: true, tag_resource_labels: false },
});
local deployment(rendered) = rendered.extra.oke.oke_configuration['CLR-FRA-LZ-PROD-OKE-KEY'];
local cluster(rendered) = deployment(rendered).cluster_configuration;
local pool(rendered) = deployment(rendered).workers_configuration.worker_pools['NDP-FRA-LZ-PROD-OKE-KEY'];
local network_compartment(rendered) =
  rendered.iam.compartments_configuration.compartments['CMP-LANDINGZONE-KEY'].children['CMP-LZ-NETWORK-KEY'];
local governance = disabled.governance;
assert !std.objectHas(defaults.governance.tags_configuration.namespaces, namespace_key);
assert !std.objectHas(defaults.governance, 'budgets_configuration');
assert cluster(defaults) == cluster(disabled);
assert network_compartment(defaults) == network_compartment(disabled);
assert std.all([
  resource.defined_tags[prefix + 'owner'] == 'owner@example.com'
  for resource in [
    cluster(enabled), pool(enabled), cluster(enabled).options.service_lb_config,
    cluster(enabled).options.persistent_volume_config, network_compartment(enabled),
  ]
]);
assert pool(enabled).node_defined_tags[prefix + 'owner'] == 'owner@example.com';
assert std.all([
  !std.objectHas(group, 'defined_tags')
  for rendered in [enabled, ocvs_enabled]
  for group in std.objectValues(rendered.iam.groups_configuration.groups)
]);
assert ocvs_enabled.iam.policies_configuration.supplied_policies['PCY-LZ-PROD-PLATFORM-OCVS-ADMINS-KEY'].defined_tags[prefix + 'environment'] == 'prod';
assert cluster(enabled).options.service_lb_config.defined_tags[oke_tag] == 'prod-oke';
assert cluster(disabled).options.service_lb_config.defined_tags == { [oke_tag]: 'prod-oke' };
assert !std.objectHas(cluster(disabled), 'defined_tags');
assert !std.objectHas(cluster(disabled).options, 'persistent_volume_config');
assert !std.objectHas(pool(disabled), 'defined_tags') && !std.objectHas(pool(disabled), 'node_defined_tags');
assert pool(disabled).freeform_tags == pool(enabled).freeform_tags;
assert pool(disabled).node_freeform_tags == pool(enabled).node_freeform_tags;
assert network_compartment(disabled).defined_tags == { [role]: 'lz-network-admin' };
assert cluster(governance_only) == cluster(disabled);
assert network_compartment(governance_only) == network_compartment(disabled);
assert std.objectHas(governance_only.governance.tags_configuration.namespaces, namespace_key);
assert governance_only.governance.budgets_configuration.budgets['BUDGET-ENV-PROD-KEY'].target.values == [prefix + 'environment.prod'];
assert !std.objectHas(published_disabled.security_cis1.scanning_configuration, 'default_defined_tags');
assert !std.objectHas(disabled.observability_cis1.notifications_configuration, 'default_defined_tags');
assert !std.objectHas(governance.tags_configuration.namespaces, namespace_key);
assert std.objectHas(governance.tags_configuration.namespaces, 'TAGNS-LZ-ROLE-KEY');
assert std.objectFields(governance.budgets_configuration.budgets) == ['BUDGET-LANDINGZONE-KEY'];
local regional = multi({
  stack_scope: 'regional',
  region: 'eu-stockholm-1',
  region_short_name: 'arn',
  hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/21' } },
  cost_governance: {
    tag_resource_labels: true,
    owner_email: 'owner@example.com',
    cost_center_assignments: { CC_DR: {} },
    cost_center_business_units: { CC_DR: 'IT' },
  },
});
local regional_hub = regional['network.json'].network_configuration.network_configuration_categories['0-shared'].vcns['VCN-ARN-LZ-HUB-KEY'];
assert !std.objectHas(regional, 'iam.json') && !std.objectHas(regional, 'governance.json');
assert regional_hub.defined_tags[prefix + 'owner'] == 'owner@example.com';
assert regional_hub.defined_tags[prefix + 'cost-center'] == 'CC_DR';
assert regional_hub.defined_tags[prefix + 'business-unit'] == 'IT';
{ tag_selection_contracts: true }
