// New budget entries follow the Factory budget key convention.
// error_contains: BUDGET-CUSTOM-<ID>-KEY
(import 'gen/lib/cost_governance.libsonnet').normalize({
  budgets: {
    'BUDGET-UNKNOWN-KEY': { name: 'budget-qa', amount: 400, tag: { name: 'tag-lz-environment', value: 'qa' } },
  },
})
