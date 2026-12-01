// A budget tag target must be an object with name and value fields.
// error_contains: config.cost_governance.budgets.BUDGET-ENV-PROD-KEY.tag must be an object
(import 'gen/lib/cost_governance.libsonnet').normalize({
  budgets: {
    'BUDGET-ENV-PROD-KEY': { tag: 'prod' },
  },
})
