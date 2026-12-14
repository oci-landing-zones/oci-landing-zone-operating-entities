// Hub D: third-party Active/Passive firewalls with floating private-IP route targets.
// Reuses shared hub/LB primitives; firewall appliances and HA IAM are externally owned.
// hub_ctx.hub_config.floating_ip_targets optionally supplies { trust, untrust }.
local cost_tags = import '../lib/cost_tags.libsonnet';
local common = import 'hub_common.libsonnet';
local lb = import 'hub_lb.libsonnet';

function(hub_ctx)
  local n = hub_ctx.naming;
  local tag_fields =
    if std.objectHas(hub_ctx, 'config') then cost_tags.field(hub_ctx.config, 'network')
    else {};
  local hub_config = hub_ctx.hub_config;
  local create_l7_load_balancer =
    if std.objectHas(hub_ctx, 'create_l7_load_balancer') then hub_ctx.create_l7_load_balancer
    else true;
  local lb_backends = if std.objectHas(hub_ctx, 'lb_backends') then hub_ctx.lb_backends else null;
  local lb_env_name = if std.objectHas(hub_ctx, 'lb_env_name') then hub_ctx.lb_env_name else 'prod';
  local vcn_cidr = hub_config.network.vcn;
  local subnets = hub_config.network.subnets;
  local bastion_ip = common.bastion_ip_from_mgmt(subnets.mgmt);

  local targets = std.get(hub_config, 'floating_ip_targets', null);
  local trust_key = n.key('NSG', ['HUB', 'TRUST']);
  local hub_route_tables = common._route_tables_from_descriptors(n, [
    {
      key_segments: ['HUB', 'IGW'],
      display_segments: ['hub', 'igw'],
      route_rules: {},
    },
    {
      key_segments: ['HUB', 'INGRESS'],
      display_segments: ['hub', 'ingress'],
      route_rules: {},
    },
    {
      key_segments: ['HUB', 'LB'],
      display_segments: ['hub', 'lb'],
      route_rules: {},
    },
    {
      key_segments: ['HUB', 'MGMT'],
      display_segments: ['hub', 'mgmt'],
      route_rules: common._services_route_via_sgw(n),
    },
    {
      key_segments: ['HUB', 'TRUST'],
      display_segments: ['hub', 'trust'],
      route_rules: {},
    },
    {
      key_segments: ['HUB', 'UNTRUST'],
      display_segments: ['hub', 'untrust'],
      route_rules: common._internet_route_via_igw(n),
    },
    {
      key_segments: ['HUB', 'HA'],
      display_segments: ['hub', 'ha'],
      route_rules: {},
    },
  ], tag_fields=tag_fields);

  common._hub_output(n, {
    hub_vcn: common._hub_vcn(n, vcn_cidr, subnets, extra_subnets={
      [n.key('SN', ['HUB', 'UNTRUST'])]: tag_fields + {
        display_name: n.display('sn', ['hub', 'untrust']),
        dns_label: n.dns_label(['sn', n.region, 'hub', 'untrust']),
        cidr_block: subnets.untrust,
        dhcp_options_key: 'default_dhcp_options',
        prohibit_internet_ingress: false,
        prohibit_public_ip_on_vnic: false,
        route_table_key: n.key('RT', ['HUB', 'UNTRUST']),
        security_list_keys: [n.key('SL', ['HUB', 'UNTRUST'])],
      },

      [n.key('SN', ['HUB', 'TRUST'])]: tag_fields + {
        display_name: n.display('sn', ['hub', 'trust']),
        dns_label: n.dns_label(['sn', n.region, 'hub', 'trust']),
        cidr_block: subnets.trust,
        dhcp_options_key: 'default_dhcp_options',
        prohibit_internet_ingress: true,
        prohibit_public_ip_on_vnic: true,
        route_table_key: n.key('RT', ['HUB', 'TRUST']),
        security_list_keys: [n.key('SL', ['HUB', 'TRUST'])],
      },
      [n.key('SN', ['HUB', 'HA'])]: tag_fields + {
        display_name: n.display('sn', ['hub', 'ha']),
        dns_label: n.dns_label(['sn', n.region, 'hub', 'ha']),
        cidr_block: subnets.ha,
        dhcp_options_key: 'default_dhcp_options',
        prohibit_internet_ingress: true,
        prohibit_public_ip_on_vnic: true,
        route_table_key: n.key('RT', ['HUB', 'HA']),
        security_list_keys: [n.key('SL', ['HUB', 'HA'])],
      },
    }, tag_fields=tag_fields) + {

      route_tables: hub_route_tables,

      default_security_list: common._empty_default_security_list + tag_fields,

      security_lists: common._icmp_sl(n, ['HUB', 'LB'], vcn_cidr, egress_cidr=vcn_cidr, tag_fields=tag_fields)
                      + common._icmp_sl(
                        n,
                        ['HUB', 'TRUST'],
                        vcn_cidr,
                        echo_cidr='0.0.0.0/0',
                        echo_source_label='0.0.0.0/0',
                        egress_cidr='0.0.0.0/0',
                        tag_fields=tag_fields
                      )
                      + common._icmp_sl(
                        n,
                        ['HUB', 'UNTRUST'],
                        vcn_cidr,
                        echo_cidr='0.0.0.0/0',
                        echo_source_label='0.0.0.0/0',
                        egress_cidr='0.0.0.0/0',
                        tag_fields=tag_fields
                      )
                      + common._mgmt_security_list(n, vcn_cidr, bastion_ip, tag_fields=tag_fields)
                      + {
                        [n.key('SL', ['HUB', 'HA'])]: tag_fields + {
                          display_name: n.display('sl', ['hub', 'ha']),
                          ingress_rules: [{
                            description: 'Allow HA traffic within the dedicated HA subnet',
                            src: subnets.ha,
                            src_type: 'CIDR_BLOCK',
                            protocol: 'ALL',
                            stateless: false,
                          }],
                          egress_rules: [{
                            description: 'Allow HA traffic within the dedicated HA subnet',
                            dst: subnets.ha,
                            dst_type: 'CIDR_BLOCK',
                            protocol: 'ALL',
                            stateless: false,
                          }],
                        },
                      },

      network_security_groups: lb._lb_nsg(n, stateless=true, tag_fields=tag_fields) + {
        [trust_key]: tag_fields + {
          display_name: n.display('nsg', ['hub', 'trust']),
          egress_rules: common._nsg_egress_tcp_stateless + {
            anywhere+: {
              description: 'Allow outbound traffic to 0.0.0.0/0 over TCP',
            },
          },
          ingress_rules: {
            from_hub: common._tcp_ingress_rule(
              'Allow inbound traffic from Hub VCN over TCP',
              vcn_cidr,
              stateless=true
            ),
          },
        },

        [n.key('NSG', ['HUB', 'UNTRUST', 'FW'])]: tag_fields + {
          display_name: n.display('nsg', ['hub', 'untrust', 'fw']),
          egress_rules: common._nsg_egress_tcp_stateless,
          ingress_rules: {
            from_hub: common._tcp_ingress_rule(
              'Allow inbound traffic from Hub VCN over TCP',
              vcn_cidr,
              stateless=true
            ),
            http_80: common._tcp_ingress_rule(
              'Allow inbound traffic from 0.0.0.0/0 over HTTP',
              '0.0.0.0/0',
              80,
              stateless=true
            ),
            https_443: common._tcp_ingress_rule(
              'Allow inbound traffic from 0.0.0.0/0 over HTTPS',
              '0.0.0.0/0',
              443,
              stateless=true
            ),
            http_return_80: common._tcp_return_ingress_rule(
              'Return flow: allow inbound HTTP responses from 0.0.0.0/0 to ephemeral destination ports',
              '0.0.0.0/0',
              80
            ),
            https_return_443: common._tcp_return_ingress_rule(
              'Return flow: allow inbound HTTPS responses from 0.0.0.0/0 to ephemeral destination ports',
              '0.0.0.0/0',
              443
            ),
          },
        },

      },

      vcn_specific_gateways: {
        internet_gateways: common._internet_gateway(n, ['HUB'], route_table_key=n.key('RT', ['HUB', 'IGW']), tag_fields=tag_fields),
        service_gateways: common._service_gateway(n, ['HUB'], tag_fields=tag_fields),
      },
    },

    non_vcn_specific_gateways: {
      dynamic_routing_gateways: common._firewall_hub_drg(n, tag_fields=tag_fields),
    } + (if create_l7_load_balancer then {
           l7_load_balancers: lb._l7_load_balancer(n, lb_backends, env_name=lb_env_name, tag_fields=tag_fields),
         } else {}),

    post: if targets == null then {} else {
      network_configuration+: {
        network_configuration_categories+: {
          '0-shared'+: {
            vcns+: {
              [n.key('VCN', ['HUB'])]+: {
                route_tables+: {
                  [n.key('RT', ['HUB', zone])]+: {
                    route_rules+: {
                      [n.route_rule([n.region, 'internet'])]: common._route_via_id(
                        'Route to the Internet through the trust floating IP and active firewall',
                        '0.0.0.0/0',
                        targets.trust
                      ),
                    },
                  }
                  for zone in ['INGRESS', 'LB', 'MGMT']
                } + {
                  [n.key('RT', ['HUB', 'IGW'])]+: {
                    route_rules+: {
                      [n.route_rule([n.region, 'igw', 'ingress'])]: common._route_via_id(
                        'Route to the public load balancer subnet through the untrust floating IP and active firewall',
                        subnets.lb,
                        targets.untrust
                      ),
                    },
                  },
                },
              },
            },
          },
        },
      },
    },

    spoke_route_tables: [
      n.key('RT', ['HUB', 'LB']),
      n.key('RT', ['HUB', 'MGMT']),
      n.key('RT', ['HUB', 'TRUST']),
    ],

    post_route_tables: [
      n.key('RT', ['HUB', 'INGRESS']),
    ],

    fw_nsg_key: trust_key,
    spoke_ingress_nsg_keys: [trust_key],
    lb_return_nsg_key: n.key('NSG', ['HUB', 'LB']),
    has_spoke_natgw: (import 'definitions.libsonnet').hub_d.spoke_nat_gateway,
    post_route_entity_id: if targets == null then null else targets.trust,
    post_route_entity_desc: 'the trust floating IP and active firewall',
  })
