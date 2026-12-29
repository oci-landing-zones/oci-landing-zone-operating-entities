// Prepares routes and assembles the integrated network.
// function(ctx) -> { routed_vcn_entries, assemble(extension_network) }
// ctx is the prepared render context. extension_network is the combined network fragment.
local hybrid_contract = import '../addons/oci-hybrid-connectivity/config.libsonnet';
local workload_network = import 'workload_network.libsonnet';
local hub_integration_builder = import 'hub_integration.libsonnet';
local hybrid_builder = import 'hybrid_connectivity.libsonnet';
local spoke_builder = import 'network_spokes.libsonnet';
local remote_peering_builder = import 'remote_peering.libsonnet';

function(ctx)
  local config = ctx.config;
  local n = ctx.n;
  local model = ctx.hub_model;
  local local_vcn_entries = ctx.all_vcn_entries;
  local hub_network = config.hub.network;
  local remote_peering = remote_peering_builder({
    config: config,
    naming: n,
    connections: std.get(config, 'remote_peering_connections', default={}, inc_hidden=false),
    local_vcn_entries: local_vcn_entries,
    direct_drg_routing: model.direct_drg_routing,
  });
  local hybrid = hybrid_builder({
    landing_zone_config: config,
    config: std.get(config, 'hybrid_connectivity', default=hybrid_contract.normalize({}), inc_hidden=false),
    naming: n,
    local_vcn_entries: local_vcn_entries,
    direct_drg_routing: model.direct_drg_routing,
    hub_cidr: hub_network.vcn,
  });
  // Local VCNs supply the attachments. External CIDRs extend the destination list.
  local routed_vcn_entries = local_vcn_entries + remote_peering.route_entries + hybrid.route_entries;
  local remote_drg_overlay = remote_peering.drg_overlay + hybrid.drg_overlay;
  local remote_network_overlay = if std.objectFields(remote_drg_overlay) == [] then {} else {
    network_configuration+: {
      network_configuration_categories+: {
        '0-shared'+: {
          non_vcn_specific_gateways+: hybrid.gateway_resources + {
            dynamic_routing_gateways+: {
              [n.key('DRG', ['HUB'])]+: remote_drg_overlay,
            },
          },
        },
      },
    },
  };

  {
    routed_vcn_entries: routed_vcn_entries,

    assemble(extension_network)::
      local hub = model.render({
        config: config,
        naming: n,
        hub_config: config.hub,
        vcn_list: [{ name: entry.name, cidr: entry.vcn } for entry in local_vcn_entries],
        // OKE owns its load balancers through Kubernetes.
        create_l7_load_balancer: std.length([
          entry
          for entry in ctx.extension_entries
          if entry.platform_config.extension.type == 'oke_simple'
        ]) == 0,
        lb_backends: ctx.lb_backends,
        lb_env_name: ctx.lb_env_name,
      });
      local integration = hub_integration_builder({
        config: config,
        naming: n,
        hub: hub,
        local_vcn_entries: local_vcn_entries,
        routed_vcn_entries: routed_vcn_entries,
        direct_drg_routing: model.direct_drg_routing,
      });
      local spokes = spoke_builder({
        config: config,
        naming: n,
        topology: ctx.topo,
        hub_network: hub_network,
        spoke_env_indexed: std.mapWithIndex(function(i, spoke) spoke + { index: i + 1 }, ctx.spoke_envs),
        all_peer_vcn_entries: routed_vcn_entries,
        hub_has_spoke_natgw: model.spoke_nat_gateway,
      });
      local network_platforms = ctx.network_only_platforms;
      local platform_categories = {
        ['%d-%s-platform-%s' % [std.length(ctx.spoke_envs) + i + 1, entry.scope.scope_name, entry.scope.platform_name]]:
          workload_network.platform_category({
            config: config,
            platform_entry: entry,
            naming: n,
            hub_vcn_cidr: hub_network.vcn,
            routed_vcn_entries: routed_vcn_entries,
            hub_has_spoke_natgw: model.spoke_nat_gateway,
          })
        for i in std.range(0, std.length(network_platforms) - 1)
        for entry in [network_platforms[i]]
      };
      local base = hub.pre + (integration.pre + remote_network_overlay) + extension_network + {
        network_configuration+: {
          network_configuration_categories+: spokes.categories + platform_categories,
        },
      };
      local network = if hub.post != null then base + hub.post + integration.post else base;

      {
        network: network,
        network_backends:
          if std.objectHas(hub, 'backends') then network + hub.backends.build_placeholders()
          else null,
      },
  }
