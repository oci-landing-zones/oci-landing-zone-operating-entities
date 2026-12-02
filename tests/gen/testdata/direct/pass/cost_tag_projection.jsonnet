// Resource ownership follows topology when project and environment names overlap.
// contains: "projection_contracts": true
local lz = import 'gen/landing_zone.libsonnet';
local defaults = import 'gen/defaults.libsonnet';
local profiles = import 'gen/blueprints/one-oe/runtime/one-stack/profiles.libsonnet';
local oke = (import 'gen/workload-extensions/oke/simple/published_profiles.libsonnet').oke_platform;
local prefix = 'tagns-lz-cost-governance.tag-lz-';
local role = 'tagns-lz-role.tag-lz-role';
local config = defaults.hub_e {
  security_targets: ['prod', 'dev', 'sandbox', 'sandbox-eu'],
  environments: {
    prod: { projects: {} },
    dev: {
      projects: { network: { subnets: { data: '10.1.5.0/24' } }, prod: {} },
      project_network: { network: { vcn: '10.1.0.0/21' } },
    },
    sandbox: {
      projects: { billing: { subnets: { data: '10.2.5.0/24' } }, prod: {} },
      project_network: { network: { vcn: '10.2.0.0/21' } },
      platforms: { oke: oke },
    },
    'sandbox-eu': {
      projects: { 'billing-api': { subnets: { data: '10.3.5.0/24' } } },
      project_network: { network: { vcn: '10.3.0.0/21' } },
    },
  },
  cost_governance: {
    tags_enabled: true,
    cost_center_assignments: {
      NETWORK_PROJECT: { project: ['network'] },
      PROD_PROJECT: { environment: ['dev'], project: ['prod'] },
      SANDBOX_PROD_PROJECT: { environment: ['sandbox'], project: ['prod'] },
    },
  },
};
local result = lz(config);
local iam = result.iam;
local project_groups = iam.identity_domain_groups_configuration.groups;
local compartments = iam.compartments_configuration.compartments['CMP-LANDINGZONE-KEY'].children;
local dev_projects = compartments['CMP-LZ-DEV-KEY'].children['CMP-LZ-DEV-PROJECTS-KEY'].children;
local sandbox_platform = compartments['CMP-LZ-SANDBOX-KEY'].children['CMP-LZ-SANDBOX-PLATFORM-KEY'].children['CMP-LZ-SANDBOX-OKE-KEY'];
local categories = result.network.network_configuration.network_configuration_categories;
local hub_vcn = categories['0-shared'].vcns['VCN-FRA-LZ-HUB-KEY'];
local dev_vcn = categories['1-dev'].vcns['VCN-FRA-LZ-DEV-PROJECTS-KEY'];
local value(resource, dimension) = resource.defined_tags[prefix + dimension];
local scope(resource, environment, project) =
  value(resource, 'environment') == environment && value(resource, 'project') == project;
local project_subnet(environment, project) =
  local env_key = std.asciiUpper(environment);
  local project_key = std.asciiUpper(project);
  local vcn_key = 'VCN-FRA-LZ-' + env_key + '-PROJECTS-KEY';
  local vcn = [category.vcns[vcn_key] for category in std.objectValues(categories) if std.objectHas(std.get(category, 'vcns', {}), vcn_key)][0];
  vcn.subnets['SN-FRA-LZ-' + env_key + '-' + project_key + '-DATA-KEY'];
