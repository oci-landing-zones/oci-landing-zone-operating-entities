// Routing shared by project spokes and platform VCNs. Workload builders supply their subnet and security policy.
local routed_vcns = import '../lib/routed_vcns.libsonnet';
local cost_tags = import '../lib/cost_tags.libsonnet';
local common = import '../hub/hub_common.libsonnet';
local hub(routing) = if routing == null then null else std.get(routing, 'hub', inc_hidden=false);
local has_local_nat(routing) = hub(routing) != null &&
                                std.get(routing, 'internet_default_target', 'local_natgw', inc_hidden=false) == 'local_natgw';
local via_hub(n, target) = common._route_via_key(target.description, target.destination, n.key('DRG', ['HUB']));
local peer_routes(n, routing) =
  local peers = std.get(routing, 'peers', {}, inc_hidden=false);
  { [key]: via_hub(n, peers[key]) for key in std.objectFields(peers) };

{
  service_route(n, sgw_key):: {
    [n.route_rule([n.region, 'sgw'])]: common._route_via_key(
      'Route to Oracle Services Network through Service GW', 'all-services', sgw_key,
      destination_type='SERVICE_CIDR_BLOCK'
    ),
  },

  hub_routes(n, routing)::
    if hub(routing) == null then {}
    else { [routing.hub.route_key]: via_hub(n, routing.hub) } + peer_routes(n, routing),

  route_rules(n, segments, routing, drg_description='Route to 0.0.0.0/0 through DRG')::
    $.service_route(n, n.key('SGW', segments)) +
    if hub(routing) == null then {}
    else if has_local_nat(routing) then {
      [routing.hub.route_key]: via_hub(n, routing.hub),
      [n.route_rule([n.region, 'natgw'])]: common._route_via_key(
        'Route to the Internet through NAT GW', '0.0.0.0/0', n.key('NGW', segments)
      ),
    } + peer_routes(n, routing) else {
      [n.route_rule([n.region, 'drg'])]: common._route_via_key(drg_description, '0.0.0.0/0', n.key('DRG', ['HUB'])),
    },

  all_egress:: {
    description: 'Allow all outbound traffic',
    dst: '0.0.0.0/0',
    dst_type: 'CIDR_BLOCK',
    protocol: 'ALL',
    stateless: false,
  },
  services_egress:: {
    description: 'Allow outbound traffic to Oracle Services Network over ALL protocols',
    dst: 'all-services',
    dst_type: 'SERVICE_CIDR_BLOCK',
    protocol: 'ALL',
    stateless: false,
  },

  // Generic private platform VCN. A subnet supplies its cidr_block and any workload-specific fields.
  platform_vcn(n, scope, vcn_cidr, subnets, routing, tags, dns_suffix=scope.platform_name, egress_rules=[$.all_egress])::
    local segments = scope.key_segments + ['PLATFORM', scope.platform_name];
    local names = scope.name_segments + [scope.platform_name];
    local rt = n.key('RT', segments + ['GENERIC']);
    local sl = n.key('SL', segments + ['GENERIC']);
    tags + {
      display_name: n.display('vcn', names),
      cidr_blocks: [vcn_cidr],
      dns_label: n.dns_label(['vcn', n.region, 'lz'] + scope.dns_segments + [dns_suffix]),
      block_nat_traffic: false,
      is_attach_drg: false,
      is_create_igw: false,
      is_ipv6enabled: false,
      is_oracle_gua_allocation_enabled: false,
      default_security_list: tags + { egress_rules: [], ingress_rules: [] },
      route_tables: {
        [rt]: tags + {
          display_name: n.display('rt', names + ['generic']),
          route_rules: $.route_rules(n, segments, routing),
        },
      },
      security_lists: {
        [sl]: tags + {
          display_name: n.display('sl', names + ['generic']),
          egress_rules: egress_rules,
          ingress_rules: common._icmp_ingress_rules(vcn_cidr, management_cidr=if hub(routing) == null then null else routing.hub.destination),
        },
      },
      subnets: {
        [n.key('SN', segments + [name])]: tags + {
          display_name: n.display('sn', names + [name]),
          dhcp_options_key: 'default_dhcp_options',
          prohibit_internet_ingress: true,
          prohibit_public_ip_on_vnic: true,
          route_table_key: rt,
          security_list_keys: [sl],
        } + subnets[name]
        for name in std.objectFields(subnets)
      },
      vcn_specific_gateways: {
        [if has_local_nat(routing) then 'nat_gateways']: {
          [n.key('NGW', segments)]: tags + { display_name: n.display('ngw', names), block_traffic: false },
        },
        service_gateways: {
          [n.key('SGW', segments)]: tags + { display_name: n.display('sgw', names), services: 'all-services' },
        },
      },
    },

  platform_category(inputs)::
    local n = inputs.naming;
    local scope = inputs.platform_entry.scope;
    local network = inputs.platform_entry.platform_config.network;
    local vcn_key = n.key('VCN', scope.key_segments + ['PLATFORM', scope.platform_name]);
    local routing = routed_vcns.targets(
      n, inputs.hub_vcn_cidr, std.get(inputs, 'routed_vcn_entries', [], inc_hidden=false),
      vcn_key, std.get(inputs, 'hub_has_spoke_natgw', false, inc_hidden=false)
    );
    {
      category_compartment_id: scope.network_compartment_key,
      vcns: {
        [vcn_key]: $.platform_vcn(
          n, scope, network.vcn, { [name]: { cidr_block: network.subnets[name] } for name in std.objectFields(network.subnets) },
          routing, cost_tags.field(inputs.config, 'network', environment=scope.scope_name)
        ),
      },
    },
}
