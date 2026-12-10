// hub_c.libsonnet — Hub C builder (third-party firewall with NLB).
// Subnets: untrust, trust, lb, mgmt, mon, dns.
// DRG ingress route table, NLBs (trust + untrust), L7 LB.
//
// function(hub_ctx) -> { pre, post, spoke_route_tables, post_route_tables, fw_nsg_key, spoke_ingress_nsg_keys, lb_return_nsg_key, has_spoke_natgw, post_route_entity_id, post_route_entity_desc, backends }
//
// hub_ctx.naming: naming object from naming('fra')
// hub_ctx.hub_config: { kind: 'hub_c', network: { vcn: '...', subnets: { untrust, trust, lb, mgmt, mon, dns } } }
// hub_ctx.lb_backends: { backend1_ip: '10.0.64.10', backend2_ip: '10.0.64.20' } — example LB backend IPs
// hub_ctx.lb_env_name: first ordered workload spoke name used for example LB naming
local cost_tags = import '../lib/cost_tags.libsonnet';
local common = import 'hub_common.libsonnet';
local lb = import 'hub_lb.libsonnet';

// NLB builder (trust/untrust) — mirrors gen/addons/oci-hub-models/hub_c/hub_c_nlb.libsonnet
// but uses naming object for key generation.
local nlb_backend(n, zone, suffix, target_id) = {
  [n.key('FW-BACKEND', [zone, suffix])]: {
    name: n.display('fw-backend', [zone, std.asciiLower(suffix)]),
    port: '0',
    is_backup: 'false',
    is_drain: 'false',
    is_offline: 'false',
    target_id: target_id,
    weight: '1',
  },
};

local nlb_backends(n, zone, ip1=null, ip2=null) =
  if ip1 == null && ip2 == null then {}
  else nlb_backend(n, zone, '01', ip1) + nlb_backend(n, zone, '02', ip2);

local nlb(n, zone, backends={}, tag_fields={}) = {
  [n.key('NLB', ['HUB', std.asciiUpper(zone)])]: tag_fields + {
    display_name: n.display('nlb', ['hub', zone]),
    enable_symmetric_hashing: true,
    is_preserve_source_destination: true,
    is_private: true,
    network_security_group_ids: [n.key('NSG', ['HUB', std.asciiUpper(zone), 'NLB'])],
    subnet_id: n.key('SN', ['HUB', std.asciiUpper(zone)]),
    listeners: {
      [n.key('NLBLSNR', ['HUB', std.asciiUpper(zone)])]: {
        name: n.display('listener', ['hub', zone]),
        protocol: 'ANY',
        port: '0',
        backend_set: {
          name: n.display('backend-set', ['hub', zone]),
          backends: backends,
          health_checker: {
            protocol: 'TCP',
            port: '22',
            interval_in_millis: '10000',
            retries: '3',
            timeout_in_millis: '3000',
          },
        },
      },
    },
  },
};

