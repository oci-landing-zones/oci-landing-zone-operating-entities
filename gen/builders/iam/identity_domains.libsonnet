// gen/builders/iam/identity_domains.libsonnet
// Identity domain groups and domain definitions for the IAM output.

{
  groups(ctx)::
    local n = ctx.n;
    local desc = ctx.desc;

    // Per-environment per-project admin groups
    local env_project_groups = ctx.merge_projects(function(project)
      local env_name = project.environment.env_name;
      {
        [n.key_global('GRP', project.admin_segments)]: {
          name: project.admin_group_name,
          description: desc.group.project(ctx.env_desc(env_name), project.name, 'administration'),
        } + ctx.tags(env_name, project.name),
      }
    );

    {
      default_identity_domain_id: 'COMMON-DOMAIN',
      ignore_external_membership_updates: true,
      groups: {
        [n.key_tenancy('GRP', ['AUDITORS', 'ADMIN'])]: {
          name: n.display_tenancy('GRP', ['AUDITORS', 'ADMIN']),
          description: desc.group.tenancy('audit and read-only'),
        } + ctx.tags(),
        [n.key_tenancy('GRP', ['COST', 'ADMIN'])]: {
          name: n.display_tenancy('GRP', ['COST', 'ADMIN']),
          description: desc.group.tenancy('cost management'),
        } + ctx.tags(),
        [n.key_tenancy('GRP', ['IAM', 'ADMIN'])]: {
          name: n.display_tenancy('GRP', ['IAM', 'ADMIN']),
          description: desc.group.tenancy('IAM administration'),
        } + ctx.tags(),
        [n.key_global('GRP', ['NETWORK', 'ADMIN'])]: {
          name: n.display_global('GRP', ['NETWORK', 'ADMIN']),
          description: desc.group.landing_zone('shared', 'network administration'),
        } + ctx.tags(),
      } + env_project_groups + {
        [n.key_global('GRP', ['SECURITY', 'ADMIN'])]: {
          name: n.display_global('GRP', ['SECURITY', 'ADMIN']),
          description: desc.group.landing_zone('shared', 'security administration'),
        } + ctx.tags(),
        [n.key_tenancy('GRP', ['SECURITY', 'ADMIN'])]: {
          name: n.display_tenancy('GRP', ['SECURITY', 'ADMIN']),
          description: desc.group.tenancy('security service administration'),
        } + ctx.tags(),
      },
    },

  domains(ctx)::
    // --- Identity domains ---
    {
      default_compartment_id: null,
      default_defined_tags: null,
      default_freeform_tags: null,
      identity_domains: {
        'COMMON-DOMAIN': {
          display_name: ctx.domain_display,
          description: 'One-OE LZ common Identity Domain',
          compartment_id: null,
          admin_email: null,
          admin_first_name: null,
          admin_last_name: null,
          admin_user_name: null,
          allow_signing_cert_public_access: false,
          home_region: null,
          is_hidden_on_login: false,
          is_notification_bypassed: false,
          is_primary_email_required: false,
          license_type: 'free',
          replica_region: null,
        } + ctx.tags(),
      },
    },
}
