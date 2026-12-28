local defaults = import '../../../../defaults.libsonnet';

local published(config) = {
  config: config + {
    cost_governance: {
      tags_enabled: true,
      budgets: {
        'BUDGET-LANDINGZONE-KEY': {},
      },
    },
  },
};

{
  hub_a: published(defaults.hub_a),
  hub_b: published(defaults.hub_b),
  hub_c: published(defaults.hub_c),
  hub_d: published(defaults.hub_d),
  hub_d_fw: published(defaults.hub_d + {
    hub+: {
      floating_ip_targets: {
        trust: 'TRUST FLOATING PRIVATE IP OCID IN TRUST SUBNET, e.g. ocid1.privateip.oc1.eu-frankfurt-1.vrnadrav...',
        untrust: 'UNTRUST FLOATING PRIVATE IP OCID IN UNTRUST SUBNET, e.g. ocid1.privateip.oc1.eu-frankfurt-1.vrnadrav...',
      },
    },
  }),
  hub_e: published(defaults.hub_e),
}
