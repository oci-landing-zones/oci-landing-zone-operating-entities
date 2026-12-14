// gen/builders/iam/context.libsonnet
// Shared context and helpers for IAM subdomain builders.
local cost_tags = import '../../lib/cost_tags.libsonnet';
local identity_domain = import '../../lib/identity_domain.libsonnet';

function(config, n, realm_constants, topo)
  local labels = import '../../labels.libsonnet';
  local desc = import '../../descriptions.libsonnet';
  local config_input = config;
  local naming = n;
  local realm = realm_constants;
  local topology = topo;
  local env_entries = topology.ordered_env_entries();
  local projects_by_environment = {
    [entry.qualified_name]: [
      local admin_segments = entry.key_segments + [name, 'ADMIN'];
      {
        environment: entry,
        name: name,
        admin_segments: admin_segments,
        admin_group_name: naming.display_global('GRP', admin_segments),
      }
      for name in topology.project_names(entry)
    ]
    for entry in env_entries
  };

  {
    config:: config_input,
    bastion:: if std.objectHas(config_input, 'bastion') then config_input.bastion else null,
    n:: naming,
    realm_constants:: realm,
    topo:: topology,
    desc:: desc,

    env_entries:: env_entries,
    projects(entry):: projects_by_environment[entry.qualified_name],
    project_entries:: std.flattenArrays([projects_by_environment[entry.qualified_name] for entry in env_entries]),
    // Group merges by environment to limit the depth of Jsonnet object lookups.
    merge_projects(render)::
      std.foldl(
        function(result, entry)
          result + std.foldl(
            function(resources, project) resources + render(project),
            projects_by_environment[entry.qualified_name],
            {}
          ),
        env_entries,
        {}
      ),
    tags(environment='shared', project='notapplicable')::
      cost_tags.field(config_input, 'iam', environment, project),

    // --- Display-name helpers ---
    env_desc(env_name):: topology.env_display_long(env_name),

    // Project display name for compartment/group descriptions: 'proj1' -> 'Project 1'.
    proj_display(proj_name):: labels.project_display(proj_name),

    domain_display:: identity_domain.common_name(config_input),

    // --- Group name constants (kept in sync with naming module to prevent group/policy drift) ---
    grp_auditors:: naming.display_tenancy('GRP', ['AUDITORS', 'ADMIN']),
    grp_cost:: naming.display_tenancy('GRP', ['COST', 'ADMIN']),
    grp_iam:: naming.display_tenancy('GRP', ['IAM', 'ADMIN']),
    grp_network:: naming.display_global('GRP', ['NETWORK', 'ADMIN']),
    grp_security_lz:: naming.display_global('GRP', ['SECURITY', 'ADMIN']),
    grp_security_tenancy:: naming.display_tenancy('GRP', ['SECURITY', 'ADMIN']),

    cmp_lz:: 'cmp-landingzone',

    // --- Tag-Based Access Control (TBAC) constants and helpers ---
    tbac_tag:: 'tagns-lz-role.tag-lz-role',
    tag_network:: 'lz-network-admin',
    tag_security:: 'lz-security-admin',

    // Permission-deny restrictions for destructive operations (shared across policies)
    vol_deny:: ["request.permission != 'VOLUME_BACKUP_DELETE'", "request.permission != 'VOLUME_DELETE'", "request.permission != 'BOOT_VOLUME_BACKUP_DELETE'"],
    obj_deny:: ["request.permission != 'OBJECT_DELETE'", "request.permission != 'BUCKET_DELETE'"],
    fs_deny:: ["request.permission != 'FILE_SYSTEM_DELETE'", "request.permission != 'MOUNT_TARGET_DELETE'", "request.permission != 'EXPORT_SET_DELETE'", "request.permission != 'FILE_SYSTEM_DELETE_SNAPSHOT'", "request.permission != 'FILE_SYSTEM_NFSv3_UNEXPORT'"],

    // --- Policy statement builder helpers ---
    // Format a group reference: 'domain'/'group-name'
    domain_grp(grp_name):: identity_domain.group(self.domain_display, grp_name),

    // Tenancy-level allow statement
    tenancy_allow(grp_name, verb, resource)::
      'allow group ' + self.domain_grp(grp_name) + ' to ' + verb + ' ' + resource + ' in tenancy',

    // Tenancy-level allow with custom where clause
    tenancy_allow_where(grp_name, verb, resource, where_clause)::
      'allow group ' + self.domain_grp(grp_name) + ' to ' + verb + ' ' + resource + ' in tenancy ' + where_clause,

    // TBAC-tagged allow in a compartment (with optional permission restrictions)
    tbac_allow(grp_name, verb, resource, cmp, tag_role, restrictions=[])::
      local prefix = 'allow group ' + self.domain_grp(grp_name) + ' to ' + verb + ' ' + resource + ' in compartment ' + cmp;
      local tag_cond = 'sets-intersect(target.resource.compartment.tag.' + self.tbac_tag + ", ('" + tag_role + "'))";
      if std.length(restrictions) == 0 then
        prefix + ' where ' + tag_cond
      else
        prefix + ' where all{' + tag_cond + ', ' + std.join(', ', restrictions) + '}',
  }