assert scope(compartments['CMP-LZ-NETWORK-KEY'], 'shared', 'notapplicable');
assert value(compartments['CMP-LZ-NETWORK-KEY'], 'cost-center') == 'tobedefined';
assert compartments['CMP-LZ-NETWORK-KEY'].defined_tags[role] == 'lz-network-admin';
assert value(compartments['CMP-LZ-SECURITY-KEY'], 'platform') == 'security';
assert value(compartments['CMP-LZ-NETWORK-KEY'], 'platform') == 'network';
assert scope(hub_vcn, 'shared', 'notapplicable');
assert scope(dev_projects['CMP-LZ-DEV-PROD-KEY'], 'dev', 'prod');
assert value(dev_projects['CMP-LZ-DEV-PROD-KEY'], 'cost-center') == 'PROD_PROJECT';
assert scope(dev_projects['CMP-LZ-DEV-NETWORK-KEY'], 'dev', 'network');
assert value(dev_projects['CMP-LZ-DEV-NETWORK-KEY'], 'platform') == 'iam';
assert !std.objectHasAll(dev_projects['CMP-LZ-DEV-PROD-KEY'], '_cost_scope');
assert scope(dev_vcn.subnets['SN-FRA-LZ-DEV-NETWORK-DATA-KEY'], 'dev', 'network');
assert scope(dev_vcn.subnets['SN-FRA-LZ-DEV-APP-KEY'], 'dev', 'notapplicable');
assert scope(dev_vcn.network_security_groups['NSG-FRA-LZ-DEV-PROD-APP-KEY'], 'dev', 'prod');
assert scope(project_subnet('sandbox', 'billing'), 'sandbox', 'billing');
assert scope(project_subnet('sandbox-eu', 'billing-api'), 'sandbox-eu', 'billing-api');
assert value(sandbox_platform, 'platform') == 'oke' && scope(sandbox_platform, 'sandbox', 'notapplicable');
assert scope(project_groups['GRP-LZ-DEV-PROD-ADMIN-KEY'], 'dev', 'prod');
assert value(project_groups['GRP-LZ-DEV-PROD-ADMIN-KEY'], 'cost-center') == 'PROD_PROJECT';
assert scope(project_groups['GRP-LZ-SANDBOX-PROD-ADMIN-KEY'], 'sandbox', 'prod');
assert value(project_groups['GRP-LZ-SANDBOX-PROD-ADMIN-KEY'], 'cost-center') == 'SANDBOX_PROD_PROJECT';
assert scope(iam.policies_configuration.supplied_policies['PCY-LZ-SANDBOX-PLATFORM-OKE-ADMINS-KEY'], 'sandbox', 'notapplicable');
assert scope(iam.policies_configuration.supplied_policies['PCY-LZ-DEV-PROD-ADMIN-NET-KEY'], 'dev', 'prod');
assert value(iam.identity_domains_configuration.identity_domains['COMMON-DOMAIN'], 'platform') == 'iam';
local hub_c = lz(profiles.hub_c.config).network_backends;
local nlb = hub_c.nlb_configuration.nlbs['NLB-FRA-LZ-HUB-TRUST-KEY'];
assert scope(nlb, 'shared', 'notapplicable') && value(nlb, 'platform') == 'network';
assert !std.objectHas(nlb.listeners['NLBLSNR-FRA-LZ-HUB-TRUST-KEY'], 'defined_tags');
local security = result.security_cis1.security_zones_configuration;
assert scope(security.recipes['SZ-RCP-LZ-01-CIS-L1-KEY'], 'shared', 'notapplicable');
assert scope(security.security_zones['SZ-TGT-LZ-CIS-L1-KEY'], 'shared', 'notapplicable');
assert security.default_defined_tags[prefix + 'platform'] == 'security';
local environment_zones = result.security_zones_environment.security_zones_configuration;
assert scope(environment_zones.recipes['SZ-RCP-LZ-02-SANDBOX-ENVIRONMENT-KEY'], 'sandbox', 'notapplicable');
assert scope(environment_zones.security_zones['SZ-TGT-LZ-SANDBOX-EU-ENVIRONMENT-KEY'], 'sandbox-eu', 'notapplicable');
assert environment_zones.recipes['SZ-RCP-LZ-02-SANDBOX-ENVIRONMENT-KEY'].defined_tags[prefix + 'platform'] == 'security';
assert environment_zones.security_zones['SZ-TGT-LZ-SANDBOX-EU-ENVIRONMENT-KEY'].defined_tags[prefix + 'platform'] == 'security';
local obs = result.observability_cis1;
assert scope(obs.alarms_configuration.alarms['AL-LZ-SANDBOX-VNIC-CONNTRACK-WARNING-KEY'], 'sandbox', 'notapplicable');
assert scope(obs.events_configuration.event_rules['RUL-LZ-SANDBOX-EU-NOTIFY-SECURITY-KEY'], 'sandbox-eu', 'notapplicable');
assert scope(obs.logging_configuration.log_groups['LGRP-LZ-SANDBOX-VCN-FLOW-KEY'], 'sandbox', 'notapplicable');
assert scope(obs.logging_configuration.service_logs['LOG-LZ-DEV-SUBNET-FLOW-KEY-SN-FRA-LZ-DEV-NETWORK-DATA-KEY'], 'dev', 'notapplicable');
assert scope(obs.logging_configuration.service_logs['LOG-LZ-VCN-FLOW-KEY-VCN-FRA-LZ-HUB-KEY'], 'shared', 'notapplicable');
assert std.all([
  !std.objectHas(subscription, 'defined_tags')
  for topic in std.objectValues(obs.notifications_configuration.topics)
  for subscription in topic.subscriptions
]);
assert std.all([
  !std.objectHas(namespace, 'defined_tags') && std.all([
    !std.objectHas(tag, 'defined_tags') for tag in std.objectValues(namespace.tags)
  ])
  for namespace in std.objectValues(result.governance.tags_configuration.namespaces)
]);
{ projection_contracts: true }
