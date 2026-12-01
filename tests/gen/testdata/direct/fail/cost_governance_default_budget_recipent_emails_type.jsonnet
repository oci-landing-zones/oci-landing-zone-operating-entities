// Default budget recipients must be supplied as an array.
// error_contains: config.cost_governance.default_budget_recipent_emails must be an array
(import 'gen/lib/cost_governance.libsonnet').normalize({
  default_budget_recipent_emails: 'finops@example.com',
})
