// OKE network output builder.
local database = import './oke_database.libsonnet';
local streaming = import './oke_streaming.libsonnet';

function(ctx, overlay_output=false, tag_fields={}) {
  local n = ctx.n,
  local resources = import './oke_network_resources.libsonnet',

  network_configuration+: {
    network_configuration_categories+: {
      [ctx.category_key]: {
        category_compartment_id: ctx.scope.network_compartment_key,

        vcns: {
          [ctx.vcn_key]: tag_fields + {
            display_name: n.display('vcn', ctx.display_segments),
            cidr_blocks: [ctx.params.network.vcn],
            dns_label: n.dns_label(['vcn', n.region, 'lz', ctx.dns, ctx.dns + ctx.plat]),
            block_nat_traffic: false,
            default_security_list: tag_fields + {
              egress_rules: [],
              ingress_rules: [],
            },
            is_attach_drg: false,
            is_create_igw: false,
            is_ipv6enabled: false,
            is_oracle_gua_allocation_enabled: false,

            subnets: resources.subnets(ctx, tag_fields=tag_fields),
            route_tables: resources.route_tables(ctx, overlay_output=overlay_output, tag_fields=tag_fields),
            security_lists: resources.security_lists(ctx, tag_fields=tag_fields),
            network_security_groups:
              local core_groups = resources.network_security_groups(ctx, tag_fields=tag_fields);
              local database_groups = database.resources(ctx, core_groups, tag_fields=tag_fields);
              streaming.resources(ctx, database_groups, tag_fields=tag_fields),
            vcn_specific_gateways: resources.vcn_specific_gateways(ctx, overlay_output=overlay_output, tag_fields=tag_fields),
          },
        },
      },
    } + (if ctx.public_load_balancer then {
      // The frontend NSG is created in the Hub VCN and Hub network compartment
      // by network-team-controlled IaC. OKE receives only matching-tag,
      // post-create attachment permission; it cannot manage the NSG lifecycle,
      // rules, tags, or placement.
      '0-shared'+: {
        vcns+: {
          [ctx.hub_vcn_key]+: {
            network_security_groups+: resources.public_lb_frontend_nsg(ctx, tag_fields=tag_fields),
          },
        },
      },
    } else {}),
  },
}