function(hub_ctx)
  local n = hub_ctx.naming;
  local config = std.get(hub_ctx, 'config', {});
  local example_location =
    if std.get(config, 'realm') == 'oc41' then 'oc41.' + config.region
    else 'oc1.eu-frankfurt-1';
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

  local untrust_nlb_key = n.key('NLB', ['HUB', 'UNTRUST']);
  local trust_nlb_key = n.key('NLB', ['HUB', 'TRUST']);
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
                  + common._mgmt_security_list(n, vcn_cidr, bastion_ip, tag_fields=tag_fields),

                network_security_groups: lb._lb_nsg(n, stateless=true, tag_fields=tag_fields) {
                  [n.key('NSG', ['HUB', 'TRUST', 'FW'])]: tag_fields + {
                    display_name: n.display('nsg', ['hub', 'trust', 'fw']),
                    egress_rules: common._nsg_egress_tcp_stateless {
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

                  [n.key('NSG', ['HUB', 'TRUST', 'NLB'])]: tag_fields + {
                    display_name: n.display('nsg', ['hub', 'trust', 'nlb']),
                    ingress_rules: {
                      from_hub: common._tcp_ingress_rule(
                        'Allow inbound traffic from Hub VCN over TCP',
                        vcn_cidr,
                        stateless=true
                      ),
                    },
                    egress_rules: common._nsg_egress_tcp_stateless {
                      anywhere+: {
                        description: 'Allow outbound traffic to 0.0.0.0/0 over TCP',
                      },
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

                  [n.key('NSG', ['HUB', 'UNTRUST', 'NLB'])]: tag_fields + {
                    display_name: n.display('nsg', ['hub', 'untrust', 'nlb']),
                    egress_rules: common._nsg_egress_tcp_stateless,
                    ingress_rules: {
                      from_hub: common._tcp_ingress_rule(
                        'Allow inbound traffic from Hub VCN over TCP',
                        vcn_cidr,
                        stateless=true
                      ),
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

    extra_pre: {
      nlb_configuration: {
        default_compartment_id: 'CMP-LZ-NETWORK-KEY',

        nlbs: nlb(n, 'trust', tag_fields=tag_fields) + nlb(n, 'untrust', tag_fields=tag_fields),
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
                      [n.route_rule([n.region, 'igw', 'ingress'])]: common._route_via_id(
                        "Route to Public LoadBalancer's subnet through Untrust NLB and Firewalls",
                        subnets.lb,
                        untrust_nlb_key
                      ),
                    },
                  },

                  [n.key('RT', ['HUB', 'INGRESS'])]+: {
                    route_rules: {
                      [n.route_rule([n.region, 'internet'])]: common._route_via_id(
                        'Route to the Internet through Trust NLB and Firewalls',
                        '0.0.0.0/0',
                        trust_nlb_key
                      ),
                    },
                  },

                  [n.key('RT', ['HUB', 'LB'])]+: {
                    route_rules+: {
                      [n.route_rule([n.region, 'internet'])]: common._route_via_id(
                        'Route to the Internet through Untrust NLB and Firewalls',
                        '0.0.0.0/0',
                        untrust_nlb_key
                      ),
                    },
                  },

                  [n.key('RT', ['HUB', 'MGMT'])]+: {
                    route_rules+: {
                      [n.route_rule([n.region, 'internet'])]: common._route_via_id(
                        'Route to the Internet through Trust NLB and Firewalls',
                        '0.0.0.0/0',
                        trust_nlb_key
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

    fw_nsg_key: n.key('NSG', ['HUB', 'TRUST', 'NLB']),
    spoke_ingress_nsg_keys: [
      n.key('NSG', ['HUB', 'TRUST', 'FW']),
      n.key('NSG', ['HUB', 'TRUST', 'NLB']),
    ],
    lb_return_nsg_key: n.key('NSG', ['HUB', 'LB']),

    has_spoke_natgw: false,

    post_route_entity_id: trust_nlb_key,
    post_route_entity_desc: 'Trust NLB and Firewalls',

    // NLB backend builder for third-party firewall integration
    backends: {
      nlb_backends:: nlb_backends,
      nlb(n, zone, backends={}):: nlb(n, zone, backends=backends, tag_fields=tag_fields),
      placeholder_targets:: {
        trust: [
          'NETWORK FIREWALL-1 PRIVATE IP OCID IN TRUST SUBNET, e.g. ocid1.privateip.%s.abtheljrr...' % example_location,
          'NETWORK FIREWALL-2 PRIVATE IP OCID IN TRUST SUBNET, e.g. ocid1.privateip.%s.abtheljrt...' % example_location,
        ],
        untrust: [
          'NETWORK FIREWALL-1 PRIVATE IP OCID IN UNTRUST SUBNET, e.g. ocid1.privateip.%s.abtheljsm...' % example_location,
          'NETWORK FIREWALL-2 PRIVATE IP OCID IN UNTRUST SUBNET, e.g. ocid1.privateip.%s.abtheljsh...' % example_location,
        ],
      },

      build(targets):: {
        nlb_configuration+: {
          nlbs:
            nlb(n, 'trust', backends=nlb_backends(n, 'trust', targets.trust[0], targets.trust[1]), tag_fields=tag_fields)
            + nlb(n, 'untrust', backends=nlb_backends(n, 'untrust', targets.untrust[0], targets.untrust[1]), tag_fields=tag_fields),
        },
      },

      build_placeholders():: self.build(self.placeholder_targets),
    },
  })
