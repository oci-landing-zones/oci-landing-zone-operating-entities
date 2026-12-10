local cost_tags = import '../../../lib/cost_tags.libsonnet';
local extensions = import '../../../extensions.libsonnet';
local render_context = import '../../../render_context.libsonnet';
local exacc = import '../exacc.libsonnet';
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
        extension_type: 'exacc',
        extension_definition: exacc,
        publication_label: 'ExaCC multi-stack',
      } + ctx.extension_routing_context()
    );
    local exacc_entries = resolved.entries;
    local extension_state = resolved.state;

    local tag_key = 'tagns-lz-role.tag-lz-role';
    local product = products.exacc;
    local entry_components(entry) =
      local inferred_components =
        if std.objectHas(entry.platform_config, 'publication_components') then
          entry.platform_config.publication_components
        else null;
      exadb_project_db.normalize_components(product, entry.platform_config.extension.params, inferred_components);
    local platform_db_key(scope) =
      exadb_project_db.platform_db_key(product, n, scope);
    local platform_compartments = exadb_project_db.flat_platform_compartments({
      config: ctx.config,
      product: product,
      naming: n,
      descriptions: descriptions,
      entries: exacc_entries,
      tag_key: tag_key,
    });
    local project_db_compartments = exadb_project_db.flat_project_compartments({
      config: ctx.config,
      product: product,
      naming: n,
      descriptions: descriptions,
      entries: exacc_entries,
      tag_key: tag_key,
      topology: ctx.topo,
    });

    local db_entries = [
      entry
      for entry in exacc_entries
      if entry_components(entry).database
    ];
    local shared_db_entries = [
      entry
      for entry in db_entries
      if entry.scope.scope_type == 'shared'
    ];
    local alarm_scope =
      if std.length(shared_db_entries) > 0 then shared_db_entries[0].scope
      else if std.length(db_entries) > 0 then db_entries[0].scope
      else exacc_entries[0].scope;
    local defaults(environment='shared') = cost_tags.field(ctx.config, 'observability', environment, field='default_defined_tags');
    local security_compartment = n.key_global('CMP', ['SECURITY']);

    {
      identity: extension_state.iam {
        compartments_configuration: {
          enable_delete: 'true',
          compartments: platform_compartments + project_db_compartments,
        },
        identity_domain_groups_configuration+: {
          default_identity_domain_id: 'COMMON-DOMAIN',
        },
      },

      observability: extension_state.observability_cis1 {
        alarms_configuration+: defaults(alarm_scope.scope_name) + {
          default_compartment_id: platform_db_key(alarm_scope),
        },
        events_configuration+: defaults() + {
          default_compartment_id: security_compartment,
        },
        notifications_configuration+: defaults() + {
          default_compartment_id: security_compartment,
        },
      },
    }
}
