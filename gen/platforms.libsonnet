// Collect environment and shared platforms with their topology and extension scope.
local inventory = import 'lib/scope_inventory.libsonnet';

{
  has_network(pe)::
    if std.objectHasAll(pe, 'network_vcn') then pe.network_vcn != null
    else std.objectHas(pe.platform_config, 'network') && pe.platform_config.network != null,

  collect_entries(config, topo, shared_platforms=null)::
    local ordered_env_entries = topo.ordered_env_entries();
    local environment_projects = {
      [entry.qualified_name]: topo.project_names(entry)
      for entry in ordered_env_entries
    };
    local environment_entries = {
      [entry.qualified_name]: entry
      for entry in ordered_env_entries
    };
    local environment_entries_by_env_name = {
      [entry.env_name]: entry
      for entry in ordered_env_entries
      if std.length([
        other
        for other in ordered_env_entries
        if other.env_name == entry.env_name
      ]) == 1
    };
    local environment_projects_by_env_name = {
      [name]: environment_projects[environment_entries_by_env_name[name].qualified_name]
      for name in std.objectFields(environment_entries_by_env_name)
    };
    local environment_labels = {
      [entry.qualified_name]: {
        scope_title: std.join(' ', entry.display_segments),
        scope_long_title:
          if entry.mode == 'one_oe' then topo.env_display_long(entry.env_name)
          else std.join(' ', entry.display_segments),
        env_name: entry.env_name,
        entry: entry,
      }
      for entry in ordered_env_entries
    };
    local scope_config = {
      environment_entries: environment_entries,
      environment_entries_by_env_name: environment_entries_by_env_name,
      environment_projects: environment_projects,
      environment_projects_by_env_name: environment_projects_by_env_name,
      environment_labels: environment_labels,
    };
    local env_platform_entries = [
      {
        scope: topo.env_platform(entry, platform.name),
        scope_config: scope_config + { projects: environment_projects[entry.qualified_name] },
        platform_config: platform.config,
        network_vcn:: platform.vcn,
      }
      for entry in ordered_env_entries
      for platform in entry.inventory.platforms
    ];
    local shared_scopes = if shared_platforms != null then shared_platforms else inventory.platforms(
      if std.objectHas(config, 'shared_platforms') then config.shared_platforms else {}
    );
    local shared_platform_entries = [
      {
        scope: topo.shared_platform(platform.name),
        scope_config: scope_config + { projects: [] },
        platform_config: platform.config,
        network_vcn:: platform.vcn,
      }
      for platform in shared_scopes
    ];
    local all_platform_entries = env_platform_entries + shared_platform_entries;
    {
      all_platform_entries: all_platform_entries,
      networked_platforms:: [pe for pe in all_platform_entries if $.has_network(pe)],
      extension_entries: [
        pe
        for pe in all_platform_entries
        if std.objectHas(pe.platform_config, 'extension')
      ],
      network_only_platforms: [
        pe
        for pe in all_platform_entries
        if !std.objectHas(pe.platform_config, 'extension') && $.has_network(pe)
      ],
    },
}
