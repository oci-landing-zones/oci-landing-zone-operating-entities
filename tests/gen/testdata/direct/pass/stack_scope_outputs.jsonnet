// Stack scope controls output ownership without changing resource construction.
// contains: "complete_is_backward_compatible": true
// contains: "regional_is_allow_listed": true
// contains: "regional_hub_c_keeps_backends": true
// contains: "regional_selection_skips_home_domains": true
// contains: "regional_projection_preserves_direct_security": true
local defaults = import 'gen/defaults.libsonnet';
local generate = import 'gen/landing_zone_multi.jsonnet';
local assemble = import 'gen/assemble.libsonnet';
local render_context = import 'gen/render_context.libsonnet';
local stack_outputs = import 'gen/stack_outputs.libsonnet';

local implicit_complete = generate(defaults.hub_c);
local explicit_complete = generate(defaults.hub_c { stack_scope: 'complete' });
local regional_config = defaults.hub_c + {
  region: 'uk-london-1',
  region_short_name: 'lhr',
  stack_scope: 'regional',
};
local regional = generate(regional_config);
local domains = assemble(render_context.from_raw_config(regional_config));
local expected_regional = [
  'network.json',
  'network_backends.json',
  'observability_cis2.json',
  'security_cis2.json',
];

{
  complete_is_backward_compatible:
    implicit_complete == explicit_complete,
  regional_is_allow_listed:
    std.sort(std.objectFields(regional)) == std.sort(expected_regional) &&
    !std.objectHas(regional['security_cis2.json'], 'cloud_guard_configuration') &&
    !std.objectHas(regional['security_cis2.json'], 'security_zones_configuration') &&
    std.objectHas(regional['security_cis2.json'], 'vaults_configuration') &&
    !std.objectHas(
      regional['observability_cis2.json'],
      'home_region_events_configuration'
    ),
  regional_selection_skips_home_domains:
    regional == stack_outputs(domains + {
      iam: error 'Regional output evaluated IAM',
      governance: error 'Regional output evaluated governance',
      security_cis1: error 'CIS2 output evaluated CIS1',
    }),
  regional_projection_preserves_direct_security:
    std.objectHas(domains.security_cis2, 'cloud_guard_configuration') &&
    std.objectHas(std.objectValues(domains.security_cis2.vaults_configuration.keys)[0], 'service_grantees') &&
    !std.objectHas(std.objectValues(regional['security_cis2.json'].vaults_configuration.keys)[0], 'service_grantees'),
  regional_hub_c_keeps_backends:
    std.objectHas(regional, 'network_backends.json'),
}
