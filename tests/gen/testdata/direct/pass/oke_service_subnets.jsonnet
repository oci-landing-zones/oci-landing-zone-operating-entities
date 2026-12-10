// Private service subnets reserve stable CIDRs and add only network prerequisites.
// contains: "failures": []
local multi = import 'gen/landing_zone_multi.jsonnet';
local builder = import 'gen/workload-extensions/oke/simple/oke_builder.libsonnet';
local extensions = import 'gen/extensions.libsonnet';

local allocate(profile, cni, fss, db, msg) =
  local config = { network: { vcn: profile.vcn, subnets: null } };
  local metadata = builder.metadata({
    topology: { scope_type: 'environment' },
    platform_config: config,
    config_params: {
      cluster_size: profile.size,
      cni_type: cni,
      create_fss: fss,
      create_db_subnet: db,
      create_msg_subnet: msg,
    },
  });
  extensions._resolve_subnets('oke_simple', {
    platform_config: config,
    scope: { platform_name: 'oke' },
  }, metadata + { has_network: true });

local render(cni='native', fss=false, db=false, msg=false, vcn='10.0.80.0/20', size='small', manual=null) =
  local outputs = multi({
    hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/21' } },
    environments: { prod: { platforms: { oke: {
      network: { vcn: vcn } + (if manual == null then {} else { subnets: manual }),
      extension: { type: 'oke_simple', params: {
        kubernetes_version: 'v1.35.2',
        services_cidr: '10.96.0.0/16',
        api_endpoint_allowed_cidrs: ['10.0.1.0/24'],
        cni_type: cni,
        create_fss: fss,
        create_db_subnet: db,
        create_msg_subnet: msg,
      } + (if manual == null then { cluster_size: size } else {}) },
    } } } },
  });
  local network = outputs['network.json'].network_configuration.network_configuration_categories['prod-platform-oke'];
  { network: network.vcns['VCN-FRA-LZ-PROD-PLATFORM-OKE-KEY'], oke: outputs['oke.json'], iam: outputs['iam.json'] };

local key(kind, role) = '%s-FRA-LZ-PROD-PLATFORM-OKE-%s-KEY' % [kind, std.asciiUpper(role)];
local profiles = [
  { size: 'small', vcn: '10.0.80.0/20', db: '10.0.95.128/26', msg: '10.0.95.192/26' },
  { size: 'medium', vcn: '10.1.0.0/18', db: '10.1.63.0/25', msg: '10.1.63.128/25' },
  { size: 'large', vcn: '10.2.0.0/16', db: '10.2.254.0/24', msg: '10.2.255.0/24' },
];
local valid(vcn, role, cidr, enabled) =
  local subnetKey = key('SN', role);
  local routeKey = key('RT', role);
  local securityKey = key('SL', role);
  if !enabled then
    !std.objectHas(vcn.subnets, subnetKey) &&
    !std.objectHas(vcn.route_tables, routeKey) &&
    !std.objectHas(vcn.security_lists, securityKey)
  else
    local sn = vcn.subnets[subnetKey];
    local routes = std.objectValues(vcn.route_tables[routeKey].route_rules);
    local rules = vcn.security_lists[securityKey];
    sn.cidr_block == cidr &&
    sn.prohibit_internet_ingress && sn.prohibit_public_ip_on_vnic &&
    sn.route_table_key == routeKey && sn.security_list_keys == [securityKey] &&
    std.length(routes) == 1 && routes[0].destination_type == 'SERVICE_CIDR_BLOCK' &&
    routes[0].network_entity_key == 'SGW-FRA-LZ-PROD-PLATFORM-OKE-KEY' &&
    std.length([r for r in rules.ingress_rules if r.protocol == 'ICMP']) == 2 &&
    std.length([r for r in rules.egress_rules if r.protocol == 'ICMP']) == 2 &&
    (role == 'messaging' || std.all([r.protocol == 'ICMP' for r in rules.ingress_rules + rules.egress_rules]));

