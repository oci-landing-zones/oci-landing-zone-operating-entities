local cost_tags = import '../../lib/cost_tags.libsonnet';
local desc = import '../../descriptions.libsonnet';
local identity_domain = import '../../lib/identity_domain.libsonnet';
local bastion_policies = import '../../builders/iam/bastion_policies.libsonnet';

function(ctx)
local domain = identity_domain.common_name(ctx.params.config);
{
  local n = ctx.n,
  local tags = cost_tags.field(ctx.params.config, 'iam', environment=ctx.scope.scope_name),
  local group_name = n.display_global('grp', ctx.display_segments + ['admins']),
  local qualified_group = identity_domain.group(domain, group_name),
  local policy_name = n.display_global('pcy', ctx.display_segments + ['admins']),

  local groups = {
    [n.key_global('GRP', [ctx.env, 'PLATFORM', ctx.plat, 'ADMINS'])]: {
      name: group_name,
      description: desc.group.platform(ctx.scope.scope_long_title, 'OCVS', 'SDDC administration'),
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
          "allow group %s to manage sddcs in compartment %s" % [qualified_group, ctx.scope.compartment_path],
          "allow group %s to manage instances in compartment %s" % [qualified_group, ctx.scope.compartment_path],
          "allow group %s to read virtual-network-family in compartment %s" % [qualified_group, ctx.scope.network_compartment_path],
          "allow group %s to use subnets in compartment %s" % [qualified_group, ctx.scope.network_compartment_path],
          "allow group %s to use vnics in compartment %s" % [qualified_group, ctx.scope.network_compartment_path],
          "allow group %s to use vlans in compartment %s" % [qualified_group, ctx.scope.network_compartment_path],
          "allow group %s to use private-ips in compartment %s" % [qualified_group, ctx.scope.network_compartment_path],
          "allow group %s to use network-security-groups in compartment %s" % [qualified_group, ctx.scope.network_compartment_path],
        ],
      },
    },
  },
}
