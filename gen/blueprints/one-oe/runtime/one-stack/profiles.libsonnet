local defaults = import '../../../../defaults.libsonnet';

local published(config) = {
  config: config + {
    cost_governance: { tag_resource_labels: true },
  },
};

{
  hub_a: published(defaults.hub_a),
  hub_b: published(defaults.hub_b),
  hub_c: published(defaults.hub_c),
  hub_e: published(defaults.hub_e),
}
