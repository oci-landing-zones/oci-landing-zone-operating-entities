// Common IAM and observability outputs for the ExaDB multi-stack publications.
local compartments = import 'compartments.libsonnet';
local cost_tags = import '../../lib/cost_tags.libsonnet';
local extensions = import '../../extensions.libsonnet';
local project_db = import 'project_db.libsonnet';

function(ctx, product, definition, descriptions, label)
  local resolved = extensions.resolve_by_type({
    extension_entries: ctx.extension_entries,
    extension_type: product.code,
    extension_definition: definition,
    publication_label: label,
  } + ctx.extension_routing_context());
  local state = resolved.state;
  local platforms = [
    {
      scope: params.topology,
      components: project_db.normalize_components(
        product,
        params.config_params,
        inferred=params.scope_config.extension_entry_components
      ),
    }
    for result in state.results
    for params in [result.render_params]
  ];
  local n = ctx.n;
  local compartment_inputs = {
    config: ctx.config,
    product: product,
    naming: n,
    descriptions: descriptions,
    projects: project_db.publication_specs(resolved.entries, product, ctx.topo),
    tag_key: 'tagns-lz-role.tag-lz-role',
    platforms: platforms,
  };
  local db_platforms = [platform for platform in platforms if platform.components.database];
  local shared_db_platforms = [platform for platform in db_platforms if platform.scope.scope_type == 'shared'];
  local alarm_scope = (shared_db_platforms + db_platforms + platforms)[0].scope;
  local security_compartment = n.key_global('CMP', ['SECURITY']);
  local security_defaults = cost_tags.field(ctx.config, 'observability', field='default_defined_tags') + {
    default_compartment_id: security_compartment,
  };

  {
    identity: state.iam + {
      compartments_configuration: {
        enable_delete: 'true',
        compartments: compartments.flat(compartment_inputs),
      },
      identity_domain_groups_configuration+: {
        default_identity_domain_id: 'COMMON-DOMAIN',
      },
    },
    observability: state.observability_cis1 + {
      alarms_configuration+: cost_tags.field(ctx.config, 'observability', alarm_scope.scope_name, field='default_defined_tags') + {
        default_compartment_id: project_db.platform_db_key(product, n, alarm_scope),
      },
      events_configuration+: security_defaults,
      notifications_configuration+: security_defaults,
    },
    networked_results:: [
      result
      for result in state.results
      if result.metadata.has_network
    ],
  }
