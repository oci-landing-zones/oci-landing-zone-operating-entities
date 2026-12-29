local cost_tags = import '../../lib/cost_tags.libsonnet';
local workload = import '../../builders/workload_network.libsonnet';
local common = import '../../hub/hub_common.libsonnet';

function(ctx) {
  local n = ctx.n,
  local tag_fields = cost_tags.field(ctx.params.config, 'network', environment=ctx.scope.scope_name),
  local routing = ctx.routing,
  local has_hub = routing != null && std.objectHas(routing, 'hub') && routing.hub != null,
  // OCVS VLANs route to services and the hub without an internet default.
  local route_rules = workload.service_route(n, ctx.sgw_key) + workload.hub_routes(n, routing),
  local function_suffix(fn) = std.asciiLower(fn.suffix),
  local nsg_key(fn) = n.key('NSG', [ctx.env, 'PLATFORM', ctx.plat, fn.suffix]),
  local rt_key(fn) = n.key('RT', [ctx.env, 'PLATFORM', ctx.plat, fn.suffix]),
  network_configuration+: {
      network_configuration_categories+: {
        [ctx.category_key]: {
          category_compartment_id: ctx.network_cmp_key,
          vcns: {
            [ctx.vcn_key]: tag_fields + {
              display_name: n.display('vcn', ctx.display_segments),
              cidr_blocks: [ctx.params.network.vcn],
              dns_label: n.dns_label(['vcn', n.region, 'lz', ctx.dns, ctx.plat]),
              block_nat_traffic: false,
              is_attach_drg: false,
              is_create_igw: false,
              is_ipv6enabled: false,
              is_oracle_gua_allocation_enabled: false,
              default_security_list: tag_fields + { egress_rules: [], ingress_rules: [] },
              subnets: {
                [ctx.provisioning_subnet_key]: tag_fields + {
                  display_name: n.display('sn', ctx.display_segments + ['provisioning']),
                  dns_label: n.dns_label(['sn', ctx.dns, 'plat', ctx.plat, 'prov']),
                  cidr_block: ctx.params.network.subnets.provisioning,
                  dhcp_options_key: 'default_dhcp_options',
                  prohibit_internet_ingress: true,
                  prohibit_public_ip_on_vnic: true,
                  route_table_key: ctx.provisioning_route_table_key,
                  security_list_keys: [ctx.provisioning_security_list_key],
                },
              },
              route_tables: {
                [rt_key(fn)]: tag_fields + {
                  display_name: n.display('rt', ctx.display_segments + [function_suffix(fn)]),
                  route_rules: route_rules,
                }
                for fn in ctx.vlan_functions
              },
              security_lists: {
                [ctx.provisioning_security_list_key]: tag_fields + {
                  display_name: n.display('sl', ctx.display_segments + ['provisioning']),
                  egress_rules: [workload.all_egress, workload.services_egress],
                  ingress_rules: common._icmp_ingress_rules(
                    ctx.params.network.vcn,
                    management_cidr=if has_hub then routing.hub.destination else null
                  ),
                },
              },
              network_security_groups: {
                [nsg_key(fn)]: tag_fields + {
                  display_name: n.display('nsg', ctx.display_segments + [function_suffix(fn)]),
                  egress_rules: {
                    all: {
                      description: 'Allow all egress for OCVS SDDC networking resources',
                      protocol: 'ALL',
                      dst: '0.0.0.0/0',
                      dst_type: 'CIDR_BLOCK',
                      stateless: false,
                    },
                  },
                  ingress_rules: {
                    vcn: {
                      description: 'Allow all ingress from the OCVS VCN CIDR',
                      protocol: 'ALL',
                      src: ctx.params.network.vcn,
                      src_type: 'CIDR_BLOCK',
                      stateless: false,
                    },
                  },
                }
                for fn in ctx.vlan_functions
              },
              vcn_specific_gateways: {
                service_gateways: {
                  [ctx.sgw_key]: tag_fields + {
                    display_name: n.display('sgw', ctx.display_segments),
                    services: 'all-services',
                  },
                },
              },
            },
          },
        },
      },
  },
}
