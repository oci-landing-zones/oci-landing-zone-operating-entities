local assemble = import '../../../assemble.libsonnet';
local flow_logs = import '../../../builders/observability/flow_logs.libsonnet';
local explicit_flow_logs = import '../../../lib/explicit_flow_logs.libsonnet';
local publication_network = import '../../../lib/publication_network.libsonnet';
local render_context = import '../../../render_context.libsonnet';
local descriptions = import '../descriptions.libsonnet';
local exacs = import '../exacs.libsonnet';
local products = import '../../exadb/products.libsonnet';
local publication = import '../../exadb/publication.libsonnet';

local network(categories) = {
  network_configuration: { network_configuration_categories: categories },
};

{
  render(config)::
    local ctx = render_context.from_raw_config(config);
    local n = ctx.n;
    local common = publication(ctx, products.exacs, exacs, descriptions, 'EXACS multi-stack');
    local networked = [
      {
        scope: result.render_params.topology,
        categories: result.contributions.network.network_configuration.network_configuration_categories,
      }
      for result in common.networked_results
    ];
    local drg_key = n.key('DRG', ['HUB']);
    local drg_route_keys(category) = [
      route_key
      for vcn in std.objectValues(category.vcns)
      for table in std.objectValues(vcn.route_tables)
      for route_key in std.objectFields(table.route_rules)
      if std.get(table.route_rules[route_key], 'network_entity_key', inc_hidden=false) == drg_key
    ];
    local stage(drop_drg_routes=false) = network({
      [key]:
        local category = entry.categories[key];
        publication_network.network_category(
          category,
          n,
          route_keys_to_drop=if drop_drg_routes then drg_route_keys(category) else [],
          strip_nat_gateways=false
        )
      for entry in networked
      for key in std.objectFields(entry.categories)
    });
    local extension_keys = [key for entry in networked for key in std.objectFields(entry.categories)];
    local final_network = stage();
    local full_network = assemble(ctx).network;
    local full_categories = full_network.network_configuration.network_configuration_categories;

    local logging_scopes = [
      local scope = entry.scope;
      {
        key_segments: scope.key_segments + ['PLATFORM', scope.platform_name],
        name_segments: scope.name_segments + [scope.platform_name],
        environment: scope.scope_name,
        compartment_id: scope.network_compartment_key,
        network_category_keys: std.objectFields(entry.categories),
        security_compartment_id:
          n.key_global('CMP', (if scope.scope_type == 'shared' then [] else scope.key_segments) + ['SECURITY']),
      }
      for entry in networked
    ];
    local logging_overlay = if std.length(logging_scopes) == 0 then {} else {
      logging_configuration+: flow_logs(ctx.config, n, logging_scopes),
    };

    {
      network_pre: stage(drop_drg_routes=true),
      network: final_network,
      hub_post: full_network + {
        network_configuration+: {
          network_configuration_categories: {
            [key]: full_categories[key]
            for key in std.objectFields(full_categories)
            if !std.member(extension_keys, key)
          },
        },
      },
      identity: common.identity,
      observability: explicit_flow_logs(final_network, common.observability + logging_overlay),
    },
}
