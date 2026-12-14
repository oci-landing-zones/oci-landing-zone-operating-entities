local cost_tags = import '../../lib/cost_tags.libsonnet';
local workload = import '../../builders/workload_network.libsonnet';
local descriptions = import './descriptions.libsonnet';
local exadb_render = import '../exadb/render.libsonnet';
local products = import '../exadb/products.libsonnet';

{
  metadata(params)::
    local has_platform_network =
      std.objectHas(params, 'platform_config') &&
      std.objectHas(params.platform_config, 'network') &&
      params.platform_config.network != null;
    {
      network_mode: if has_platform_network then 'required' else 'forbidden',
    }
    + (if has_platform_network then {
      default_subnets: {
        db: '/24',
        backup: '/24',
      },
      subnet_order: ['db', 'backup'],
    } else {}),

  render(params)::
    local n = params.naming;
    local scope = params.topology;
    local plat = scope.platform_name;
    local dns_suffix = if std.length(scope.dns_segments) > 1 then 'xc' else plat;
    local subnet_suffix = { db: 'db', backup: 'bck' };
    local subnets = {
      [name]: {
        cidr_block: params.network.subnets[name],
        dns_label: n.dns_label(['sn', n.region] + scope.dns_segments + [dns_suffix, subnet_suffix[name]]),
      }
      for name in std.objectFields(subnet_suffix)
    };
    local vcn = workload.platform_vcn(
      n, scope, params.network.vcn, subnets, std.get(params, 'routing', inc_hidden=false),
      cost_tags.field(std.get(params, 'config', {}), 'network', scope.scope_name),
      dns_suffix=dns_suffix, egress_rules=[workload.all_egress, workload.services_egress]
    ) + { network_security_groups: {} };
    local base_contributions = exadb_render.contributions({
      product: products.exacs,
      descriptions: descriptions,
      params: params,
    });

    {
      contributions: base_contributions + {
        [if params.network != null then 'network']: {
          network_configuration+: {
            network_configuration_categories+: {
              ['%s-platform-%s' % [std.asciiLower(scope.qualified_name), std.asciiLower(plat)]]: {
                category_compartment_id: scope.network_compartment_key,
                vcns: { [n.key('VCN', scope.key_segments + ['PLATFORM', plat])]: vcn },
              },
            },
          },
        },
      },
    },
}
