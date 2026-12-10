local cost_tags = import '../../../lib/cost_tags.libsonnet';
local explicit_flow_logs = import '../../../lib/explicit_flow_logs.libsonnet';
local extensions = import '../../../extensions.libsonnet';
local lz = import '../../../landing_zone.libsonnet';
local publication_network = import '../../../lib/publication_network.libsonnet';
local render_context = import '../../../render_context.libsonnet';
local exacs = import '../exacs.libsonnet';
local descriptions = import '../descriptions.libsonnet';
local exadb_project_db = import '../../exadb/project_db.libsonnet';
local products = import '../../exadb/products.libsonnet';

{
  render(config)::
    local ctx = render_context.from_raw_config(config);
    local n = ctx.n;
    local resolved = extensions.resolve_by_type(
      {
        extension_entries: ctx.extension_entries,
        extension_type: 'exacs',
        extension_definition: exacs,
        publication_label: 'EXACS multi-stack',
      } + ctx.extension_routing_context(config.hub.kind == 'hub_e')
    );
    local exacs_entries = resolved.entries;
    local extension_state = resolved.state;
    local has_network(entry) =
      std.objectHas(entry.platform_config, 'network') && entry.platform_config.network != null;
    local has_project_db(entry) =
      local cfg = entry.platform_config.extension.params;
      std.objectHas(cfg, 'project_db_compartments') && cfg.project_db_compartments != null;
    local has_shared_exacs =
      std.length([
        entry
        for entry in exacs_entries
        if entry.scope.scope_type == 'shared'
      ]) > 0;
    local publication_components(entry) =
      if std.objectHas(entry.platform_config, 'publication_components') then
        entry.platform_config.publication_components
      else
        local project_db_only = has_project_db(entry) && !has_network(entry);
        {
          infrastructure:
            entry.scope.scope_type == 'shared' ||
            !has_shared_exacs ||
            project_db_only,
          database: has_network(entry) || project_db_only,
        };
    local exacs_entries_with_components = [
      entry {
        platform_config+: {
          publication_components: publication_components(entry),
        },
      }
      for entry in exacs_entries
    ];

    local entry_indices =
      if std.length(exacs_entries) > 0 then std.range(0, std.length(exacs_entries) - 1)
      else [];
    local networked_specs = [
      {
        entry: exacs_entries[i],
        result: extension_state.results[i],
      }
      for i in entry_indices
      if extension_state.results[i].metadata.has_network
    ];

    local drg_route_keys(category) =
      local drg_key = n.key('DRG', ['HUB']);
      std.flattenArrays([
        std.flattenArrays([
          [
            route_key
            for route_key in std.objectFields(category.vcns[vcn_key].route_tables[rt_key].route_rules)
            if std.objectHas(
              category.vcns[vcn_key].route_tables[rt_key].route_rules[route_key],
              'network_entity_key'
            ) &&
               category.vcns[vcn_key].route_tables[rt_key].route_rules[route_key].network_entity_key == drg_key
          ]
          for rt_key in std.objectFields(category.vcns[vcn_key].route_tables)
        ])
        for vcn_key in std.objectFields(category.vcns)
      ]);
    local multi_stack_category(spec, drop_drg_routes=false) =
      local scope = spec.entry.scope;
      local exacs_category =
        spec.result.contributions.network.network_configuration.network_configuration_categories[
          publication_network.category_key(scope)
        ];
      publication_network.network_category(
        exacs_category,
        n,
        if drop_drg_routes then drg_route_keys(exacs_category) else [],
        false
      );
    local network_categories = {
      [publication_network.category_key(spec.entry.scope)]: multi_stack_category(spec)
      for spec in networked_specs
    };
    local network_pre_categories = {
      [publication_network.category_key(spec.entry.scope)]: multi_stack_category(spec, true)
      for spec in networked_specs
    };
    local full_network = lz(config).network;
    local full_network_categories =
      full_network.network_configuration.network_configuration_categories;
    local extension_category_keys = [
      publication_network.category_key(spec.entry.scope)
      for spec in networked_specs
    ];
    local hub_post = full_network {
      network_configuration+: {
        network_configuration_categories: {
          [key]: full_network_categories[key]
          for key in std.objectFields(full_network_categories)
          if !std.member(extension_category_keys, key)
        },
      },
    };

    local tag_key = 'tagns-lz-role.tag-lz-role';
    local product = products.exacs;
    local platform_db_key(scope) =
      exadb_project_db.platform_db_key(product, n, scope);
    local platform_compartments = exadb_project_db.flat_platform_compartments({
      config: ctx.config,
      product: product,
      naming: n,
      descriptions: descriptions,
      entries: exacs_entries_with_components,
      tag_key: tag_key,
    });
    local project_db_flat_compartments = exadb_project_db.flat_project_compartments({
      config: ctx.config,
      product: product,
      naming: n,
      descriptions: descriptions,
      entries: exacs_entries,
      tag_key: tag_key,
      topology: ctx.topo,
    });

    local db_entries = [
      entry
      for entry in exacs_entries_with_components
      if entry.platform_config.publication_components.database
    ];
    local shared_db_entries = [
      entry
      for entry in db_entries
      if entry.scope.scope_type == 'shared'
    ];
    local alarm_scope =
      if std.length(shared_db_entries) > 0 then shared_db_entries[0].scope
      else if std.length(db_entries) > 0 then db_entries[0].scope
      else exacs_entries[0].scope;
    local defaults(environment='shared') = cost_tags.field(ctx.config, 'observability', environment, field='default_defined_tags');
    local security_compartment = n.key_global('CMP', ['SECURITY']);
    local extension_observability = extension_state.observability_cis1 {
      alarms_configuration+: defaults(alarm_scope.scope_name) + {
        default_compartment_id: platform_db_key(alarm_scope),
      },
      events_configuration+: defaults() + {
        default_compartment_id: security_compartment,
      },
      notifications_configuration+: defaults() + {
        default_compartment_id: security_compartment,
      },
    };

    local security_compartment_for(scope) =
      if scope.scope_type == 'shared' then security_compartment
      else n.key_global('CMP', scope.key_segments + ['SECURITY']);
    local flow_logs = std.foldl(
      function(acc, spec)
        local scope = spec.entry.scope;
        local segments = scope.key_segments + ['PLATFORM', scope.platform_name];
        local log_group_key =
          n.key_global('LGRP', segments + ['VCN', 'FLOW']);
        acc + {
          [n.key_global('LOG', segments + ['SUBNET', 'FLOW'])]: cost_tags.field(ctx.config, 'observability', scope.scope_name) + {
            log_group_id: log_group_key,
            target_compartment_ids: [scope.network_compartment_key],
            target_resource_type: 'subnet',
          },
          [n.key_global('LOG', segments + ['VCN', 'FLOW'])]: cost_tags.field(ctx.config, 'observability', scope.scope_name) + {
            log_group_id: log_group_key,
            target_compartment_ids: [scope.network_compartment_key],
            target_resource_type: 'vcn',
          },
        },
      networked_specs,
      {}
    );
    local log_groups = std.foldl(
      function(acc, spec)
        local scope = spec.entry.scope;
        local segments = scope.key_segments + ['PLATFORM', scope.platform_name];
        acc + {
          [n.key_global('LGRP', segments + ['VCN', 'FLOW'])]: cost_tags.field(ctx.config, 'observability', scope.scope_name) + {
            name: n.display_global('lgrp', scope.name_segments + [scope.platform_name, 'vcn', 'flow']),
            compartment_id: security_compartment_for(scope),
          },
        },
      networked_specs,
      {}
    );
    local flow_logging_overlay =
      if std.length(networked_specs) > 0 then {
        logging_configuration+: defaults() + {
          default_compartment_id: security_compartment,
          flow_logs+: flow_logs,
          log_groups+: log_groups,
        },
      } else {};

    {
      network_pre: {
        network_configuration: {
          network_configuration_categories: network_pre_categories,
        },
      },
      network: {
        network_configuration: {
          network_configuration_categories: network_categories,
        },
      },
      hub_post: hub_post,
      identity: extension_state.iam {
        compartments_configuration: {
          enable_delete: 'true',
          compartments: platform_compartments + project_db_flat_compartments,
        },
        identity_domain_groups_configuration+: {
          default_identity_domain_id: 'COMMON-DOMAIN',
        },
      },
      observability: explicit_flow_logs(
        { network_configuration: { network_configuration_categories: network_categories } },
        extension_observability + flow_logging_overlay
      ),
    },
}
