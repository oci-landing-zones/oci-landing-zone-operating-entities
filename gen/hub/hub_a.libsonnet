// Hub A uses separate OCI Network Firewalls for DMZ and internal traffic.
// function(hub_ctx) -> hub network fragments and routing integration metadata.
local definitions = import 'definitions.libsonnet';
local network = import 'hub_network.libsonnet';
local common = import 'hub_common.libsonnet';
local nfw = import 'hub_nfw.libsonnet';

function(hub_ctx)
  local hub = network(hub_ctx, definitions.hub_a);
  local n = hub_ctx.naming;
  local subnets = hub_ctx.hub_config.network.subnets;
  local tag_fields = hub.tag_fields;
  local vcn_list = std.get(hub_ctx, 'vcn_list', default=[], inc_hidden=false);
  local nfw_dmz_ip = common.nfw_ip_from_subnet(subnets['fw-dmz']);
  local nfw_int_ip = common.nfw_ip_from_subnet(subnets['fw-int']);
  local nfw_dmz_key = n.key('NFW', ['HUB', 'DMZ']);
  local nfw_int_key = n.key('NFW', ['HUB', 'INT']);
  local internet_via_internal_firewall = hub.internet_via_firewall(
    'Route to the Internet through the Internal OCI Network Firewall', nfw_int_key
  );

  hub.output({
    hub_vcn: hub.vcn() + {
      subnets+: hub.subnet('fw-dmz', public=true) + hub.subnet('fw-int'),
      route_tables: hub.route_tables({
        'fw-dmz': common._internet_route_via_igw(n),
        'fw-int': common._internet_route_via_natgw(n),
        igw: {},
        ingress: {},
        lb: {},
        mgmt: common._services_route_via_sgw(n),
        natgw: {},
      }),
      security_lists+: hub.inspection_security_lists(['fw-dmz', 'fw-int']),
      network_security_groups: hub.lb_nsg(ingress_cidr=subnets['fw-dmz'])
        + hub.inspection_nsg('fw-dmz', ingress=hub.public_web_ingress)
        + hub.inspection_nsg('fw-int', ingress=hub.public_web_return),
      vcn_specific_gateways: hub.vcn_gateways(igw_route_table='igw') + hub.nat_gateway(route_table='natgw'),
    },

    non_vcn_specific_gateways: {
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

    post: hub.route_overlay({
      igw: { route_rules: {
        [n.route_rule(['vcn', n.region, 'hub', 'lb', 'sn'])]: common._route_via_id(
          'Route to lb subnet in Hub VCN through DMZ OCI Network Firewall', subnets.lb, nfw_dmz_key
        ),
      } },
      ingress: { route_rules: internet_via_internal_firewall },
      lb: { route_rules+: hub.internet_via_firewall('Route to the Internet through the DMZ Firewall', nfw_dmz_key) },
      mgmt: { route_rules+: internet_via_internal_firewall },
      natgw: { route_rules: common._natgw_firewall_routes(n, subnets, nfw_int_key, fw_desc='Internal OCI Network Firewall') },
    }),

    spoke_route_tables: [
      n.key('RT', ['HUB', 'LB']),
      n.key('RT', ['HUB', 'FW', 'INT']),
      n.key('RT', ['HUB', 'MGMT']),
    ],
    post_route_tables: [n.key('RT', ['HUB', 'INGRESS']), n.key('RT', ['HUB', 'NATGW'])],
    fw_nsg_key: n.key('NSG', ['HUB', 'FW', 'INT']),
    lb_return_nsg_key: n.key('NSG', ['HUB', 'LB']),
    post_route_entity_id: nfw_int_key,
    post_route_entity_desc: 'Internal OCI Network Firewall',
  })
