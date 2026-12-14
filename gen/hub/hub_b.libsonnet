// Hub B uses one OCI Network Firewall for inspection.
// function(hub_ctx) -> hub network fragments and routing integration metadata.
local definitions = import 'definitions.libsonnet';
local network = import 'hub_network.libsonnet';
local common = import 'hub_common.libsonnet';
local nfw = import 'hub_nfw.libsonnet';

function(hub_ctx)
  local hub = network(hub_ctx, definitions.hub_b);
  local n = hub_ctx.naming;
  local subnets = hub_ctx.hub_config.network.subnets;
  local tag_fields = hub.tag_fields;
  local vcn_list = std.get(hub_ctx, 'vcn_list', default=[], inc_hidden=false);
  local nfw_ip = common.nfw_ip_from_subnet(subnets.fw);
  local nfw_key = n.key('NFW', ['HUB']);
  local internet_via_firewall = hub.internet_via_firewall('Route to the Internet through the OCI Network Firewall', nfw_key);

  hub.output({
    hub_vcn: hub.vcn() + {
      subnets+: hub.subnet('fw'),
      route_tables: hub.route_tables({
        fw: common._internet_route_via_natgw(n),
        ingress: {},
        lb: common._internet_route_via_igw(n, route_name='internet'),
        mgmt: common._services_route_via_sgw(n),
        natgw: {},
      }),
      security_lists+: hub.inspection_security_lists(['fw']),
      network_security_groups: hub.lb_nsg() + hub.inspection_nsg(
        'fw', ingress=hub.public_web_return, egress_description='Allow outbound traffic to 0.0.0.0/0 over TCP'
      ),
      vcn_specific_gateways: hub.vcn_gateways() + hub.nat_gateway(route_table='natgw'),
    },

    non_vcn_specific_gateways: {
      network_firewalls_configuration: {
        network_firewall_policies: nfw._nfw_firewall_policy(
          n,
          vcn_list,
          extras=[
            {
              name: 'secrule-allow-lb2spokes',
              action: 'ALLOW',
              destination_address_lists: [n.key('NFW', ['ADDRLIST', 'SPOKES'])],
              service_lists: [n.key('NFW', ['SERLIST', '01'])],
              source_address_lists: [n.key('NFW', ['ADDRLIST', 'LB'])],
            },
          ],
          extra_address_lists={
            [n.key('NFW', ['ADDRLIST', 'LB'])]: {
              name: nfw._nfw_address_list_name(n, 'lb'),
              type: 'IP',
              addresses: [subnets.lb],
            },
          },
          tag_fields=tag_fields
        ),

        network_firewalls: {
          [n.key('NFW', ['HUB'])]: tag_fields + {
            display_name: n.display('nfw', ['hub']),
            ipv4address: nfw_ip,
            network_firewall_policy_key: n.key('NFW', ['POLICY', '01']),
            network_security_group_keys: [n.key('NSG', ['HUB', 'FW'])],
            subnet_key: n.key('SN', ['HUB', 'FW']),
          },
        },
      },
    },

    post: hub.route_overlay({
      ingress: { route_rules: internet_via_firewall + {
        [n.route_rule(['vcn', n.region, 'hub', 'lb', 'sn'])]: common._route_via_id(
          'Route to Public LB through the OCI Network Firewall', subnets.lb, nfw_key
        ),
      } },
      mgmt: { route_rules+: internet_via_firewall },
      natgw: { route_rules: common._natgw_firewall_routes(n, subnets, nfw_key) },
    }),

    spoke_route_tables: [n.key('RT', ['HUB', 'FW']), n.key('RT', ['HUB', 'MGMT'])],
    post_route_tables: [
      n.key('RT', ['HUB', 'INGRESS']),
      n.key('RT', ['HUB', 'NATGW']),
      n.key('RT', ['HUB', 'LB']),
    ],
    fw_nsg_key: n.key('NSG', ['HUB', 'FW']),
    lb_return_nsg_key: n.key('NSG', ['HUB', 'LB']),
    post_route_entity_id: nfw_key,
    post_route_entity_desc: 'OCI Network Firewall',
  })
