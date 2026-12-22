// gen/defaults.libsonnet
// Default configs for all hub types.
// Each hub type gets a complete config that can be passed to config.normalize().
local hub_models = import 'hub/models.libsonnet';

local base = {
  region: 'eu-frankfurt-1',
  region_short_name: 'fra',
  realm: 'oc1',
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
  [kind]: base + { hub: { kind: kind, network: { vcn: '10.0.0.0/21' } } }
  for kind in std.objectFields(hub_models)
}
