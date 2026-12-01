// Owner must be one valid email address.
// error_contains: config.cost_governance.default_owner_email must be one valid email address
(import 'gen/lib/cost_governance.libsonnet').normalize({
  "default_owner_email": "one@example.com,two@example.com"
})
