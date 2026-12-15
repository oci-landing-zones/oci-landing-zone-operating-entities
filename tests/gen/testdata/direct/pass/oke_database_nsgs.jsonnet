// Database NSGs allow only catalog TCP ports and use the selected client placement.
// contains: "failures": []
local multi = import 'gen/landing_zone_multi.jsonnet';
local catalog = import 'gen/workload-extensions/oke/simple/database-services.json';
local render(cni, separate, enabled=true, selected=std.objectFields(catalog)) =
  local outputs = multi({
    hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/21' } },
    environments: { prod: { platforms: { oke: {
      network: { vcn: '10.0.80.0/20' },
      extension: { type: 'oke_simple', params: {
        kubernetes_version: 'v1.37.1',
        services_cidr: '10.96.0.0/16',
        api_endpoint_allowed_cidrs: ['10.0.1.0/24'],
        cni_type: cni,
        create_database_nsgs: enabled,
        db_service_list: selected,
        separate_db_nsg: separate,
      } },
    } } } },
  });
  local category = outputs['network.json'].network_configuration.network_configuration_categories['prod-platform-oke'];
  {
    nsgs: category.vcns['VCN-FRA-LZ-PROD-PLATFORM-OKE-KEY'].network_security_groups,
    oke: outputs['oke.json'],
  };

local key(suffix) = 'NSG-FRA-LZ-PROD-PLATFORM-OKE-%s-KEY' % std.asciiUpper(suffix);
local related(rules, peer, field) = [r for r in std.objectValues(rules) if r[field] == peer];
local matches(rules, ports, prefix) =
  std.length(rules) == std.length(ports) &&
  std.all([r.protocol == 'TCP' && r.stateless for r in rules]) &&
  std.set([[std.parseInt(r[prefix + '_port_min']), std.parseInt(r[prefix + '_port_max'])] for r in rules]) ==
  std.set(ports);
local check(cni, separate, baseline) =
  local actual = render(cni, separate);
  local role = if cni == 'native' then 'pods' else 'workers';
  local expected_keys = [
    key('db-' + id)
    for id in std.objectFields(catalog)
  ] + (if separate then [key(role + '-db-' + id) for id in std.objectFields(catalog)] else []);
  local added = std.setDiff(std.objectFields(actual.nsgs), std.objectFields(baseline.nsgs));
  std.set(expected_keys) == added &&
  actual.oke == baseline.oke &&
  (if separate then std.all([actual.nsgs[k] == baseline.nsgs[k] for k in std.objectFields(baseline.nsgs)]) else true) &&
  std.all([
    local db = key('db-' + id);
    local client = if separate then key(role + '-db-' + id) else key(role);
    local ports = catalog[id].ports;
    matches(related(actual.nsgs[db].ingress_rules, client, 'src'), ports, 'dst') &&
    matches(related(actual.nsgs[db].egress_rules, client, 'dst'), ports, 'src') &&
    matches(related(actual.nsgs[client].egress_rules, db, 'dst'), ports, 'dst') &&
    matches(related(actual.nsgs[client].ingress_rules, db, 'src'), ports, 'src')
    for id in std.objectFields(catalog)
  ]);

{
  failures: [
    [cni, separate]
    for cni in ['native', 'overlay']
    for baseline in [render(cni, false, enabled=false)]
    for separate in [false, true]
    if !check(cni, separate, baseline)
  ] + (if render('native', false, selected=[]).nsgs == render('native', false, enabled=false).nsgs then [] else ['empty service list']),
}
