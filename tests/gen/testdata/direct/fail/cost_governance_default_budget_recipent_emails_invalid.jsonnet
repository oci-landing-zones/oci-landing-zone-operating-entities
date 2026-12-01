// Each default budget recipient must be one valid email address.
// error_contains: config.cost_governance.default_budget_recipent_emails must contain valid email addresses
(import 'gen/lib/cost_governance.libsonnet').normalize({
  default_budget_recipent_emails: ['finops@example.com', 'a@b..com'],
})
