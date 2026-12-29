// Network facts shared by config validation, topology, and rendering.
local project_subnet_names = ['web', 'app', 'db', 'infra'];
local subnet_entries(env_name, subnets, project=null, project_index=null) =
  std.mapWithIndex(
    function(i, name) {
      name: name,
      cidr: subnets[name],
      standard_shared:: project == null && std.member(project_subnet_names, name),
      index: i + 1,
      project: project,
      project_index: project_index,
      path:
        if project == null then 'project_network.network.subnets.%s' % name
        else 'projects.%s.subnets.%s' % [project, name],
      label:
        if project == null then 'Environment %s shared subnet %s' % [env_name, name]
        else 'Environment %s project %s subnet %s' % [env_name, project, name],
    },
    std.objectFields(subnets)
  );

{
  project_subnet_names:: project_subnet_names,

  platforms(configs, env_name=null):: [
    local config = configs[name];
    {
      name: name,
      config: config,
      vcn:
        if std.objectHas(config, 'network') && config.network != null then {
          label: if env_name == null then 'Shared platform %s' % name else 'Platform %s/%s' % [env_name, name],
          cidr: config.network.vcn,
        } else null,
    }
    for name in std.objectFields(configs)
  ],

  environment(name, config)::
    local shared_subnets =
      if std.objectHas(config, 'project_network') then
        subnet_entries(name, config.project_network.network.subnets)
      else [];
    local projects = if std.objectHas(config, 'projects') then config.projects else {};
    local project_entries = std.mapWithIndex(
      function(i, project_name)
        local project = projects[project_name];
        {
          name: project_name,
          subnets:
            if std.objectHas(project, 'subnets') then
              subnet_entries(name, project.subnets, project=project_name, project_index=i + 1)
            else [],
        },
      std.objectFields(projects)
    );
    {
      config: config,
      vcn:
        if std.objectHas(config, 'project_network') then {
          label: 'Environment %s shared project network' % name,
          cidr: config.project_network.network.vcn,
        } else null,
      platforms: $.platforms(
        if std.objectHas(config, 'platforms') then config.platforms else {},
        env_name=name
      ),
      projects: project_entries,
      shared_subnets: shared_subnets,
      subnets: shared_subnets + std.flattenArrays([project.subnets for project in project_entries]),
    },
}
