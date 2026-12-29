// function(hub_ctx, model) -> shared hub resources and route overlays.
// hub_ctx supplies naming, normalized hub config, and optional L7 load balancer inputs.
// Each model selects its subnet access, route rules, and inspection NSGs.
local common = import 'hub_common.libsonnet';
local cost_tags = import '../lib/cost_tags.libsonnet';
local lb = import 'hub_lb.libsonnet';

function(hub_ctx, model)
  local n = hub_ctx.naming;
  local network = hub_ctx.hub_config.network;
  local cidr = network.vcn;
  local subnets = network.subnets;
  local tags = if std.objectHas(hub_ctx, 'config') then cost_tags.field(hub_ctx.config, 'network') else {};
  local internet_cidr = '0.0.0.0/0';
  local key(kind, zone) = n.key(kind, ['HUB'] + std.split(std.asciiUpper(zone), '-'));
  local display(kind, zone) = n.display(kind, ['hub'] + std.split(zone, '-'));
  local hub_segments = ['HUB'];
  local attachment_key = n.key('DRGATT', ['HUB', 'VCN']);
  local spoke_distribution_key = n.key('DRGRD', ['SPOKE']);
  local direct = model.direct_drg_routing;
  {
    tag_fields:: tags,

    subnet(name, public=false, route_zone=null)::
      local zone = if route_zone != null then route_zone else name;
      {
        [key('SN', name)]: tags + {
          display_name: display('sn', name),
          dns_label: n.dns_label(['sn', n.region, 'hub', std.strReplace(name, '-', '')]),
          cidr_block: subnets[name],
          dhcp_options_key: 'default_dhcp_options',
          prohibit_internet_ingress: !public,
          prohibit_public_ip_on_vnic: !public,
          route_table_key: key('RT', zone),
          security_list_keys: [key('SL', zone)],
        },
      },

    vcn(allow_lb_icmp_egress=true):: tags + {
      display_name: n.display('vcn', ['hub']),
      cidr_blocks: [cidr],
      dns_label: n.dns_label(['vcn', n.region, 'lz', 'hub']),
      block_nat_traffic: false,
      is_attach_drg: false,
      is_create_igw: false,
      is_ipv6enabled: false,
      is_oracle_gua_allocation_enabled: false,
      subnets: $.subnet('lb', public=true) + $.subnet('mgmt')
               + $.subnet('mon', route_zone='mgmt') + $.subnet('dns', route_zone='mgmt'),
      default_security_list: { egress_rules: [], ingress_rules: [] } + tags,
      security_lists: common._icmp_sl(
        n,
        ['HUB', 'LB'],
        cidr,
        egress_cidr=if allow_lb_icmp_egress then cidr else null,
        tag_fields=tags
      ) + common._mgmt_security_list(n, cidr, common.bastion_ip_from_mgmt(subnets.mgmt), tag_fields=tags),
    },

    inspection_security_lists(zones):: std.foldl(
      function(acc, zone) acc + common._icmp_sl(
        n,
        ['HUB'] + std.split(std.asciiUpper(zone), '-'),
        cidr,
        echo_cidr=internet_cidr,
        echo_source_label=internet_cidr,
        egress_cidr=internet_cidr,
        tag_fields=tags
      ),
      zones,
      {}
    ),

    lb_nsg(ingress_cidr=internet_cidr, stateless=true)::
      lb._lb_nsg(n, ingress_cidr=ingress_cidr, stateless=stateless, tag_fields=tags),

    public_web_ingress:: {
      http_80: common._tcp_ingress_rule('Allow inbound traffic from 0.0.0.0/0 over HTTP', internet_cidr, port=80, stateless=true),
      https_443: common._tcp_ingress_rule('Allow inbound traffic from 0.0.0.0/0 over HTTPS', internet_cidr, port=443, stateless=true),
    },

    public_web_return:: {
      http_return_80: common._tcp_return_ingress_rule(
        'Return flow: allow inbound HTTP responses from 0.0.0.0/0 to ephemeral destination ports', internet_cidr, 80
      ),
      https_return_443: common._tcp_return_ingress_rule(
        'Return flow: allow inbound HTTPS responses from 0.0.0.0/0 to ephemeral destination ports', internet_cidr, 443
      ),
    },

    inspection_nsg(zone, ingress=null, egress_description=null):: {
      [key('NSG', zone)]: tags + {
        display_name: display('nsg', zone),
        ingress_rules: {
          from_hub: common._tcp_ingress_rule('Allow inbound traffic from Hub VCN over TCP', cidr, stateless=true),
        } + (if ingress == null then {} else ingress),
        egress_rules: common._nsg_egress_tcp_stateless + (
          if egress_description == null then {} else { anywhere+: { description: egress_description } }
        ),
      },
    },

    vcn_gateways(igw_route_table=null):: {
      internet_gateways: common._internet_gateway(
        n,
        hub_segments,
        route_table_key=if igw_route_table == null then null else key('RT', igw_route_table),
        tag_fields=tags
      ),
      service_gateways: common._service_gateway(n, hub_segments, tag_fields=tags),
    },

    nat_gateway(route_table=null):: {
      nat_gateways: common._nat_gateway(
        n,
        hub_segments,
        route_table_key=if route_table == null then null else key('RT', route_table),
        tag_fields=tags
      ),
    },

    route_tables(rules_by_zone):: {
      [key('RT', zone)]: tags + {
        display_name: display('rt', zone),
        route_rules: rules_by_zone[zone],
      }
      for zone in std.objectFields(rules_by_zone)
    },

    internet_via_firewall(description, target):: {
      [n.route_rule([n.region, 'internet'])]: common._route_via_id(description, internet_cidr, target),
    },

    route_overlay(tables):: {
      network_configuration+: {
        network_configuration_categories+: {
          '0-shared'+: {
            vcns+: {
              [n.key('VCN', hub_segments)]+: {
                route_tables+: {
                  [key('RT', zone)]+: tables[zone]
                  for zone in std.objectFields(tables)
                },
              },
            },
          },
        },
      },
    },

    local drg = {
      [n.key('DRG', hub_segments)]: tags + {
        display_name: n.display('drg', ['hub']),
        drg_attachments: {
          [attachment_key]: tags + {
            display_name: n.display('drgatt', ['hub']),
            drg_route_table_key: n.key('DRGRT', hub_segments),
            network_details: {
              type: 'VCN',
              attached_resource_key: n.key('VCN', hub_segments),
              [if !direct then 'route_table_key']: key('RT', 'ingress'),
            },
          },
        },
        drg_route_distributions: {
          [n.key('DRGRD', hub_segments)]: tags + {
            display_name: n.display('drgrd', ['hub']),
            distribution_type: 'IMPORT',
            statements: {},
          },
          [if direct then spoke_distribution_key]: tags + {
            display_name: n.display('drgrd', ['spoke']),
            distribution_type: 'IMPORT',
            statements: {
              [n.key_global('ROUTE-TO-VCN', hub_segments)]: {
                priority: 10,
                action: 'ACCEPT',
                match_criteria: {
                  match_type: 'DRG_ATTACHMENT_ID',
                  drg_attachment_key: attachment_key,
                },
              },
            },
          },
        },
        drg_route_tables: {
          [n.key('DRGRT', hub_segments)]: tags + {
            display_name: n.display('drgrt', ['hub']),
            import_drg_route_distribution_key: n.key('DRGRD', hub_segments),
            is_ecmp_enabled: false,
            route_rules: {},
          },
          [n.key('DRGRT', ['SPOKES'])]: tags + {
            display_name: n.display('drgrt', ['spokes']),
            [if direct then 'import_drg_route_distribution_key']: spoke_distribution_key,
            is_ecmp_enabled: false,
            route_rules: if direct then {} else {
              ['DRGRT-%s-LZ-SPOKES-STATIC-ROUTE' % std.asciiUpper(n.region)]: {
                destination: internet_cidr,
                destination_type: 'CIDR_BLOCK',
                next_hop_drg_attachment_key: attachment_key,
              },
            },
          },
        },
      },
    },

    output(spec)::
      local add_load_balancer = std.get(hub_ctx, 'create_l7_load_balancer', default=true, inc_hidden=false);
      local gateways = { dynamic_routing_gateways: drg }
        + (if add_load_balancer then {
             l7_load_balancers: lb._l7_load_balancer(
               n,
               std.get(hub_ctx, 'lb_backends', inc_hidden=false),
               env_name=std.get(hub_ctx, 'lb_env_name', default='prod', inc_hidden=false),
               tag_fields=tags
             ),
           } else {})
        + std.get(spec, 'non_vcn_specific_gateways', default={}, inc_hidden=false);
      common._hub_output(n, spec + {
        has_spoke_natgw: model.spoke_nat_gateway,
        non_vcn_specific_gateways: gateways,
      }),
  }
