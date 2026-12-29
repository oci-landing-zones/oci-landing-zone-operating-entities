// gen/render_context.libsonnet — Shared normalized render-time context helper.
//
// Purpose:
//   Centralize the one-time normalization and derived helper state needed by
//   render-time consumers. This keeps the main landing-zone orchestrator and
//   published add-on adapters from reimplementing config normalization,
//   topology ordering, platform collection, routed VCN derivation, and example
//   load-balancer backend calculation.
//
// Public contract:
//   from_raw_config(raw_config) -> {
//     config,
//     n,
//     topo,
//     realm_constants,
//     spoke_envs,
//     all_platform_entries,
//     extension_entries,
//     network_only_platforms,
//     all_vcn_entries,
//     hub_model,
//     lb_backends,
//     lb_env_name,
//     shared_only_config,
//     extension_entries_by_type(type),
//     require_extension_entries(type, label),
//     env_platform_entry(env_name, platform_name),
//     extension_routing_context(hub_has_spoke_natgw=hub_model.spoke_nat_gateway),
//     extension_resolve_inputs(registry, entries, hub_has_spoke_natgw=hub_model.spoke_nat_gateway),
//     extension_resolve_entry_inputs(registry, entry, hub_has_spoke_natgw=hub_model.spoke_nat_gateway),
//   }
//
// Key semantics:
//   - `config` is always normalized via `config.libsonnet`.
//   - `spoke_envs` follows topology ordering, not raw object-field order.
//   - `all_vcn_entries` carries the canonical routed VCN metadata used by
//     render-time consumers.
//   - `lb_backends` derives example backend IPs from the first spoke whose
//     normalized shared-subnet map contains `web`. Otherwise it deliberately
//     uses non-working `0.0.0.0` placeholders; the hub LB is an example, not a
//     production ingress configuration.
//   - `lb_env_name` follows that same first ordered workload spoke so example
//     hub LB names track the backend source.
//   - `shared_only_config` keeps the normalized shared services/root state but
//     removes environments for consumers that intentionally publish only
//     shared-only IAM/governance views.
//
// Scope guardrail:
//   This helper should expose reusable inputs. It should not assemble final
//   output documents or own profile-specific publication logic.
local cfg_lib = import 'config.libsonnet';
local constants = import 'constants.libsonnet';
local extensions = import 'extensions.libsonnet';
local hub_models = import 'hub/models.libsonnet';
local naming = import 'naming.libsonnet';
local routed_vcns = import 'lib/routed_vcns.libsonnet';
local platforms = import 'platforms.libsonnet';
local topology = import 'topology.libsonnet';
local common = import 'hub/hub_common.libsonnet';

{
  from_raw_config(raw_config)::
    local prepared = cfg_lib.prepare(raw_config);
    local config = prepared.config;
    local hub_model = hub_models[config.hub.kind];
    local n = naming(config.region_short_name);
    local topo = topology(config, n, environment_scopes=prepared.environment_scopes);
    local spoke_env_entries = topo.ordered_spoke_env_entries();
    local spoke_envs = [
      { entry: entry, name: entry.qualified_name, env: entry.env }
      for entry in spoke_env_entries
    ];
    local web_spoke_envs = [
      spoke
      for spoke in spoke_envs
      if std.objectHas(spoke.env.project_network.network.subnets, 'web')
    ];
    local platform_state = platforms.collect_entries(config, topo, shared_platforms=prepared.shared_platforms);
    local all_platform_entries = platform_state.all_platform_entries;
    local all_vcn_entries = routed_vcns.local_entries(spoke_env_entries, platform_state.networked_platforms, n);
    {
      config: config,
      n: n,
      topo: topo,
      realm_constants: constants[config.realm],
      spoke_envs: spoke_envs,
      all_platform_entries: all_platform_entries,
      extension_entries: platform_state.extension_entries,
      network_only_platforms: platform_state.network_only_platforms,
      all_vcn_entries: all_vcn_entries,
      hub_model:: hub_model,
      lb_env_name:
        if std.length(web_spoke_envs) > 0 then web_spoke_envs[0].entry.qualified_name
        else 'prod',
      lb_backends:
        if std.length(web_spoke_envs) > 0 then
          local web_subnet = web_spoke_envs[0].env.project_network.network.subnets.web;
          {
            backend1_ip: common.host_ip_from_subnet(web_subnet, 10),
            backend2_ip: common.host_ip_from_subnet(web_subnet, 20),
          }
        else {
          backend1_ip: '0.0.0.0',
          backend2_ip: '0.0.0.0',
        },
      shared_only_config: config { environments: {} },

      extension_entries_by_type(ext_type)::
        extensions.select_entries_by_type(self.extension_entries, ext_type),

      require_extension_entries(ext_type, label)::
        extensions.entries_by_type(self.extension_entries, ext_type, label),

      env_platform_entry(env_name, platform_name)::
        local matches = [
          entry
          for entry in self.all_platform_entries
          if entry.scope.scope_type == 'environment' &&
             entry.scope.scope_name == env_name &&
             entry.scope.platform_name == platform_name
        ];
        assert std.length(matches) == 1 :
          'Expected exactly one platform %s/%s, found %d' % [
            env_name,
            platform_name,
            std.length(matches),
          ];
        matches[0],

      // Only Hub E may create NAT gateways in spoke VCNs.
      extension_routing_context(hub_has_spoke_natgw=hub_model.spoke_nat_gateway)::
        assert !hub_has_spoke_natgw || hub_model.spoke_nat_gateway :
          'Spoke NAT gateways are supported only with Hub E';
      {
        config: config,
        naming: n,
        hub_vcn_cidr: config.hub.network.vcn,
        hub_lb_cidr: config.hub.network.subnets.lb,
        routed_vcn_entries: all_vcn_entries,
        hub_has_spoke_natgw: hub_has_spoke_natgw,
      },

      extension_resolve_inputs(extension_registry, extension_entries, hub_has_spoke_natgw=hub_model.spoke_nat_gateway)::
        {
          extension_registry: extension_registry,
          extension_entries: extension_entries,
          cis_level: config.cis_level,
        } + self.extension_routing_context(hub_has_spoke_natgw),

      extension_resolve_entry_inputs(extension_registry, platform_entry, hub_has_spoke_natgw=hub_model.spoke_nat_gateway)::
        {
          extension_registry: extension_registry,
          platform_entry: platform_entry,
          cis_level: config.cis_level,
        } + self.extension_routing_context(hub_has_spoke_natgw),
    },
}
