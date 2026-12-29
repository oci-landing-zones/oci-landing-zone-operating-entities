// Hub-specific subnet allocation, supported options, and routing capabilities.
local validation = import '../lib/validation.libsonnet';

local normalize_floating_ip_targets(hub) =
  local targets = std.get(hub, 'floating_ip_targets', inc_hidden=false);
  if targets == null then {} else
  local label = 'config.hub.floating_ip_targets';
  local zones = ['trust', 'untrust'];
  local values = validation.allowed_keys(validation.object(targets, label), label, zones);
  {
    floating_ip_targets: {
      [zone]:
        local field = '%s.%s' % [label, zone];
        local value = validation.required(values, zone, field);
        assert std.type(value) == 'string' && value != '' : '%s must be a non-empty string' % field;
        value
      for zone in zones
    },
  };

local reject_floating_ip_targets(hub) =
  assert std.get(hub, 'floating_ip_targets', inc_hidden=false) == null :
    'config.hub.floating_ip_targets is only supported with hub_d';
  {};

// Subnets are allocated in the order listed here.
local definition(
  subnet_names,
  subnet_sizes=null,
  normalize_options=reject_floating_ip_targets,
  direct_drg_routing=false,
  spoke_nat_gateway=false
) = {
  local subnet_size(name) = if subnet_sizes == null then '/24' else std.get(subnet_sizes, name, '/24'),
  subnets: [{ name: name, size: subnet_size(name) } for name in subnet_names],
  direct_drg_routing: direct_drg_routing,
  spoke_nat_gateway: spoke_nat_gateway,
  normalize_options(hub):: normalize_options(hub),
};

{
  hub_a: definition(['fw-dmz', 'lb', 'fw-int', 'mgmt', 'mon', 'dns']),
  hub_b: definition(['lb', 'fw', 'mgmt', 'mon', 'dns']),
  hub_c: definition(['untrust', 'trust', 'lb', 'mgmt', 'mon', 'dns']),
  hub_d: definition(
    ['untrust', 'trust', 'lb', 'mgmt', 'mon', 'dns', 'ha'],
    subnet_sizes={ ha: '/28' },
    normalize_options=normalize_floating_ip_targets
  ),
  hub_e: definition(
    ['lb', 'mgmt', 'mon', 'dns'],
    direct_drg_routing=true,
    spoke_nat_gateway=true
  ),
}
