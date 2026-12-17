// Built-in component placement for workload extensions with type-specific defaults.
{
  exacs(entry, has_shared_platform, has_network)::
    local params = entry.platform_config.extension.params;
    local project_db_only =
      std.objectHas(params, 'project_db_compartments') && params.project_db_compartments != null && !has_network;
    {
      infrastructure: entry.scope.scope_type == 'shared' || !has_shared_platform || project_db_only,
      database: has_network || project_db_only,
    },
}
