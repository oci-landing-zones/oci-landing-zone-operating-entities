// gen/builders/iam/compartments.libsonnet
// Compartment tree construction for the IAM output.

local cost_tags = import '../../lib/cost_tags.libsonnet';

function(ctx)
  local config = ctx.config;
  local n = ctx.n;
  local topo = ctx.topo;
  local env_entries = ctx.env_entries;
  local tbac_tag = ctx.tbac_tag;
  local tag_network = ctx.tag_network;
  local tag_security = ctx.tag_security;
  local tags(platform, environment='shared', project='notapplicable', explicit={}) =
    cost_tags.field(config, platform, environment, project, explicit=explicit);
  local platform_kind(platform) =
    if !std.objectHas(platform, 'extension') then 'iam'
    else if platform.extension.type == 'oke_simple' then 'oke'
    else platform.extension.type;

  // --- Compartments ---

  local platform_children(entry) =
    local env = entry.env;
    if std.objectHas(env, 'platforms') then {
      [scope.compartment_key]: {
        name: scope.compartment_name,
        description: scope.compartment_description,
      } + tags(platform_kind(env.platforms[platform_name]), entry.env_name)
      for platform_name in std.objectFields(env.platforms)
      for scope in [topo.env_platform(entry, platform_name)]
    } else {};

  local shared_platform_children =
    if std.objectHas(config, 'shared_platforms') then {
      [scope.compartment_key]: {
        name: scope.compartment_name,
        description: scope.compartment_description,
      } + tags(platform_kind(config.shared_platforms[platform_name]))
      for platform_name in std.objectFields(config.shared_platforms)
      for scope in [topo.shared_platform(platform_name)]
    } else {};

  // Per-environment children compartments
  local env_compartment_children(entry) =
    local env_name = entry.env_name;
    local platform_kids = platform_children(entry);

    // Per-project compartments inside PROJECTS
    local project_names = topo.project_names(entry);

    local proj_children = {
      [topo.env_project_compartment_key(entry, proj_name)]: {
        name: topo.env_project_compartment_name(entry, proj_name),
        description: '%s environment, %s compartment' % [ctx.env_desc(env_name), ctx.proj_display(proj_name)],
      } + tags('iam', env_name, proj_name)
      for proj_name in project_names
    };

    {
      [topo.env_child_compartment_key(entry, 'NETWORK')]: {
        name: topo.env_child_compartment_name(entry, 'network'),
        // 'prod' is abbreviated to "Prod" for the NETWORK compartment (matches hand-written JSON).
        description: '%s Workload Environment, Common Network Compartment' % topo.env_display_network(env_name),
      } + tags('network', env_name, explicit={ [tbac_tag]: tag_network }),

      [topo.env_child_compartment_key(entry, 'PLATFORM')]: {
        name: topo.env_child_compartment_name(entry, 'platform'),
        description: '%s Workload Environment, Common Platform Compartment' % ctx.env_desc(env_name),
      } + tags('iam', env_name) + (
        if std.length(std.objectFields(platform_kids)) > 0 then {
          children: platform_kids,
        } else {}
      ),

      [topo.env_child_compartment_key(entry, 'PROJECTS')]: {
        name: topo.env_child_compartment_name(entry, 'projects'),
        description: '%s Workload Environment, Common Projects Compartment' % ctx.env_desc(env_name),
        children: proj_children,
      } + tags('iam', env_name),

      [topo.env_child_compartment_key(entry, 'SECURITY')]: {
        name: topo.env_child_compartment_name(entry, 'security'),
        description: '%s Workload Environment, Common Security Compartment' % ctx.env_desc(env_name),
      } + tags('security', env_name, explicit={ [tbac_tag]: tag_security }),
    };

  // All env children (merged into LANDINGZONE children)
  local env_compartments = std.foldl(
    function(acc, entry)
      acc + {
        [topo.env_compartment_key(entry)]: {
          name: topo.env_compartment_name(entry),
          description: '%s Environment Compartment' % ctx.env_desc(entry.env_name),
          children: env_compartment_children(entry),
        } + tags('iam', entry.env_name),
      },
    env_entries,
    {}
  );

  {
    enable_delete: 'true',
    compartments: {
      'CMP-LANDINGZONE-KEY': {
        name: 'cmp-landingzone',
        description: 'Enclosing Landing Zone Compartment',
        children: {
          [n.key_global('CMP', ['NETWORK'])]: {
            name: 'cmp-lz-network',
            description: 'Shared Network Compartment',
          } + tags('network', explicit={ [tbac_tag]: tag_network }),
          [n.key_global('CMP', ['PLATFORM'])]: {
            name: 'cmp-lz-platform',
            description: 'Shared Platform Compartment',
          } + tags('iam') + (
            if std.length(std.objectFields(shared_platform_children)) > 0 then {
              children: shared_platform_children,
            } else {}
          ),
        } + env_compartments + {
          [n.key_global('CMP', ['SECURITY'])]: {
            name: 'cmp-lz-security',
            description: 'Shared Security Compartment',
          } + tags('security', explicit={ [tbac_tag]: tag_security }),
        },
      } + tags('iam'),
    },
  }
