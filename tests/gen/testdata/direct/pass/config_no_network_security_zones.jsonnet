// Environments without networks can opt in to a separate Security Zones configuration.
local multi = import 'gen/landing_zone_multi.jsonnet';
local config = {
  cis_level: 1,
  hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/21' } },
  environments: {
    prod: {
      projects: { proj1: {} },
    },
  },
};
local filename = 'security_zones_environment_cis1.json';
local outputs = multi(config { security_targets: ['prod'] });
local baseline = outputs['security_cis1.json'].security_zones_configuration;
local addon = outputs[filename];
local compartments = outputs['iam.json'].compartments_configuration.compartments['CMP-LANDINGZONE-KEY'].children;
local environment_zones = addon.security_zones_configuration;
local recipe = environment_zones.recipes['SZ-RCP-LZ-02-PROD-ENVIRONMENT-KEY'];
local zone = environment_zones.security_zones['SZ-TGT-LZ-PROD-ENVIRONMENT-KEY'];
{
  baseline_keys: std.objectFields(baseline.security_zones),
  addon_has_only_security_zones: std.objectFields(addon) == ['security_zones_configuration'],
  addon_targets_existing_compartments:
    std.objectHas(compartments, recipe.compartment_id) &&
    std.objectHas(compartments, zone.compartment_id),
  addon_recipe_compartment: recipe.compartment_id,
  addon_target: zone.compartment_id,
  addon_is_opt_in: std.all([
    local result = multi(input);
    !std.objectHas(result, filename) && result['security_cis1.json'] == outputs['security_cis1.json']
    for input in [config, config { security_targets: [] }, config { security_targets: null }]
  ]),
}
