local assemble = import '../../../assemble.libsonnet';
local cost_tags = import '../../../lib/cost_tags.libsonnet';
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
      local scope = result.render_params.topology;
      local key = publication_network.category_key(scope);
      {
        scope: scope,
        key: key,
        category: result.contributions.network.network_configuration.network_configuration_categories[key],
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
      [entry.key]: publication_network.network_category(
        entry.category,
        n,
        route_keys_to_drop=if drop_drg_routes then drg_route_keys(entry.category) else [],
        strip_nat_gateways=false
      )
      for entry in networked
    });
    local extension_keys = [entry.key for entry in networked];
    local final_network = stage();
    local full_network = assemble(ctx).network;
    local full_categories = full_network.network_configuration.network_configuration_categories;

    local security_compartment = n.key_global('CMP', ['SECURITY']);
    local flow_logging = std.foldl(
      function(logging, entry)
        local scope = entry.scope;
        local segments = scope.key_segments + ['PLATFORM', scope.platform_name];
        local group_key = n.key_global('LGRP', segments + ['VCN', 'FLOW']);
        local tags = cost_tags.field(ctx.config, 'observability', scope.scope_name);
        logging + {
          flow_logs+: {
            [n.key_global('LOG', segments + [resource, 'FLOW'])]: tags + {
              log_group_id: group_key,
              target_compartment_ids: [scope.network_compartment_key],
              target_resource_type: resource,
            }
            for resource in ['subnet', 'vcn']
          },
          log_groups+: {
            [group_key]: tags + {
              name: n.display_global('lgrp', scope.name_segments + [scope.platform_name, 'vcn', 'flow']),
              compartment_id:
                if scope.scope_type == 'shared' then security_compartment
                else n.key_global('CMP', scope.key_segments + ['SECURITY']),
            },
          },
        },
      networked,
      {}
    );
    local logging_overlay = if std.length(networked) == 0 then {} else {
      logging_configuration+: cost_tags.field(ctx.config, 'observability', field='default_defined_tags') + {
        default_compartment_id: security_compartment,
      } + flow_logging,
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
