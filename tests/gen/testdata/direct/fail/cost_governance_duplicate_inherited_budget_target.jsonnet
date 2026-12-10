// A custom budget cannot duplicate a selected tag budget preset.
// error_contains: Duplicate active budget targets in config.cost_governance: tagns-lz-cost-governance.tag-lz-environment.prod
(import 'gen/landing_zone.libsonnet')({
  hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/21' } },
  cost_governance: {
    budgets: {
      'BUDGET-ENV-PROD-KEY': {},
      'BUDGET-CUSTOM-PROD-KEY': {
        name: 'budget-production', amount: 4500,
        tag: { name: 'tag-lz-environment', value: 'prod' },
      },
    },
  },
}).governance
