// Prepare config.environments and config.shared_platforms using the validated hub routing capability.
// Returns the normalized config fields, scope records, and VCN CIDRs in diagnostic order.
local cidrs = import '../lib/cidrs.libsonnet';
local scope_inventory = import '../lib/scope_inventory.libsonnet';
local subnet_utils = import '../lib/subnets.libsonnet';
local validation = import '../lib/validation.libsonnet';

local normalize_platform(plat, p_name) =
  local extension =
    if std.objectHas(plat, 'extension') then
      local ext = validation.required_object(
        plat,
        'extension',
        'Platform %s.extension' % p_name
      );
      ext {
        type: validation.required(ext, 'type', 'Platform %s.extension.type' % p_name),
        params: validation.required_object(
          ext,
          'params',
          'Platform %s.extension.params' % p_name
        ),
      }
    else null;
  local has_network = std.objectHas(plat, 'network') && plat.network != null;
  assert has_network || extension != null : 'Platform %s.network is required' % p_name;
  local normalized_network =
    if has_network then
      local network = validation.object(plat.network, 'Platform %s.network' % p_name);
      local network_label = 'Platform %s.network' % p_name;
      local platform_vcn = subnet_utils.required_vcn(network, network_label);
      {
        network: network {
          vcn: platform_vcn,
          subnets:
            if std.objectHas(network, 'subnets') then
              if extension != null then network.subnets
              else subnet_utils.validate_named_subnets(
                network.subnets,
                '%s.subnets' % network_label,
                platform_vcn
              )
            else if extension != null then null
            else error 'Platform %s requires explicit subnets (no extension to auto-compute from)' % p_name,
        },
      }
    else {};
  plat
  + (if extension != null then { extension: extension } else {})
  + normalized_network;

local normalize_platforms(platforms) = {
  [name]: normalize_platform(platforms[name], name)
  for name in std.objectFields(platforms)
};

function(config, hub_kind, direct_drg_routing)
  local normalize_project_network(env_name, raw_network) =
    local project_network = validation.object(
      raw_network,
      'Environment %s.project_network' % env_name
    );
    local network = validation.required_object(
      project_network,
      'network',
      'Environment %s.project_network.network' % env_name
    );
    local network_label = 'Environment %s.project_network.network' % env_name;
    local vcn = subnet_utils.required_vcn(network, network_label);
    // Tri-state contract: omitted uses defaults, {} emits none, and a
    // non-empty map is authoritative (no implicit standard subnets).
    local shared_subnets =
      if std.objectHas(network, 'subnets') then
        local raw_subnets = validation.object(network.subnets, '%s.subnets' % network_label);
        if std.length(std.objectFields(raw_subnets)) == 0 then {}
        else subnet_utils.validate_named_subnets(
          raw_subnets,
          '%s.subnets' % network_label,
          vcn
        )
      else subnet_utils.auto_subnets_24(vcn, scope_inventory.project_subnet_names);
    local routing =
      if std.objectHas(project_network, 'subnet_routing') && project_network.subnet_routing != null then project_network.subnet_routing
      else 'vcn';
    assert routing == 'vcn' || routing == 'hub' :
      'Environment %s.project_network.subnet_routing must be one of: vcn, hub' % env_name;
    assert !(routing == 'hub' && direct_drg_routing) :
      'Environment %s.project_network.subnet_routing hub is not supported with %s' % [env_name, hub_kind];
    project_network {
      subnet_routing: routing,
      network+: {
        vcn: vcn,
        subnets: shared_subnets,
      },
    };

  local prepare_environment(env_name, raw_env) =
    local env = validation.object(raw_env, 'Environment %s' % env_name);
    assert !std.objectHas(env, 'shared_project_network') :
      'Environment %s.shared_project_network is not supported; use project_network' % env_name;
    local raw_project_network =
      if std.objectHas(env, 'project_network') then env.project_network
      else null;
    local normalized_project_network =
      if raw_project_network != null then normalize_project_network(env_name, raw_project_network)
      else null;
    local raw_projects =
      if std.objectHas(env, 'projects') then
        validation.object(env.projects, 'Environment %s.projects' % env_name)
      else {};
    local project_names = std.objectFields(raw_projects);
    local projects = {
      [name]: validation.object(raw_projects[name], 'Environment %s.projects.%s' % [env_name, name])
      for name in project_names
    };
    local projects_with_subnets = [
      project_name
      for project_name in project_names
      if std.objectHas(projects[project_name], 'subnets')
    ];
    assert raw_project_network != null || std.length(projects_with_subnets) == 0 :
      'Environment %s.projects.%s.subnets requires project_network' % [
        env_name,
        projects_with_subnets[0],
      ];
    local normalized_env = {
      [key]: env[key]
      for key in std.objectFields(env)
      if key != 'project_network' && key != 'projects'
    } + {
      [if normalized_project_network != null then 'project_network']: normalized_project_network,
      [if std.objectHas(env, 'projects') then 'projects']: {
        [project_name]:
          local project = projects[project_name];
          project + if std.objectHas(project, 'subnets') then {
            subnets: subnet_utils.validate_named_subnets(
              project.subnets,
              'Environment %s.projects.%s.subnets' % [env_name, project_name],
              normalized_project_network.network.vcn
            ),
          } else {}
        for project_name in project_names
      },
      [if std.objectHas(env, 'platforms') then 'platforms']: normalize_platforms(env.platforms),
    };
    local scope = scope_inventory.environment(env_name, normalized_env);
    assert scope.vcn == null || cidrs.assert_non_overlapping(
      scope.subnets,
      'Environment %s project network subnets' % env_name
    );
    scope;

  local raw_envs = validation.object(std.get(config, 'environments', {}, inc_hidden=false), 'config.environments');
  local env_scopes = {
    [name]: prepare_environment(name, raw_envs[name])
    for name in std.objectFields(raw_envs)
  };
  local shared_configs = normalize_platforms(std.get(config, 'shared_platforms', {}, inc_hidden=false));
  local shared_platforms = scope_inventory.platforms(shared_configs);
  {
    environment_scopes: env_scopes,
    shared_platforms: shared_platforms,
    config: {
      environments: { [name]: env_scopes[name].config for name in std.objectFields(env_scopes) },
      [if std.length(shared_platforms) > 0 then 'shared_platforms']: shared_configs,
    },
    // Overlap diagnostics use input field order. Rendering uses topology order.
    vcn_entries: std.flattenArrays([
      local scope = env_scopes[name];
      (if scope.vcn == null then [] else [scope.vcn]) + [p.vcn for p in scope.platforms if p.vcn != null]
      for name in std.objectFields(env_scopes)
    ]) + [p.vcn for p in shared_platforms if p.vcn != null],
  }