local kafka_rules(base, enabled, client_role) =
  local nsg_key = key('NSG', client_role);
  local client_cidr = enabled.subnets[key('SN', client_role)].cidr_block;
  local messaging_cidr = enabled.subnets[key('SN', 'messaging')].cidr_block;
  local sl = enabled.security_lists[key('SL', 'messaging')];
  local client = enabled.network_security_groups[nsg_key];
  local original = base.network_security_groups[nsg_key];
  local ports = ['9092', '9093'];
  local matches(rule, peer, field, min, max, other, port) =
    rule.protocol == 'TCP' && rule.stateless && rule[field] == peer &&
    rule[field + '_type'] == 'CIDR_BLOCK' &&
    rule[min] == port && rule[max] == port && !std.objectHas(rule, other);
  local restores(direction) = {
    [k]: client[direction][k]
    for k in std.objectFields(client[direction])
    if !std.member(['osak_9092', 'osak_9093'], k)
  } == original[direction];
  std.length(sl.ingress_rules) == 4 && std.length(sl.egress_rules) == 4 &&
  std.all([
    matches([r for r in sl.ingress_rules if r.protocol == 'TCP'][i], client_cidr, 'src', 'dst_port_min', 'dst_port_max', 'src_port_min', ports[i]) &&
    matches([r for r in sl.egress_rules if r.protocol == 'TCP'][i], client_cidr, 'dst', 'src_port_min', 'src_port_max', 'dst_port_min', ports[i]) &&
    matches(client.egress_rules['osak_' + ports[i]], messaging_cidr, 'dst', 'dst_port_min', 'dst_port_max', 'src_port_min', ports[i]) &&
    matches(client.ingress_rules['osak_' + ports[i]], messaging_cidr, 'src', 'src_port_min', 'src_port_max', 'dst_port_min', ports[i])
    for i in [0, 1]
  ]) &&
  restores('ingress_rules') && restores('egress_rules') &&
  std.objectFields(enabled.network_security_groups) == std.objectFields(base.network_security_groups) &&
  std.all([
    enabled.network_security_groups[k] == base.network_security_groups[k]
    for k in std.objectFields(base.network_security_groups) if k != nsg_key
  ]);

local manual = render(db=true, manual={
  'control-plane': '10.0.90.128/29',
  'int-lb': '10.0.90.0/26',
  workers: '10.0.88.0/23',
  pods: '10.0.80.0/21',
  database: '10.0.91.0/27',
});
local base = render();
local enabled = render(db=true, msg=true);
{
  failures: [
    [profile.size, cni, fss, db, msg]
    for profile in profiles
    for cni in ['native', 'overlay']
    for fss in [false, true]
    for baseline in [allocate(profile, cni, fss, false, false)]
    for db in [false, true]
    for msg in [false, true]
    for actual in [allocate(profile, cni, fss, db, msg)]
    if actual != baseline + (if db then { database: profile.db } else {}) +
      (if msg then { messaging: profile.msg } else {})
  ] + (if valid(manual.network, 'database', '10.0.91.0/27', true) &&
          valid(manual.network, 'messaging', null, false) then [] else ['manual']) +
  (if valid(base.network, 'database', null, false) &&
      valid(base.network, 'messaging', null, false) &&
      valid(enabled.network, 'database', profiles[0].db, true) &&
      valid(enabled.network, 'messaging', profiles[0].msg, true) &&
      std.all([enabled.network.subnets[k] == base.network.subnets[k] for k in std.objectFields(base.network.subnets)]) &&
      kafka_rules(base.network, enabled.network, 'pods') &&
      enabled.oke == base.oke && enabled.iam == base.iam then [] else ['generated resources']) +
  (if kafka_rules(render(cni='overlay').network, render(cni='overlay', msg=true).network, 'workers') then [] else ['Flannel Kafka rules']),
}
