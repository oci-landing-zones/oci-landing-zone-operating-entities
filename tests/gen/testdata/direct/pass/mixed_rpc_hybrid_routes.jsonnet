// RPC, VPN and FastConnect share a DRG while retaining their respective routing policies.
// contains: "failures": []
local generate = import 'gen/landing_zone_multi.jsonnet';
local vpn = (import 'gen/addons/oci-hybrid-connectivity/profiles.libsonnet').hub_b_vpn_bgp;
local rpc = (import 'gen/addons/oci-x-rpc/profiles.libsonnet').same_tenancy_acceptor;

local local_cidrs = ['10.0.0.0/21', '10.0.64.0/21', '10.0.128.0/21'];
local provider = {
  type: 'PRIVATE',
  provider_service_id: 'ocid1.providerservice.oc1..example',
};
local trust = '192.0.2.10';
local untrust = '192.0.2.11';
local cases = {
  hub_b: { kind: 'hub_b' },
  hub_d: { kind: 'hub_d' },
  hub_d_floating: { kind: 'hub_d', floating_ip_targets: { trust: trust, untrust: untrust } },
  hub_e: { kind: 'hub_e' },
};

local check(hub) =
  local direct = hub.kind == 'hub_e';
  local floating = std.objectHas(hub, 'floating_ip_targets');
  local files = generate(vpn + {
    hub+: hub,
    remote_peering_connections: rpc.remote_peering_connections,
    hybrid_connectivity+: {
      fast_connect_virtual_circuits: {
        active: provider + { remote_cidrs: ['172.21.0.0/16'] },
        draft: provider + { remote_cidrs: ['172.22.0.0/16'], provision_fc_virtual_circuit: false },
      },
    },
  });
  local shared = files['network.json'].network_configuration.network_configuration_categories['0-shared'];
  local hub_tables = shared.vcns['VCN-FRA-LZ-HUB-KEY'].route_tables;
  local gateways = shared.non_vcn_specific_gateways;
  local drg = gateways.dynamic_routing_gateways['DRG-FRA-LZ-HUB-KEY'];
  local hub_attachment = 'DRGATT-FRA-LZ-HUB-VCN-KEY';
  local hc_key = 'DRGRT-FRA-LZ-HUB-HC-KEY';
  local hc = drg.drg_route_tables[hc_key];
  local hub_routes = std.flattenArrays([
    std.objectValues(table.route_rules)
    for table in std.objectValues(hub_tables)
  ]);
  local targets = [rule.network_entity_id for rule in hub_routes if std.objectHas(rule, 'network_entity_id')];
  local destinations = [rule.destination for rule in hub_routes];
  local imports = drg.drg_route_distributions['DRGRD-FRA-LZ-HUB-KEY'].statements;
  {
    lb_inspection: hub.kind != 'hub_b' || std.all([
      hub_tables['RT-FRA-LZ-HUB-LB-KEY'].route_rules[key].network_entity_id == 'NFW-FRA-LZ-HUB-KEY'
      for key in ['rr-fra-prod-projects', 'rr-fra-rpc-tenancy2-1', 'rr-fra-hybrid-0']
    ]),
    only_local_vcns_attach: std.sort([
      attachment.network_details.attached_resource_key
      for attachment in std.objectValues(drg.drg_attachments)
      if attachment.network_details.type == 'VCN'
    ]) == ['VCN-FRA-LZ-HUB-KEY', 'VCN-FRA-LZ-PREPROD-PROJECTS-KEY', 'VCN-FRA-LZ-PROD-PROJECTS-KEY'],
    rpc_and_hybrid_imports: std.length(std.objectFields(drg.remote_peering_connections)) == 1 &&
                            imports['ROUTE-TO-RPC-LZ-TENANCY2-KEY'].match_criteria.drg_attachment_key == 'DRGATT-FRA-LZ-HUB-RPC-TENANCY2-KEY' &&
                            imports['ROUTE-TO-HYBRID-LZ-VPN-HUB-KEY'].match_criteria.attachment_type == 'IPSEC_TUNNEL' &&
                            imports['ROUTE-TO-HYBRID-LZ-FASTCONNECT-HUB-KEY'].match_criteria.attachment_type == 'VIRTUAL_CIRCUIT',
    hybrid_ingress: std.all([
                      tunnel.drg_route_table_id == hc_key
                      for tunnel in std.objectValues(gateways.ipsecs['IPSEC-FRA-LZ-HUB-OFFICE-KEY'].tunnels_management)
                    ]) && gateways.fast_connect_virtual_circuits['FCVC-FRA-LZ-HUB-ACTIVE-KEY'].drg_route_table_id == hc_key &&
                    !std.objectHas(gateways.fast_connect_virtual_circuits['FCVC-FRA-LZ-HUB-DRAFT-KEY'], 'drg_route_table_id'),
    hybrid_transit:
      if direct then
        hc.route_rules == {} && hc.import_drg_route_distribution_key == 'DRGRD-FRA-LZ-HUB-HYBRID-LOCAL-KEY'
      else
        !std.objectHas(hc, 'import_drg_route_distribution_key') &&
        std.sort([rule.destination for rule in std.objectValues(hc.route_rules)]) == std.sort(local_cidrs) &&
        std.all([rule.next_hop_drg_attachment_key == hub_attachment for rule in std.objectValues(hc.route_rules)]),
    remote_destinations: std.all([
      std.member(destinations, cidr)
      for cidr in ['10.1.0.0/21', '172.20.0.0/16', '172.21.0.0/16']
    ]) && !std.member(destinations, '172.22.0.0/16'),
    floating_targets: hub.kind != 'hub_d' || (if floating then std.member(targets, trust) && std.member(targets, untrust) else targets == []),
  };

{
  failures: [
    name + ': ' + invariant
    for name in std.objectFields(cases)
    for checks in [check(cases[name])]
    for invariant in std.objectFields(checks)
    if !checks[invariant]
  ],
}
