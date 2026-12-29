// Hub D routes traffic through floating private IPs for active/passive firewalls.
// function(hub_ctx) -> hub network fragments and routing integration metadata.
local definitions = import 'definitions.libsonnet';
local network = import 'hub_network.libsonnet';
local common = import 'hub_common.libsonnet';

function(hub_ctx)
  local hub = network(hub_ctx, definitions.hub_d);
  local n = hub_ctx.naming;
  local subnets = hub_ctx.hub_config.network.subnets;
  local tag_fields = hub.tag_fields;
  local targets = std.get(hub_ctx.hub_config, 'floating_ip_targets');
  local trust_key = n.key('NSG', ['HUB', 'TRUST']);
  local internet_via_trust_ip = hub.internet_via_firewall(
    'Route to the Internet through the trust floating IP and active firewall', targets.trust
  );

  hub.output({
    hub_vcn: hub.vcn() + {
      subnets+: hub.subnet('untrust', public=true) + hub.subnet('trust') + hub.subnet('ha'),
      route_tables: hub.route_tables({
        igw: {},
        ingress: {},
        lb: {},
        mgmt: common._services_route_via_sgw(n),
        trust: {},
        untrust: common._internet_route_via_igw(n),
        ha: {},
      }),
      security_lists+: hub.inspection_security_lists(['trust', 'untrust']) + {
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
      network_security_groups: hub.lb_nsg()
        + hub.inspection_nsg('trust', egress_description='Allow outbound traffic to 0.0.0.0/0 over TCP')
        + hub.inspection_nsg('untrust-fw', ingress=hub.public_web_ingress + hub.public_web_return),
      vcn_specific_gateways: hub.vcn_gateways(igw_route_table='igw'),
    },

    post: if targets == null then {} else hub.route_overlay({
      ingress: { route_rules+: internet_via_trust_ip },
      lb: { route_rules+: internet_via_trust_ip },
      mgmt: { route_rules+: internet_via_trust_ip },
      igw: { route_rules+: {
        [n.route_rule([n.region, 'igw', 'ingress'])]: common._route_via_id(
          'Route to the public load balancer subnet through the untrust floating IP and active firewall', subnets.lb, targets.untrust
        ),
      } },
    }),

    spoke_route_tables: [
      n.key('RT', ['HUB', 'LB']),
      n.key('RT', ['HUB', 'MGMT']),
      n.key('RT', ['HUB', 'TRUST']),
    ],
    post_route_tables: [n.key('RT', ['HUB', 'INGRESS'])],
    fw_nsg_key: trust_key,
    lb_return_nsg_key: n.key('NSG', ['HUB', 'LB']),
    post_route_entity_id: if targets == null then null else targets.trust,
    post_route_entity_desc: 'the trust floating IP and active firewall',
  })
