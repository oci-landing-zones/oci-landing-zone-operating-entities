// Security switches target their own services and retain the independent environment-zone stack.
// contains: "verified": true
local render = import 'gen/landing_zone_multi.jsonnet';
local base = {
  hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/21' } },
  environments: { prod: { projects: { app: {} } } },
  security_targets: ['prod'],
};
local disabled = {
  enable_cloud_guard: false,
  enable_landing_zone_security_zone: false,
  enable_vulnerability_scanning: false,
};
local settings(output, name) = output[name + '_cis2.json'];
local enabled = render(base);
local off = render(base + disabled);
local security = settings(off, 'security');
local observability = settings(off, 'observability');
local policies(output) = std.flattenArrays([
  policy.statements for policy in std.objectValues(output['iam.json'].policies_configuration.supplied_policies)
]);
local scanning_policy(statement) = std.length(std.findSubstr('vss-family', statement)) > 0 ||
                                  std.length(std.findSubstr('vulnerability-scanning-service', statement)) > 0;
assert std.objectHas(settings(enabled, 'security'), 'cloud_guard_configuration');
assert std.objectHas(settings(enabled, 'security'), 'scanning_configuration');
assert std.objectHas(settings(enabled, 'security'), 'security_zones_configuration');
assert std.length([s for s in policies(enabled) if scanning_policy(s)]) > 0;
assert std.all([!scanning_policy(s) for s in policies(off)]);
assert !std.objectHas(security, 'cloud_guard_configuration');
assert !std.objectHas(security, 'scanning_configuration');
assert !std.objectHas(security, 'security_zones_configuration');
assert std.objectHas(security, 'vaults_configuration');
assert !std.objectHas(observability.home_region_events_configuration.event_rules, 'RUL-LZ-CLOUDGUARD-KEY');
assert !std.objectHas(observability.notifications_configuration.topics, 'NOTT-LZ-CLOUDGUARD-KEY');
assert std.objectHas(observability.notifications_configuration.topics, 'NOTT-LZ-IAM-KEY');
assert std.objectFields(off['security_zones_environment_cis2.json'].security_zones_configuration.recipes) ==
       ['SZ-RCP-LZ-02-PROD-ENVIRONMENT-KEY'];
local only_baseline_off = settings(render(base + { enable_landing_zone_security_zone: false }), 'security');
assert std.objectHas(only_baseline_off, 'cloud_guard_configuration') &&
       std.objectHas(only_baseline_off, 'scanning_configuration') &&
       !std.objectHas(only_baseline_off, 'security_zones_configuration');
local regional = render(base + disabled + { stack_scope: 'regional', cis_level: 1 });
assert !std.objectHas(regional['security_cis1.json'], 'scanning_configuration');
assert !std.objectHas(regional, 'security_zones_environment_cis1.json');
{ verified: true }
