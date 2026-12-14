// hub_a.libsonnet — Hub A builder (dual-firewall: DMZ NFW + Internal NFW).
// Subnets: fw-dmz, lb, fw-int, mgmt, mon, dns.
// DRG ingress route table, two OCI Network Firewalls, L7 LB.
//
// function(hub_ctx) -> { pre, post, spoke_route_tables, post_route_tables, fw_nsg_key, spoke_ingress_nsg_keys, lb_return_nsg_key, has_spoke_natgw, post_route_entity_id, post_route_entity_desc }
//
// hub_ctx.naming: naming object from naming('fra')
// hub_ctx.hub_config: { kind: 'hub_a', network: { vcn: '...', subnets: { 'fw-dmz', lb, 'fw-int', mgmt, mon, dns } } }
// hub_ctx.vcn_list: [{name: 'prod', cidr: '10.0.64.0/21'}, ...] — spoke/platform VCN CIDRs for NFW policies
// hub_ctx.lb_backends: { backend1_ip: '10.0.64.10', backend2_ip: '10.0.64.20' } — example LB backend IPs
// hub_ctx.lb_env_name: first ordered workload spoke name used for example LB naming
local cost_tags = import '../lib/cost_tags.libsonnet';
local common = import 'hub_common.libsonnet';
local lb = import 'hub_lb.libsonnet';
local nfw = import 'hub_nfw.libsonnet';

