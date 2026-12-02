local cost_tags = import '../../../lib/cost_tags.libsonnet';
// OKE identity output builder.

local desc = import '../../../descriptions.libsonnet';
local identity_domain = import '../../../lib/identity_domain.libsonnet';
local bastion_policies = import '../../../builders/iam/bastion_policies.libsonnet';

function(ctx)
local domain = identity_domain.common_name(ctx.params.config);
{
  local n = ctx.n,
  local domain_group(name) = identity_domain.group(domain, name),
  local tags = cost_tags.field(ctx.params.config, 'iam', environment=ctx.scope.scope_name),
  // Do not derive names through `self`: this object is merged across OKE
  // platforms, and self can resolve to a later platform's context.
  local group_names = {
    admins: n.display_global('grp', ctx.display_segments + ['admins']),
    rbac_admin: n.display_global('grp', ctx.display_segments + ['rbac-admin']),
    rbac_viewer: n.display_global('grp', ctx.display_segments + ['rbac-viewer']),
  },
  local cmp_path = ctx.scope.compartment_path,
  local net_path = ctx.scope.network_compartment_path,
  // Policies attached to their target compartment must use its short name, not a root-relative path.
  local cmp_name = ctx.scope.compartment_name,
  // Policies target the owning OKE compartment. Principal/target compartment
  // equality ensures that only the cluster or node pool in that compartment
  // can use them, without relying on the platform tag or literal OCIDs.
  local cluster_compartment_source_conditions = [
    "request.principal.type = 'cluster'",
    'request.principal.compartment.id = target.compartment.id',
  ],
  local nodepool_compartment_source_conditions = [
    "request.principal.type = 'nodepool'",
    'request.principal.compartment.id = target.compartment.id',
  ],
  local groups = {
    [n.key_global('GRP', [ctx.env, 'PLATFORM', ctx.plat, 'ADMINS'])]: {
      name: group_names.admins,
      description: desc.group.platform(ctx.env_long_title, 'OKE', 'cluster management administration'),
    },
    [n.key_global('GRP', [ctx.env, 'PLATFORM', ctx.plat, 'RBAC-ADMIN'])]: {
      name: group_names.rbac_admin,
      description: desc.group.platform(ctx.env_long_title, 'OKE', 'Kubernetes RBAC administration'),
    },
    [n.key_global('GRP', [ctx.env, 'PLATFORM', ctx.plat, 'RBAC-VIEWER'])]: {
      name: group_names.rbac_viewer,
      description: desc.group.platform(ctx.env_long_title, 'OKE', 'Kubernetes RBAC viewer'),
    },
  },
  groups_configuration+: { groups+: groups },
  [if domain != identity_domain.default_name then 'identity_domain_groups_configuration']+: {
    default_identity_domain_id: 'COMMON-DOMAIN',
    groups+: groups,
  },

  policies_configuration+: {
    supplied_policies+: bastion_policies(
      if std.objectHas(ctx.params, 'bastion') then ctx.params.bastion else null,
      n,
      [group_names.admins],
      ctx.key_segments,
      environment=ctx.scope.scope_name,
      config=ctx.params.config
    ) + {
      [n.key_global('PCY', [ctx.env, 'PLATFORM', ctx.plat, 'ADMINS'])]: tags + {
        name: n.display_global('pcy', ctx.display_segments + ['admins']),
        description: desc.policy.grants(
          group_names.admins,
          'OKE platform administration access',
          'the %s environment OKE platform and network compartments' % ctx.env_long_title
        ),
        compartment_id: 'TENANCY-ROOT',

        statements: [
          "allow group %s to read all-resources in compartment %s" % [domain_group(group_names.admins), cmp_path],
          "allow group %s to manage cluster-family in compartment %s" % [domain_group(group_names.admins), cmp_path],
          "allow group %s to manage instance-family in compartment %s" % [domain_group(group_names.admins), cmp_path],
          "allow group %s to use vnics in compartment %s" % [domain_group(group_names.admins), cmp_path],
          "allow group %s to inspect compartments in compartment %s" % [domain_group(group_names.admins), cmp_path],
          "allow group %s to read virtual-network-family in compartment %s" % [domain_group(group_names.admins), net_path],
          "allow group %s to use subnets in compartment %s" % [domain_group(group_names.admins), net_path],
          "allow group %s to use network-security-groups in compartment %s" % [domain_group(group_names.admins), net_path],
          "allow group %s to use vnics in compartment %s" % [domain_group(group_names.admins), net_path],
          "allow group %s to manage private-ips in compartment %s" % [domain_group(group_names.admins), net_path],
          "allow group %s to use compute-capacity-reservations in compartment %s" % [domain_group(group_names.admins), cmp_path],
        ],
      },

      [n.key_global('PCY', [ctx.env, 'PLATFORM', ctx.plat, 'RBAC-ROLE'])]: tags + {
        name: n.display_global('pcy', ctx.display_segments + ['rbac-roles']),
        description: desc.policy.grants(
          'OKE RBAC administrator and viewer groups',
          'Kubernetes cluster access',
          'the %s environment OKE platform compartment' % ctx.env_long_title
        ),
        compartment_id: 'TENANCY-ROOT',

        statements: [
          "allow group %s to use cluster in compartment %s" % [domain_group(group_names.rbac_admin), cmp_path],
          "allow group %s to use cluster in compartment %s" % [domain_group(group_names.rbac_viewer), cmp_path],
        ],
      },

    } + {

      [n.key_global('PCY', [ctx.env, 'PLATFORM', ctx.plat, 'SERVICE', 'COMPUTE'])]: tags + {
        name: n.display_global('pcy', ctx.display_segments + ['service', 'compute']),
        description: desc.policy.grants(
          'OKE service, clusters, and node pools',
          'compute and capacity-reservation permissions for OKE-managed resources',
          'the %s environment OKE platform compartment' % ctx.env_long_title
        ),
        compartment_id: ctx.cmp_key,

        statements: [
          "allow any-user to manage instances in compartment %s where all { %s }" % [
            cmp_name,
            std.join(', ', cluster_compartment_source_conditions),
          ],
          "allow any-user to read instance-images in compartment %s where all { %s }" % [
            cmp_name,
            std.join(', ', cluster_compartment_source_conditions),
          ],
          "allow service oke to use compute-capacity-reservations in compartment %s" % cmp_name,
          "allow any-user to use compute-capacity-reservations in compartment %s where all { %s }" % [
            cmp_name,
            std.join(', ', nodepool_compartment_source_conditions),
          ],
        ],
      },

    } + (if ctx.public_load_balancer || ctx.cis_level == 2 then {
      [n.key_global('PCY', [ctx.env, 'PLATFORM', ctx.plat, 'SERVICE', 'SECURITY'])]: tags + {
        name: n.display_global('pcy', ctx.display_segments + ['service', 'security']),
        description: desc.policy.grants(
          'security administrators and the OKE platform resource principals',
          'the enabled platform-scoped certificate and CIS2 encryption-key permissions',
          'the %s environment OKE platform compartment' % ctx.env_long_title
        ),
        compartment_id: ctx.cmp_key,

        statements: (if ctx.public_load_balancer then [
          "allow group %s to manage leaf-certificate-family in compartment %s" % [
            domain_group(n.display_global('grp', ['security', 'admin'])),
            cmp_name,
          ],
          // OKE's OCI Certificates integration requires the aggregate leaf
          // certificate family grant. The owning platform compartment is the
          // target boundary and must contain only certificates approved for
          // its cluster.
          "allow any-user to manage leaf-certificate-family in compartment %s where all { %s }" % [
            cmp_name,
            "request.principal.type = 'cluster'",
          ],
        ] else []) + (if ctx.cis_level == 2 then [
          // The platform compartment contains one OKE cluster and one
          // cluster-specific key. Compartment placement is the target boundary;
          // no key OCID or target-key tag condition is required.
          "allow group %s to manage keys in compartment %s" % [
            domain_group(n.display_global('grp', ['security', 'admin'])),
            cmp_name,
          ],
          "allow any-user to use keys in compartment %s where all { %s }" % [
            cmp_name,
            std.join(', ', cluster_compartment_source_conditions),
          ],
          "allow any-user to use key-delegate in compartment %s where all { %s }" % [
            cmp_name,
            std.join(', ', nodepool_compartment_source_conditions),
          ],
        ] else []),
      },
    } else {}) + {

      [n.key_global('PCY', [ctx.env, 'PLATFORM', ctx.plat, 'SERVICE', 'STORAGE'])]: tags + {
        name: n.display_global('pcy', ctx.display_segments + ['service', 'storage']),
        description: desc.policy.grants(
          'OKE clusters',
          if ctx.create_fss then
            'persistent volume, backup, and file storage permissions'
          else
            'persistent volume and backup permissions',
          'the %s environment OKE platform compartment' % ctx.env_long_title
        ),
        compartment_id: ctx.cmp_key,

        statements: [
          "allow any-user to manage volume-backups in compartment %s where all { %s }" % [
            cmp_name,
            std.join(', ', cluster_compartment_source_conditions),
          ],
          "allow any-user to use volumes in compartment %s where all { %s }" % [
            cmp_name,
            std.join(', ', cluster_compartment_source_conditions),
          ],
        ] + (if ctx.create_fss then [
          "allow any-user to manage file-family in compartment %s where all { %s }" % [
            cmp_name,
            std.join(', ', cluster_compartment_source_conditions),
          ],
        ] else []),
      },

    },
  },

}
