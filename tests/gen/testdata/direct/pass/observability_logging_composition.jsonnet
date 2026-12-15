// Base observability supplies its flow logs and log groups when composed over existing logging.
// contains: "base_owns_logging_maps": true
local observability = import 'gen/builders/observability.libsonnet';
local render_context = import 'gen/render_context.libsonnet';
local ctx = render_context.from_raw_config({ hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/21' } } });
local logging = observability(ctx.config, ctx.n, ctx.realm_constants, ctx.topo).cis1.logging_configuration;
local existing = {
  flow_logs: { previous_flow: {} },
  log_groups: { previous_group: {} },
  service_logs: { application: {} },
};
local composed = existing + logging;
{
  base_owns_logging_maps:
    composed.flow_logs == logging.flow_logs &&
    composed.log_groups == logging.log_groups &&
    composed.service_logs == existing.service_logs,
}
