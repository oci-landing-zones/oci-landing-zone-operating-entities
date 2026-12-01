// A custom budget cannot duplicate an active inherited tag budget.
// error_contains: Duplicate active budget targets in config.cost_governance: tagns-lz-cost-governance.tag-lz-environment.prod
(import 'gen/landing_zone.libsonnet')({
  hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/21' } },
  cost_governance: {
    additional_budgets: {
      'BUDGET-CUSTOM-PROD-KEY': {
        name: 'budget-production', amount: 4500, tag_name: 'tag-lz-environment', tag_value: 'prod',
      },
    },
  },
}).governance
