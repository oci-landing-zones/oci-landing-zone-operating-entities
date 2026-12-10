// An explicit default budget recipient list must contain at least one address.
// error_contains: config.cost_governance.default_budget_recipent_emails must contain at least one value
(import 'gen/lib/cost_governance.libsonnet').normalize({
  default_budget_recipent_emails: [],
})
