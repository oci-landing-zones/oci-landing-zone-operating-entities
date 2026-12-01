// FinOps activation must be boolean.
// error_contains: config.cost_governance.tags_enabled must be a boolean
(import 'gen/lib/cost_governance.libsonnet').normalize({
  "tags_enabled": "false"
})
