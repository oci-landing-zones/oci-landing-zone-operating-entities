// gen/defaults.libsonnet
// Default configs for all hub types.
// Each hub type gets a complete config that can be passed to config.normalize().
local realm_catalog = import 'realm-regions.json';
local default_realm = realm_catalog.defaultRealm;
local default_region = realm_catalog.realms[default_realm].regions[0];
local base = {
  region: default_region.id,
  region_short_name: default_region.shortName,
  realm: default_realm,
  security_targets: ['prod'],
  environments: {
    prod: {
      project_network: { network: { vcn: '10.0.64.0/21' } },
      projects: { proj1: {} },
    },
    preprod: {
      project_network: { network: { vcn: '10.0.128.0/21' } },
      projects: { proj1: {} },
    },
  },
};

{
  hub_a: base { hub: { kind: 'hub_a', network: { vcn: '10.0.0.0/21' } } },
  hub_b: base { hub: { kind: 'hub_b', network: { vcn: '10.0.0.0/21' } } },
  hub_c: base { hub: { kind: 'hub_c', network: { vcn: '10.0.0.0/21' } } },
  hub_d: base + { hub: { kind: 'hub_d', network: { vcn: '10.0.0.0/21' } } },
  hub_e: base { hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/21' } } },
}
