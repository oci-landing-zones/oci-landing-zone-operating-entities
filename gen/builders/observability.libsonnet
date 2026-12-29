// Compose base observability resources and select the CIS audit bucket settings.
local alarms = import 'observability/alarms.libsonnet';
local audit = import 'observability/audit.libsonnet';
local flow_logs = import 'observability/flow_logs.libsonnet';
local notifications = import 'observability/notifications.libsonnet';

function(config, n, realm_constants, topo)
  local env_entries = topo.ordered_env_entries();
  local logging_env_entries = [
    entry
    for entry in env_entries
    if std.objectHas(entry.env, 'project_network') || std.any([
      std.get(platform, 'network') != null
      for platform in std.objectValues(std.get(entry.env, 'platforms', {}))
    ])
  ];
  local security_cmp_key = n.key_global('CMP', ['SECURITY']);
  local shared_network_cmp_key = n.key_global('CMP', ['NETWORK']);

  local shared_scope = {
    key_segments: [],
    name_segments: [],
    environment: 'shared',
    compartment_id: shared_network_cmp_key,
    security_compartment_id: security_cmp_key,
  };
  local environment_scope(entry) = {
    key_segments: entry.key_segments,
    name_segments: entry.name_segments,
    environment: entry.env_name,
    compartment_id: topo.env_child_compartment_key(entry, 'NETWORK'),
    security_compartment_id: topo.env_child_compartment_key(entry, 'SECURITY'),
  };
  local logging_scopes = [environment_scope(entry) for entry in logging_env_entries] + [shared_scope];

  local base = {
    alarms_configuration: alarms(config, n, shared_scope, [environment_scope(entry) for entry in env_entries]),
    // Base logging owns fresh maps. Publication overlays can append their own declarations.
    logging_configuration: { flow_logs: {}, log_groups: {} } + flow_logs(config, n, logging_scopes),
  } + notifications(config, n, topo);
  local build(cis_level) = base + {
    service_connectors_configuration: audit(config, n, cis_level),
  };

  {
    cis1: build(1),
    cis2: build(2),
  }
