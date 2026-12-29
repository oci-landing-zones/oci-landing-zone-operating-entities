// Hub E uses direct DRG routing between attachments.
// function(hub_ctx) -> hub network fragments and routing integration metadata.
local definitions = import 'definitions.libsonnet';
local network = import 'hub_network.libsonnet';
local common = import 'hub_common.libsonnet';

function(hub_ctx)
  local hub = network(hub_ctx, definitions.hub_e);
  local n = hub_ctx.naming;

  hub.output({
    hub_vcn: hub.vcn(allow_lb_icmp_egress=false) + {
      route_tables: hub.route_tables({
        lb: common._internet_route_via_igw(n, route_name='internet'),
        mgmt: common._internet_route_via_natgw(n) + common._services_route_via_sgw(n),
      }),
      network_security_groups: hub.lb_nsg(stateless=false),
      vcn_specific_gateways: hub.vcn_gateways() + hub.nat_gateway(),
    },
    spoke_route_tables: [n.key('RT', ['HUB', 'LB']), n.key('RT', ['HUB', 'MGMT'])],
    post_route_tables: [],
    fw_nsg_key: null,
    post_route_entity_id: null,
    post_route_entity_desc: null,
  })
