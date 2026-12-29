// Validates Blueprint Factory remote peering connections and exposes their routing inputs.
local validation = import '../../lib/validation.libsonnet';
local cidrs = import '../../lib/cidrs.libsonnet';
local collections = import '../../lib/collections.libsonnet';

local connection_name_segment(name) = std.strReplace(name, '_', '-');
local has_prefix(value, prefix) = std.substr(value, 0, std.length(prefix)) == prefix;
local is_rpc_ocid(value) = has_prefix(value, 'ocid1.remotepeeringconnection');

local valid_connection_name(value) =
  local allowed = 'abcdefghijklmnopqrstuvwxyz0123456789-_';
  std.length(value) > 0
  && std.member('abcdefghijklmnopqrstuvwxyz0123456789', std.substr(value, 0, 1))
  && std.member(
    'abcdefghijklmnopqrstuvwxyz0123456789',
    std.substr(value, std.length(value) - 1, 1)
  )
  && collections.all([
    std.length(std.findSubstr(std.substr(value, i, 1), allowed)) > 0
    for i in std.range(0, std.length(value) - 1)
  ]);

// Use the same CIDR order for overlap diagnostics and network routing.
local destinations(connection) = [
  { cidr: connection.remote_cidrs[i], number: i + 1 }
  for i in std.range(0, std.length(connection.remote_cidrs) - 1)
];

{
  normalize(connections, region)::
    if connections == null then {} else
    local values = validation.object(connections, 'config.remote_peering_connections');
    local connection_names = std.objectFields(values);
    local invalid_connection_names = [
      name
      for name in connection_names
      if !valid_connection_name(name)
    ];
    assert std.length(invalid_connection_names) == 0 :
           'config.remote_peering_connections connection names must use lowercase letters, numbers, hyphens, or underscores and start and end with a letter or number: %s' %
           invalid_connection_names[0];
    local connection_segments = [
      connection_name_segment(name)
      for name in connection_names
    ];
    assert std.length(collections.unique(connection_segments)) == std.length(connection_segments) :
           'config.remote_peering_connections connection names must remain unique after underscores are normalized to hyphens';
    {
      [connection_name]:
        local label = 'config.remote_peering_connections.%s' % connection_name;
        local entry = validation.allowed_keys(
          validation.object(values[connection_name], label),
          label,
          [
            'remote_cidrs',
            'peer_id',
            'peer_region_name',
            'peer_tenancy_ocid',
            'requestor_group_ocid',
          ]
        );
        local remote_cidrs = validation.array(
          validation.required(entry, 'remote_cidrs', '%s.remote_cidrs' % label),
          '%s.remote_cidrs' % label,
          require_non_empty=true
        );
        local peer_id = validation.optional_non_empty_string(entry, 'peer_id', '%s.peer_id' % label);
        local peer_region_name = validation.optional_non_empty_string(entry, 'peer_region_name', '%s.peer_region_name' % label);
        local peer_tenancy_ocid = validation.optional_non_empty_string(
          entry,
          'peer_tenancy_ocid',
          '%s.peer_tenancy_ocid' % label
        );
        local requestor_group_ocid = validation.optional_non_empty_string(
          entry,
          'requestor_group_ocid',
          '%s.requestor_group_ocid' % label
        );
        assert peer_tenancy_ocid == null || has_prefix(peer_tenancy_ocid, 'ocid1.tenancy') :
               '%s.peer_tenancy_ocid must start with ocid1.tenancy' % label;
        assert requestor_group_ocid == null || has_prefix(requestor_group_ocid, 'ocid1.group') :
               '%s.requestor_group_ocid must start with ocid1.group' % label;
        assert peer_id == null || !has_prefix(peer_id, 'ocid1.') ||
               is_rpc_ocid(peer_id) :
               '%s.peer_id must reference a remote peering connection OCID or dependency key' % label;
        assert peer_tenancy_ocid != null || requestor_group_ocid == null :
               '%s.peer_tenancy_ocid is required when requestor_group_ocid is provided' % label;
        assert peer_id == null || requestor_group_ocid == null :
               '%s.requestor_group_ocid is only valid on the acceptor, where peer_id is omitted' % label;
        assert peer_id != null || requestor_group_ocid != null || peer_tenancy_ocid == null :
               '%s.requestor_group_ocid is required for a cross-tenancy acceptor' % label;
        {
          name: connection_name,
          remote_cidrs: std.mapWithIndex(
            function(i, cidr) cidrs.validate('%s.remote_cidrs[%d]' % [label, i], cidr),
            remote_cidrs
          ),
          peer_id: peer_id,
          peer_region_name: if peer_region_name == null then region else peer_region_name,
          peer_tenancy_ocid: peer_tenancy_ocid,
          requestor_group_ocid: requestor_group_ocid,
        }
      for connection_name in std.objectFields(values)
    },

  connection_name_segment(name):: connection_name_segment(name),
  is_rpc_ocid(value):: is_rpc_ocid(value),
  destinations(connection):: destinations(connection),

  overlap_entries(connections):: [
    { label: 'Remote peering connection %s CIDR %d' % [name, destination.number], cidr: destination.cidr }
    for name in std.objectFields(connections)
    for destination in destinations(connections[name])
  ],

  cross_tenancy_names(connections):: [
    name
    for name in std.objectFields(connections)
    if connections[name].peer_tenancy_ocid != null
  ],
}
