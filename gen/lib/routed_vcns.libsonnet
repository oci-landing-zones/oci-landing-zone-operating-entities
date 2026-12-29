// Derive local VCN identities and the hub/peer destinations passed to workloads.
{
  local_entries(spoke_env_entries, network_platform_entries, n)::
    local spoke_vcn_entries = std.mapWithIndex(
      function(i, entry)
        local route_desc = 'Route to VCN %s Projects' % std.join(' ', entry.display_segments);
        {
          environment: entry.env_name,
          name: entry.qualified_name,
          display: std.join(' ', entry.display_segments),
          vcn: entry.inventory.vcn.cidr,
          priority: (i + 1) * 10,
          kind: 'spoke',
          drg_att_key: n.key('DRGATT', entry.key_segments + ['PROJ']),
          vcn_key: n.key('VCN', entry.key_segments + ['PROJECTS']),
          drg_att_display: n.display('drgatt', entry.name_segments + ['proj']),
          route_key: n.route_rule([n.region] + entry.key_segments + ['projects']),
          route_desc: route_desc,
        },
      spoke_env_entries
    );
    local platform_vcn_entries = std.mapWithIndex(
      function(i, pe)
        local name = '%s-platform-%s' % [pe.scope.qualified_name, pe.scope.platform_name];
        local display = '%s %s' % [pe.scope.scope_title, std.asciiUpper(pe.scope.platform_name)];
        local route_segments = pe.scope.key_segments + ['PLATFORM', pe.scope.platform_name];
        {
          environment: pe.scope.scope_name,
          name: name,
          display: display,
          vcn: pe.network_vcn.cidr,
          priority: (std.length(spoke_env_entries) + i + 1) * 10,
          kind: 'platform',
          drg_att_key: n.key('DRGATT', route_segments),
          vcn_key: n.key('VCN', route_segments),
          drg_att_display: n.display('drgatt', pe.scope.name_segments + [pe.scope.platform_name]),
          route_key: n.route_rule([n.region, 'vcn', name]),
          route_desc: 'Route to VCN %s' % display,
        },
      network_platform_entries
    );
    spoke_vcn_entries + platform_vcn_entries,

  targets(n, hub_cidr, entries, vcn_key, local_nat, project_spoke=false):: {
    hub: {
      route_key: n.route_rule([n.region, 'hub']),
      description: 'Route to the Hub VCN through DRG',
      destination: hub_cidr,
    },
    peers: {
      [peer.route_key]: {
        description:
          if project_spoke && peer.kind == 'spoke' then 'Route to the VCN %s Projects through DRG' % peer.display
          else '%s through DRG' % peer.route_desc,
        destination: peer.vcn,
      }
      for peer in entries if peer.vcn_key != vcn_key
    },
    internet_default_target: if local_nat then 'local_natgw' else 'drg',
  },

  platform_targets(inputs)::
    local scope = inputs.platform_entry.scope;
    if inputs.hub_vcn_cidr == null then null else $.targets(
      inputs.naming, inputs.hub_vcn_cidr, inputs.routed_vcn_entries,
      inputs.naming.key('VCN', scope.key_segments + ['PLATFORM', scope.platform_name]),
      std.get(inputs, 'hub_has_spoke_natgw', true, inc_hidden=false)
    ) + { hub_lb_cidr: std.get(inputs, 'hub_lb_cidr', inc_hidden=false) },
}
