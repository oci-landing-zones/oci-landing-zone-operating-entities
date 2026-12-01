// Two custom budgets cannot target the same tag name and value.
// error_contains: Duplicate active budget targets in config.cost_governance: tagns-lz-cost-governance.tag-lz-environment.qa
local qa_budget = { amount: 400, tag_name: 'tag-lz-environment', tag_value: 'qa' };
(import 'gen/landing_zone.libsonnet')({
  hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/21' } },
  cost_governance: {
    additional_budgets: {
      'BUDGET-CUSTOM-QA-KEY': qa_budget + { name: 'budget-qa' },
      'BUDGET-CUSTOM-QA2-KEY': qa_budget + { name: 'budget-qa-second' },
    },
  },
}).governance
