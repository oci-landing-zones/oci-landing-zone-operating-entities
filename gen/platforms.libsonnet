local cost_tags = import 'lib/cost_tags.libsonnet';
local workload = import 'builders/workload_network.libsonnet';
local inventory = import 'lib/scope_inventory.libsonnet';

{
  has_network(pe)::
    if std.objectHasAll(pe, 'network_vcn') then pe.network_vcn != null
    else std.objectHas(pe.platform_config, 'network') && pe.platform_config.network != null,

  collect_entries(config, topo, shared_platforms=null)::
    local ordered_env_entries = topo.ordered_env_entries();
    local environment_projects = {
      [entry.qualified_name]: topo.project_names(entry)
      for entry in ordered_env_entries
    };
    local environment_entries = {
      [entry.qualified_name]: entry
      for entry in ordered_env_entries
    };
    local environment_entries_by_env_name = {
      [entry.env_name]: entry
      for entry in ordered_env_entries
      if std.length([
        other
        for other in ordered_env_entries
        if other.env_name == entry.env_name
      ]) == 1
    };
    local environment_projects_by_env_name = {
      [name]: environment_projects[environment_entries_by_env_name[name].qualified_name]
      for name in std.objectFields(environment_entries_by_env_name)
    };
    local environment_labels = {
      [entry.qualified_name]: {
        scope_title: std.join(' ', entry.display_segments),
        scope_long_title:
          if entry.mode == 'one_oe' then topo.env_display_long(entry.env_name)
          else std.join(' ', entry.display_segments),
        env_name: entry.env_name,
        entry: entry,
      }
      for entry in ordered_env_entries
    };
    local scope_config = {
      environment_entries: environment_entries,
      environment_entries_by_env_name: environment_entries_by_env_name,
      environment_projects: environment_projects,
      environment_projects_by_env_name: environment_projects_by_env_name,
      environment_labels: environment_labels,
    };
    local env_platform_entries = [
      {
        scope: topo.env_platform(entry, platform.name),
        scope_config: scope_config + { projects: environment_projects[entry.qualified_name] },
        platform_config: platform.config,
        network_vcn:: platform.vcn,
      }
      for entry in ordered_env_entries
      for platform in entry.inventory.platforms
    ];
    local shared_scopes = if shared_platforms != null then shared_platforms else inventory.platforms(
      if std.objectHas(config, 'shared_platforms') then config.shared_platforms else {}
    );
    local shared_platform_entries = [
      {
        scope: topo.shared_platform(platform.name),
        scope_config: scope_config + { projects: [] },
        platform_config: platform.config,
        network_vcn:: platform.vcn,
      }
      for platform in shared_scopes
    ];
    local all_platform_entries = env_platform_entries + shared_platform_entries;
    {
      all_platform_entries: all_platform_entries,
      extension_entries: [
        pe
        for pe in all_platform_entries
        if std.objectHas(pe.platform_config, 'extension')
      ],
      network_only_platforms: [
        pe
        for pe in all_platform_entries
        if !std.objectHas(pe.platform_config, 'extension') && $.has_network(pe)
      ],
    },

  vcn_label(pe):: {
    raw_name: '%s-platform-%s' % [pe.scope.qualified_name, pe.scope.platform_name],
    display: '%s %s' % [pe.scope.scope_title, std.asciiUpper(pe.scope.platform_name)],
    name_segments: pe.scope.name_segments + [pe.scope.platform_name],
  },

  build_routed_vcn_entries(spoke_env_entries, all_platform_entries, n)::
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
    local network_platform_entries = [
      pe
      for pe in all_platform_entries
      if $.has_network(pe)
    ];
    local platform_vcn_entries = std.mapWithIndex(
      function(i, pe)
        local label = $.vcn_label(pe);
        local route_desc = 'Route to VCN %s' % label.display;
        local route_segments = pe.scope.key_segments + ['PLATFORM', pe.scope.platform_name];
        {
          environment: pe.scope.scope_name,
          name: label.raw_name,
          display: label.display,
          vcn: if std.objectHasAll(pe, 'network_vcn') then pe.network_vcn.cidr else pe.platform_config.network.vcn,
          priority: (std.length(spoke_env_entries) + i + 1) * 10,
          kind: 'platform',
          drg_att_key: n.key('DRGATT', route_segments),
          vcn_key: n.key('VCN', route_segments),
          drg_att_display: n.display('drgatt', pe.scope.name_segments + [pe.scope.platform_name]),
          route_key: n.route_rule([n.region, 'vcn', label.raw_name]),
          route_desc: route_desc,
        },
      network_platform_entries
    );
    spoke_vcn_entries + platform_vcn_entries,

  build_extension_route_targets(inputs)::
    local scope = inputs.platform_entry.scope;
    if inputs.hub_vcn_cidr == null then null else workload.targets(
      inputs.naming, inputs.hub_vcn_cidr, inputs.routed_vcn_entries,
      inputs.naming.key('VCN', scope.key_segments + ['PLATFORM', scope.platform_name]),
      std.get(inputs, 'hub_has_spoke_natgw', true, inc_hidden=false)
    ) + { hub_lb_cidr: std.get(inputs, 'hub_lb_cidr', inc_hidden=false) },

  build_network_category(inputs)::
    local n = inputs.naming;
    local scope = inputs.platform_entry.scope;
    local network = inputs.platform_entry.platform_config.network;
    local vcn_key = n.key('VCN', scope.key_segments + ['PLATFORM', scope.platform_name]);
    local routing = workload.targets(
      n, inputs.hub_vcn_cidr, std.get(inputs, 'routed_vcn_entries', [], inc_hidden=false),
      vcn_key, std.get(inputs, 'hub_has_spoke_natgw', false, inc_hidden=false)
    );
    {
      category_compartment_id: scope.network_compartment_key,
      vcns: {
        [vcn_key]: workload.platform_vcn(
          n, scope, network.vcn, { [name]: { cidr_block: network.subnets[name] } for name in std.objectFields(network.subnets) },
          routing, cost_tags.field(inputs.config, 'network', environment=scope.scope_name)
        ),
      },
    },
}
