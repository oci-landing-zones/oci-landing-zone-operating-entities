// gen/builders/remote_peering.libsonnet
// Builds remote peering resources and route contributions.
//
// function(params) -> { route_entries, drg_overlay }
//
// params.naming: naming object
// params.connections: normalized top-level remote_peering_connections map
// params.local_vcn_entries: routed local VCN entries from lib/routed_vcns.libsonnet
// params.direct_drg_routing: whether the hub DRG routes directly between attachments

local cost_tags = import '../lib/cost_tags.libsonnet';
local rpc = import '../addons/oci-x-rpc/config.libsonnet';

function(params)
  local tag_fields = cost_tags.field(params.config, 'network');
  local n = params.naming;
  local connections =
    if std.objectHas(params, 'connections') && params.connections != null then params.connections
    else {};
  local local_vcn_entries =
    if std.objectHas(params, 'local_vcn_entries') then params.local_vcn_entries
    else [];
  local direct_drg_routing = params.direct_drg_routing;
  local connection_names = std.objectFields(connections);
  local hub_vcn_attachment_key = n.key('DRGATT', ['HUB', 'VCN']);
  local connection_priority(index) = (std.length(local_vcn_entries) + index + 1) * 10;

  local enrich_connection(name, index) =
    local entry = connections[name];
    local segment = rpc.connection_name_segment(name);
    entry + {
      index: index,
      name_segment: segment,
      rpc_key: n.key('RPC', ['HUB', segment]),
      rpc_display_name: n.display('rpc', ['hub', segment]),
      drg_att_key: n.key('DRGATT', ['HUB', 'RPC', segment]),
      drg_att_display_name: n.display('drgatt', ['hub', 'rpc', segment]),
      drg_route_table_key: n.key('DRGRT', ['RPC', segment]),
      drg_route_table_display_name: n.display('drgrt', ['rpc', segment]),
      drg_route_distribution_key: n.key('DRGRD', ['RPC', segment]),
      drg_route_distribution_display_name: n.display('drgrd', ['rpc', segment]),
    };

  local entries = [
    enrich_connection(connection_names[i], i)
    for i in std.range(0, std.length(connection_names) - 1)
  ];

  local peer_fields(entry) =
    if entry.peer_id == null then {}
    else if rpc.is_rpc_ocid(entry.peer_id) then {
      peer_id: entry.peer_id,
    } else {
      peer_key: entry.peer_id,
    };

  local route_entries = [
    {
      name: '%s-%d' % [entry.name_segment, destination.number],
      display: 'RPC %s' % entry.name,
      vcn: destination.cidr,
      priority: connection_priority(entry.index),
      kind: 'remote',
      connection_name: entry.name,
      vcn_key: null,
      drg_att_key: entry.drg_att_key,
      route_key: n.route_rule([n.region, 'rpc', entry.name_segment, '%d' % destination.number]),
      route_desc: 'Route to RPC %s CIDR %s' % [entry.name, destination.cidr],
    }
    for entry in entries
    for destination in rpc.destinations(entry)
  ];

  local remote_peering_connections = {
    [entry.rpc_key]: tag_fields + {
      display_name: entry.rpc_display_name,
      peer_region_name: entry.peer_region_name,
    } + peer_fields(entry)
    for entry in entries
  };

  local drg_attachments = {
    [entry.drg_att_key]: tag_fields + {
      display_name: entry.drg_att_display_name,
      drg_route_table_key: entry.drg_route_table_key,
      network_details: {
        attached_resource_key: entry.rpc_key,
        type: 'REMOTE_PEERING_CONNECTION',
      },
    }
    for entry in entries
  };

  local accept_attachment(key, priority) = {
    priority: priority,
    action: 'ACCEPT',
    match_criteria: {
      match_type: 'DRG_ATTACHMENT_ID',
      drg_attachment_key: key,
    },
  };

  local rpc_import_statements(key_suffix, priority_offset) = std.foldl(
    function(acc, entry)
      acc + {
        [n.key_global('ROUTE-TO-RPC', [entry.name_segment] + key_suffix)]:
          accept_attachment(entry.drg_att_key, connection_priority(entry.index) + priority_offset),
      },
    entries,
    {}
  );

  local rpc_route_distribution_statements(entry) =
    {
      [n.key_global('ROUTE-TO-RPC', [entry.name_segment, 'VCN', 'HUB'])]:
        accept_attachment(hub_vcn_attachment_key, 10),
    } + {
      [n.key_global('ROUTE-TO-RPC', [entry.name_segment, 'VCN', vcn_entry.name])]:
        accept_attachment(vcn_entry.drg_att_key, vcn_entry.priority + 10)
      for vcn_entry in local_vcn_entries
    };

  local rpc_route_distributions =
    if direct_drg_routing then {
      [entry.drg_route_distribution_key]: tag_fields + {
        display_name: entry.drg_route_distribution_display_name,
        distribution_type: 'IMPORT',
        statements: rpc_route_distribution_statements(entry),
      }
      for entry in entries
    } else {};

  local rpc_route_tables = {
    [entry.drg_route_table_key]: tag_fields + {
      display_name: entry.drg_route_table_display_name,
      [if direct_drg_routing then 'import_drg_route_distribution_key']: entry.drg_route_distribution_key,
      is_ecmp_enabled: false,
      route_rules: if direct_drg_routing then {} else {
        ['DRGRT-%s-LZ-RPC-%s-STATIC-ROUTE' % [
          std.asciiUpper(n.region),
          std.asciiUpper(entry.name_segment),
        ]]: {
          destination: '0.0.0.0/0',
          destination_type: 'CIDR_BLOCK',
          next_hop_drg_attachment_key: hub_vcn_attachment_key,
        },
      },
    }
    for entry in entries
  };

  {
    route_entries: route_entries,
    drg_overlay: if std.length(entries) == 0 then {} else {
      remote_peering_connections: remote_peering_connections,
      drg_attachments+: drg_attachments,
      drg_route_distributions+: {
        [n.key('DRGRD', ['HUB'])]+: {
          statements+: rpc_import_statements([], 0),
        },
      } + (if direct_drg_routing then {
             [n.key('DRGRD', ['SPOKE'])]+: {
               statements+: rpc_import_statements(['S'], 10),
             },
           } else {}) + rpc_route_distributions,
      drg_route_tables+: rpc_route_tables,
    },
  }
