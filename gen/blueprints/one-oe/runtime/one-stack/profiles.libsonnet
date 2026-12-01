local defaults = import '../../../../defaults.libsonnet';

local published(config) = {
  config: config + {
    cost_governance: {
      tags_enabled: true,
      budgets: {
        'BUDGET-LANDINGZONE-KEY': {},
        'BUDGET-COST-CENTER-CC12345-KEY': {},
        'BUDGET-BUSINESS-UNIT-IT-KEY': {},
        'BUDGET-BUSINESS-UNIT-FINANCE-KEY': {},
        'BUDGET-BUSINESS-UNIT-RETAIL-KEY': {},
        'BUDGET-ENV-PROD-KEY': {},
        'BUDGET-ENV-PREPROD-KEY': {},
        'BUDGET-PROJ1-KEY': {},
      },
    },
  },
};

{
  hub_a: published(defaults.hub_a),
  hub_b: published(defaults.hub_b),
  hub_c: published(defaults.hub_c),
  hub_e: published(defaults.hub_e),
}
