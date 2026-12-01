local cost_tags = import '../../lib/cost_tags.libsonnet';
local desc = import '../../descriptions.libsonnet';
local bastion_policies = import '../../builders/iam/bastion_policies.libsonnet';

function(ctx) {
  local n = ctx.n,
  local tags = cost_tags.field(ctx.params.config, 'iam', environment=ctx.scope.scope_name),
  local group_name = n.display_global('grp', ctx.display_segments + ['admins']),
  local policy_name = n.display_global('pcy', ctx.display_segments + ['admins']),

  // Orchestrator can create classic groups before the defined tag namespace.
  groups_configuration+: {
    groups+: {
      [n.key_global('GRP', [ctx.env, 'PLATFORM', ctx.plat, 'ADMINS'])]: {
        name: group_name,
        description: desc.group.platform(ctx.scope.scope_long_title, 'OCVS', 'SDDC administration'),
      },
    },
  },

  policies_configuration+: {
    supplied_policies+: bastion_policies(
      if std.objectHas(ctx.params, 'bastion') then ctx.params.bastion else null,
      n,
      [group_name],
      ctx.scope.key_segments + ['PLATFORM', ctx.plat],
      environment=ctx.scope.scope_name,
      config=ctx.params.config
    ) + {
      [n.key_global('PCY', [ctx.env, 'PLATFORM', ctx.plat, 'ADMINS'])]: tags + {
        name: policy_name,
        description: desc.policy.grants(
          group_name,
          'OCVS platform administration access',
          'the %s OCVS platform and network compartments' % ctx.scope.scope_long_title
        ),
        compartment_id: 'TENANCY-ROOT',
        statements: [
          "allow group 'id_lz_common'/'%s' to manage sddcs in compartment %s" % [group_name, ctx.scope.compartment_path],
          "allow group 'id_lz_common'/'%s' to manage instances in compartment %s" % [group_name, ctx.scope.compartment_path],
          "allow group 'id_lz_common'/'%s' to read virtual-network-family in compartment %s" % [group_name, ctx.scope.network_compartment_path],
          "allow group 'id_lz_common'/'%s' to use subnets in compartment %s" % [group_name, ctx.scope.network_compartment_path],
          "allow group 'id_lz_common'/'%s' to use vnics in compartment %s" % [group_name, ctx.scope.network_compartment_path],
          "allow group 'id_lz_common'/'%s' to use vlans in compartment %s" % [group_name, ctx.scope.network_compartment_path],
          "allow group 'id_lz_common'/'%s' to use private-ips in compartment %s" % [group_name, ctx.scope.network_compartment_path],
          "allow group 'id_lz_common'/'%s' to use network-security-groups in compartment %s" % [group_name, ctx.scope.network_compartment_path],
        ],
      },
    },
  },
}
