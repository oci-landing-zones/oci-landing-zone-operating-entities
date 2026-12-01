// A budget tag target must name one non-empty value.
// error_contains: config.cost_governance.budgets.BUDGET-ENV-PROD-KEY.tag.value
(import 'gen/lib/cost_governance.libsonnet').normalize({
  budgets: {
    'BUDGET-ENV-PROD-KEY': { tag: { name: 'tag-lz-environment', value: [] } },
  },
})