function(hub_ctx)
  local n = hub_ctx.naming;
  local tag_fields =
    if std.objectHas(hub_ctx, 'config') then cost_tags.field(hub_ctx.config, 'network')
    else {};
  local hub_config = hub_ctx.hub_config;
  local vcn_list = if std.objectHas(hub_ctx, 'vcn_list') then hub_ctx.vcn_list else [];
  local create_l7_load_balancer =
    if std.objectHas(hub_ctx, 'create_l7_load_balancer') then hub_ctx.create_l7_load_balancer
    else true;
  local lb_backends = if std.objectHas(hub_ctx, 'lb_backends') then hub_ctx.lb_backends else null;
  local lb_env_name = if std.objectHas(hub_ctx, 'lb_env_name') then hub_ctx.lb_env_name else 'prod';
  local vcn_cidr = hub_config.network.vcn;
  local subnets = hub_config.network.subnets;
  local bastion_ip = common.bastion_ip_from_mgmt(subnets.mgmt);
  local nfw_dmz_ip = common.nfw_ip_from_subnet(subnets['fw-dmz']);
  local nfw_int_ip = common.nfw_ip_from_subnet(subnets['fw-int']);

  local nfw_dmz_key = n.key('NFW', ['HUB', 'DMZ']);
  local nfw_int_key = n.key('NFW', ['HUB', 'INT']);
  local hub_route_tables = common._route_tables_from_descriptors(n, [
    {
      key_segments: ['HUB', 'FW', 'DMZ'],
      display_segments: ['hub', 'fw', 'dmz'],
      route_rules: common._internet_route_via_igw(n),
    },
    {
      key_segments: ['HUB', 'FW', 'INT'],
      display_segments: ['hub', 'fw', 'int'],
      route_rules: common._internet_route_via_natgw(n),
    },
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
      key_segments: ['HUB', 'NATGW'],
      display_segments: ['hub', 'natgw'],
      route_rules: {},
    },
  ], tag_fields=tag_fields);

  common._hub_output(n, {
    hub_vcn: common._hub_vcn(n, vcn_cidr, subnets, extra_subnets={
                [n.key('SN', ['HUB', 'FW', 'DMZ'])]: tag_fields + {
                  display_name: n.display('sn', ['hub', 'fw', 'dmz']),
                  dns_label: n.dns_label(['sn', n.region, 'hub', 'fwdmz']),
                  cidr_block: subnets['fw-dmz'],
                  dhcp_options_key: 'default_dhcp_options',
                  prohibit_internet_ingress: false,
                  prohibit_public_ip_on_vnic: false,
                  route_table_key: n.key('RT', ['HUB', 'FW', 'DMZ']),
                  security_list_keys: [n.key('SL', ['HUB', 'FW', 'DMZ'])],
                },

                [n.key('SN', ['HUB', 'FW', 'INT'])]: tag_fields + {
                  display_name: n.display('sn', ['hub', 'fw', 'int']),
                  dns_label: n.dns_label(['sn', n.region, 'hub', 'fwint']),
                  cidr_block: subnets['fw-int'],
                  dhcp_options_key: 'default_dhcp_options',
                  prohibit_internet_ingress: true,
                  prohibit_public_ip_on_vnic: true,
                  route_table_key: n.key('RT', ['HUB', 'FW', 'INT']),
                  security_list_keys: [n.key('SL', ['HUB', 'FW', 'INT'])],
                },
              }, tag_fields=tag_fields) + {

                route_tables: hub_route_tables,

                default_security_list: common._empty_default_security_list + tag_fields,

                security_lists: common._icmp_sl(n, ['HUB', 'LB'], vcn_cidr, egress_cidr=vcn_cidr, tag_fields=tag_fields)
                  + common._icmp_sl(
                    n,
                    ['HUB', 'FW', 'DMZ'],
                    vcn_cidr,
                    echo_cidr='0.0.0.0/0',
                    echo_source_label='0.0.0.0/0',
                    egress_cidr='0.0.0.0/0',
                    tag_fields=tag_fields
                  )
                  + common._icmp_sl(
                    n,
                    ['HUB', 'FW', 'INT'],
                    vcn_cidr,
                    echo_cidr='0.0.0.0/0',
                    echo_source_label='0.0.0.0/0',
                    egress_cidr='0.0.0.0/0',
                    tag_fields=tag_fields
                  )
                  + common._mgmt_security_list(n, vcn_cidr, bastion_ip, tag_fields=tag_fields),

                network_security_groups: lb._lb_nsg(
                  n,
                  ingress_cidr=subnets['fw-dmz'],
                  stateless=true,
                  tag_fields=tag_fields
                ) {
                  [n.key('NSG', ['HUB', 'FW', 'DMZ'])]: tag_fields + {
                    display_name: n.display('nsg', ['hub', 'fw', 'dmz']),
                    egress_rules: common._nsg_egress_tcp_stateless,
                    ingress_rules: {
                      https_443: common._tcp_ingress_rule(
                        'Allow inbound traffic from 0.0.0.0/0 over HTTPS',
                        '0.0.0.0/0',
                        443,
                        stateless=true
                      ),
                      http_80: common._tcp_ingress_rule(
                        'Allow inbound traffic from 0.0.0.0/0 over HTTP',
                        '0.0.0.0/0',
                        80,
                        stateless=true
                      ),
                      from_hub: common._tcp_ingress_rule(
                        'Allow inbound traffic from Hub VCN over TCP',
                        vcn_cidr,
                        stateless=true
                      ),
                    },
                  },

                  [n.key('NSG', ['HUB', 'FW', 'INT'])]: tag_fields + {
                    display_name: n.display('nsg', ['hub', 'fw', 'int']),
                    ingress_rules: {
                      from_hub: common._tcp_ingress_rule(
                        'Allow inbound traffic from Hub VCN over TCP',
                        vcn_cidr,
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
                    egress_rules: common._nsg_egress_tcp_stateless,
                  },
                },

                vcn_specific_gateways: {
                  internet_gateways: common._internet_gateway(n, ['HUB'], route_table_key=n.key('RT', ['HUB', 'IGW']), tag_fields=tag_fields),
                  nat_gateways: common._nat_gateway(n, ['HUB'], route_table_key=n.key('RT', ['HUB', 'NATGW']), tag_fields=tag_fields),
                  service_gateways: common._service_gateway(n, ['HUB'], tag_fields=tag_fields),
                },
              },

    non_vcn_specific_gateways: {
              dynamic_routing_gateways: common._firewall_hub_drg(n, tag_fields=tag_fields),
            }
            + (if create_l7_load_balancer then {
              l7_load_balancers: lb._l7_load_balancer(n, lb_backends, env_name=lb_env_name, tag_fields=tag_fields),
            } else {})
            + {
              network_firewalls_configuration: {
                network_firewall_policies: {
                  [n.key('NFW', ['POLICY', 'DMZ', '01'])]: tag_fields + {
                    display_name: n.display('nfw', ['policy', 'dmz', '01']),

                    applications: nfw._nfw_applications(n),
                    application_lists: nfw._nfw_application_lists(n),

                    address_lists: {
                      [n.key('NFW', ['ADDRLIST', 'PUB'])]: {
                        name: nfw._nfw_address_list_name(n, 'public'),
                        type: 'IP',
                        addresses: ['0.0.0.0/0'],
                      },

                      [n.key('NFW', ['ADDRLIST', 'LB'])]: {
                        name: nfw._nfw_address_list_name(n, 'lb'),
                        type: 'IP',
                        addresses: [subnets.lb],
                      },
                    },

                    security_rules: {
                      [n.key('NFW', ['SEC', 'RULE', '01'])]: {
                        name: 'secrule-allow-http-inbound2lb',
                        action: 'ALLOW',
                        destination_address_lists: [n.key('NFW', ['ADDRLIST', 'LB'])],
                        service_lists: [n.key('NFW', ['SERLIST', '01'])],
                      },
                    },

                    service_lists: nfw._nfw_service_lists(n),
                    services: nfw._nfw_services(n),
                  },
                } + nfw._nfw_firewall_policy(n, vcn_list, policy_segments=['INT'], tag_fields=tag_fields),

                network_firewalls: {
                  [n.key('NFW', ['HUB', 'DMZ'])]: tag_fields + {
                    display_name: n.display('nfw', ['hub', 'dmz']),
                    ipv4address: nfw_dmz_ip,
                    network_firewall_policy_key: n.key('NFW', ['POLICY', 'DMZ', '01']),
                    network_security_group_keys: [n.key('NSG', ['HUB', 'FW', 'DMZ'])],
                    subnet_key: n.key('SN', ['HUB', 'FW', 'DMZ']),
                  },

                  [n.key('NFW', ['HUB', 'INT'])]: tag_fields + {
                    display_name: n.display('nfw', ['hub', 'int']),
                    ipv4address: nfw_int_ip,
                    network_firewall_policy_key: n.key('NFW', ['POLICY', 'INT', '01']),
                    network_security_group_keys: [n.key('NSG', ['HUB', 'FW', 'INT'])],
                    subnet_key: n.key('SN', ['HUB', 'FW', 'INT']),
                  },
                },
              },
            },

    post: {
      network_configuration+: {
        network_configuration_categories+: {
          '0-shared'+: {
            vcns+: {
              [n.key('VCN', ['HUB'])]+: {
                route_tables+: {
                  [n.key('RT', ['HUB', 'IGW'])]+: {
                    route_rules: {
                      [n.route_rule(['vcn', n.region, 'hub', 'lb', 'sn'])]: common._route_via_id(
                        'Route to lb subnet in Hub VCN through DMZ OCI Network Firewall',
                        subnets.lb,
                        nfw_dmz_key
                      ),
                    },
                  },

                  [n.key('RT', ['HUB', 'INGRESS'])]+: {
                    route_rules: {
                      [n.route_rule([n.region, 'internet'])]: common._route_via_id(
                        'Route to the Internet through the Internal OCI Network Firewall',
                        '0.0.0.0/0',
                        nfw_int_key
                      ),
                    },
                  },

                  [n.key('RT', ['HUB', 'LB'])]+: {
                    route_rules+: {
                      [n.route_rule([n.region, 'internet'])]: common._route_via_id(
                        'Route to the Internet through the DMZ Firewall',
                        '0.0.0.0/0',
                        nfw_dmz_key
                      ),
                    },
                  },

                  [n.key('RT', ['HUB', 'MGMT'])]+: {
                    route_rules+: {
                      [n.route_rule([n.region, 'internet'])]: common._route_via_id(
                        'Route to the Internet through the Internal OCI Network Firewall',
                        '0.0.0.0/0',
                        nfw_int_key
                      ),
                    },
                  },

                  [n.key('RT', ['HUB', 'NATGW'])]+: {
                    route_rules: common._natgw_firewall_routes(n, subnets, nfw_int_key, 'Internal OCI Network Firewall'),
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
      n.key('RT', ['HUB', 'FW', 'INT']),
      n.key('RT', ['HUB', 'MGMT']),
    ],

    post_route_tables: [
      n.key('RT', ['HUB', 'INGRESS']),
      n.key('RT', ['HUB', 'NATGW']),
    ],

    fw_nsg_key: n.key('NSG', ['HUB', 'FW', 'INT']),
    spoke_ingress_nsg_keys: [n.key('NSG', ['HUB', 'FW', 'INT'])],
    lb_return_nsg_key: n.key('NSG', ['HUB', 'LB']),

    has_spoke_natgw: (import 'definitions.libsonnet').hub_a.spoke_nat_gateway,

    post_route_entity_id: nfw_int_key,
    post_route_entity_desc: 'Internal OCI Network Firewall',
  })
