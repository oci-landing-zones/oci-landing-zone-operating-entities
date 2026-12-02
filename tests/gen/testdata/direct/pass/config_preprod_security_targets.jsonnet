// Select separate environment zones by their stable compartment and recipe keys.
local multi = import 'gen/landing_zone_multi.jsonnet';
local outputs = multi({
  region: 'eu-frankfurt-1',
  region_short_name: 'fra',
  realm: 'oc1',
  cis_level: 1,
  security_targets: ['qa-eu', 'preprod'],
  hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/21' } },
  environments: {
    prod: {},
    'qa-eu': {},
    preprod: {
      project_network: { network: { vcn: '10.0.64.0/21' } },
      projects: { proj1: {} },
      platforms: {
        oke: {
          network: { vcn: '10.0.80.0/20' },
          extension: {
            type: 'oke_simple',
            params: {
              kubernetes_version: 'v1.35.2',
              services_cidr: '10.96.0.0/16',
              api_endpoint_allowed_cidrs: ['10.0.1.0/24'],
            },
          },
        },
      },
    },
  },
});
local configuration = outputs['security_zones_environment_cis1.json'].security_zones_configuration;
{
  recipe_keys: std.objectFields(configuration.recipes),
  zone_targets: {
    [key]: zone.compartment_id
    for key in std.objectFields(configuration.security_zones)
    for zone in [configuration.security_zones[key]]
  },
}
