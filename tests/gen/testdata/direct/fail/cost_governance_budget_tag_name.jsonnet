// Budget tag names must be supported cost governance tags.
// error_contains: config.cost_governance.budgets.BUDGET-ENV-PROD-KEY.tag.name
(import 'gen/lib/cost_governance.libsonnet').normalize({
  budgets: {
    'BUDGET-ENV-PROD-KEY': { tag: { name: 'unknown', value: 'prod' } },
  },
})
