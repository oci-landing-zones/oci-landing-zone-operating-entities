// Cost-center filters intersect across dimensions and map each center to its Business Unit.
// contains: "assignment_contracts": true
local lz = import 'gen/landing_zone.libsonnet';
local cost_governance = import 'gen/lib/cost_governance.libsonnet';
local cost_tags = import 'gen/lib/cost_tags.libsonnet';
local oke_profile = (import 'gen/workload-extensions/oke/simple/published_profiles.libsonnet').cis1_config;
local prefix = 'tagns-lz-cost-governance.tag-lz-';
local config = {
  hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/21' } },
  environments: {
    prod: {
      project_network: { network: { vcn: '10.1.0.0/21' } },
      projects: { payments: { subnets: { data: '10.1.5.0/24' } } },
    },
    preprod: {
      project_network: { network: { vcn: '10.2.0.0/21' } },
      projects: { payments: { subnets: { data: '10.2.5.0/24' } } },
    },
  },
};
local tagging(assignments) = {
  tags_enabled: true,
  cost_center_assignments: assignments,
  cost_center_business_units: { CC1: 'IT' },
  budgets: { 'BUDGET-COST-CENTER-CC12345-KEY': {} },
};
local render(assignments) = lz(config + { cost_governance: tagging(assignments) });
local scoped = render({ CC1: { platform: ['network'], environment: ['prod'], project: ['payments'] } });
local alternatives = render({ CC1: { platform: ['security', 'network'], environment: ['prod', 'preprod'] } });
local unrestricted = render({ CC1: { platform: null, environment: [], project: null } });
local oke = lz(oke_profile + { cost_governance: tagging({ CC1: { platform: ['network'], environment: ['prod'] } }) });
local cluster = oke.extra.oke.oke_configuration['CLR-FRA-LZ-PROD-OKE-KEY'].cluster_configuration;
local payment_subnet(rendered, environment) =
  local env_key = std.asciiUpper(environment);
  local categories = rendered.network.network_configuration.network_configuration_categories;
  local vcn_key = 'VCN-FRA-LZ-' + env_key + '-PROJECTS-KEY';
  local vcn = [category.vcns[vcn_key] for category in std.objectValues(categories) if std.objectHas(std.get(category, 'vcns', {}), vcn_key)][0];
  vcn.subnets['SN-FRA-LZ-' + env_key + '-PAYMENTS-DATA-KEY'];
local root(rendered) = rendered.iam.compartments_configuration.compartments['CMP-LANDINGZONE-KEY'];
local center(resource) = resource.defined_tags[prefix + 'cost-center'];
assert center(payment_subnet(scoped, 'prod')) == 'CC1';
assert payment_subnet(scoped, 'prod').defined_tags[prefix + 'business-unit'] == 'IT';
assert center(payment_subnet(scoped, 'preprod')) == 'tobedefined';
assert center(root(scoped)) == 'tobedefined';
assert std.all([center(payment_subnet(alternatives, env)) == 'CC1' for env in ['prod', 'preprod']]);
assert center(root(unrestricted)) == 'CC1';
local cost_budget = unrestricted.governance.budgets_configuration.budgets['BUDGET-COST-CENTER-CC12345-KEY'];
assert center(cost_budget) == 'CC12345';
assert cost_budget.target.values == [prefix + 'cost-center.CC12345'];
assert center(cluster) == 'tobedefined';
assert center(cluster.options.service_lb_config) == 'CC1';
assert center(cluster.options.persistent_volume_config) == 'tobedefined';

local indexed_config = { cost_governance: cost_governance.normalize(tagging({
  CC1: { platform: ['network'], environment: ['prod'], project: ['payments', 'payments'] },
  CC2: { environment: ['preprod'] },
  CC3: { project: ['research'] },
})) };
local scoped_center(platform, environment, project, explicit={}) =
  cost_tags.for_scope(indexed_config, platform, environment, project, explicit)[prefix + 'cost-center'];
assert scoped_center('network', 'prod', 'payments') == 'CC1';
assert scoped_center('security', 'preprod', 'payments') == 'CC2';
assert scoped_center('security', 'prod', 'research') == 'CC3';
assert scoped_center('network', 'prod', 'payments', { [prefix + 'environment']: 'preprod' }) == 'CC2';
assert scoped_center('network', 'prod', 'payments', { [prefix + 'cost-center']: 'OVERRIDE' }) == 'OVERRIDE';

local many_scoped = render({
  ['CC' + i]: { platform: ['network'], project: [if i == 1 then 'payments' else 'project-' + i] }
  for i in std.range(1, 500)
});
assert center(payment_subnet(many_scoped, 'prod')) == 'CC1';
{ assignment_contracts: true }
