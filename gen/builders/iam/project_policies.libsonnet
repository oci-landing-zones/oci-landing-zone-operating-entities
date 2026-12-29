// Project administrator policies for the project, network, and security compartments.
// function(ctx) -> policies keyed by resource ID
function(ctx)
  local n = ctx.n;
  local topo = ctx.topo;
  local desc = ctx.desc;

  local project_policies(project) =
    local entry = project.environment;
    local env_name = entry.env_name;
    local env_display = ctx.env_desc(env_name);
    local group = ctx.domain_grp(project.admin_group_name);
    local tags = ctx.tags(env_name, project.name);
    local location(name, path) = if entry.mode == 'one_oe' then name else path;
    local project_location = location(
      topo.env_project_compartment_name(entry, project.name),
      topo.env_project_compartment_path(entry, project.name)
    );
    local allow(action, compartment, restrictions=null) =
      'allow group %s to %s in compartment %s' % [group, action, compartment] +
      (if restrictions == null then '' else ' where all{%s}' % std.join(', ', restrictions));
    local permits(actions, compartment) = [allow(action, compartment) for action in actions];
    local policy(suffix, compartment_id, access, scope, statements) =
      local segments = project.admin_segments + suffix;
      {
        [n.key_global('PCY', segments)]: {
          name: n.display_global('PCY', segments),
          description: desc.policy.grants(project.admin_group_name, access, scope),
          compartment_id: compartment_id,
          statements: statements,
        } + tags,
      };
    local shared_usage(suffix, kind, actions) =
      local compartment = location(topo.env_child_compartment_name(entry, kind), topo.env_child_compartment_path(entry, kind));
      policy(
        [suffix],
        topo.env_child_compartment_key(entry, std.asciiUpper(kind)),
        'shared %s resource usage' % kind,
        desc.scope.environment_compartment(env_display, kind),
        permits(actions, compartment)
      );
    policy(
      [],
      topo.env_project_compartment_key(entry, project.name),
      'administration access',
      desc.scope.project_compartment(env_display, project.name),
      permits([
        'read all-resources',
        'read buckets',
        'inspect objects',
        'read audit-events',
        'read work-requests',
        'read instance-agent-plugins',
        'manage network-security-groups',
        'use load-balancers',
        'use vnics',
        'use key-delegate',
        'manage api-gateway-family',
        'manage streams',
        'manage cluster-family',
        'manage alarms',
        'manage metrics',
        'manage logging-family',
        'manage instance-family',
      ], project_location) + [
        allow('manage volume-family', project_location, restrictions=ctx.vol_deny),
        allow('manage object-family', project_location, restrictions=ctx.obj_deny),
        allow('manage file-family', project_location, restrictions=ctx.fs_deny),
      ] + permits([
        'manage repos',
        'manage orm-stacks',
        'manage orm-jobs',
        'manage orm-config-source-providers',
        'manage cloudevents-rules',
        'manage keys',
        'manage secret-family',
        'manage database-family',
        'manage autonomous-database-family',
        'manage data-safe-family',
      ], project_location)
    ) + shared_usage('NET', 'network', [
      'use virtual-network-family',
      'use subnets',
      'use vnics',
      'manage private-ips',
    ]) + shared_usage('SEC', 'security', [
      'read ons-topics',
      'use vaults',
      'manage instance-images',
      'use vss-family',
      'read logging-family',
    ]);

  ctx.merge_projects(project_policies)
