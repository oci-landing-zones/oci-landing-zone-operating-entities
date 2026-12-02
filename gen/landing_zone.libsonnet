// gen/landing_zone.libsonnet — Main orchestrator for config-driven OCI Landing Zone.
//
// Takes a raw config, normalizes it, builds the hub, generates spoke VCNs
// for each environment with project_network, and composes the output.
//
// function(raw_config) → { network, network_backends?, ... }
//
local governance_builder = import 'builders/governance.libsonnet';
local hub_integration_builder = import 'builders/hub_integration.libsonnet';
local iam_builder = import 'builders/iam.libsonnet';
local network_spokes_builder = import 'builders/network_spokes.libsonnet';
local observability_builder = import 'builders/observability.libsonnet';
local remote_peering_builder = import 'builders/remote_peering.libsonnet';
local hybrid_builder = import 'builders/hybrid_connectivity.libsonnet';
local hybrid_contract = import 'addons/oci-hybrid-connectivity/config.libsonnet';
local security_builder = import 'builders/security.libsonnet';
local extensions = import 'extensions.libsonnet';
local policy_limits = import 'lib/policy_limits.libsonnet';
local platforms = import 'platforms.libsonnet';
local render_context = import 'render_context.libsonnet';
local hub_builders = {
  hub_a: import 'hub/hub_a.libsonnet',
  hub_b: import 'hub/hub_b.libsonnet',
  hub_c: import 'hub/hub_c.libsonnet',
  hub_e: import 'hub/hub_e.libsonnet',
};

// Extension registry: maps extension type names to extension builder functions.
local extension_registry = {
  oke_simple: import 'workload-extensions/oke/simple/oke_simple.libsonnet',
  exacc: import 'workload-extensions/exacc/exacc.libsonnet',
  exacs: import 'workload-extensions/exacs/exacs.libsonnet',
  ocvs: import 'workload-extensions/ocvs/ocvs.libsonnet',
};

function(raw_config, include_platform_flow_logs=false)
  local ctx = render_context.from_raw_config(raw_config);
  local config = ctx.config;
  local n = ctx.n;
  local topo = ctx.topo;
  local realm = ctx.realm_constants;
  local spoke_envs = ctx.spoke_envs;
  local extension_entries = ctx.extension_entries;
  local network_only_platforms = ctx.network_only_platforms;
  local all_vcn_entries = ctx.all_vcn_entries;
  local lb_env_name = ctx.lb_env_name;
  local lb_backends = ctx.lb_backends;
  local create_hub_l7_load_balancer =
    std.length([
      entry
      for entry in extension_entries
      if entry.platform_config.extension.type == 'oke_simple'
    ]) == 0;

  // Hub CIDRs needed for spoke NSG/security list rules
  local hub_vcn_cidr = config.hub.network.vcn;
  local remote_peering_connections =
    if std.objectHas(config, 'remote_peering_connections') then
      config.remote_peering_connections
    else {};
  local remote_peering = remote_peering_builder({
    config: config,
    naming: n,
    connections: remote_peering_connections,
    local_vcn_entries: all_vcn_entries,
    hub_has_spoke_natgw: config.hub.kind == 'hub_e',
  });
  local hybrid = hybrid_builder({
    landing_zone_config: config,
    config: if std.objectHas(config, 'hybrid_connectivity') then config.hybrid_connectivity else hybrid_contract.normalize({}),
    naming: n, local_vcn_entries: all_vcn_entries, hub_kind: config.hub.kind, hub_cidr: config.hub.network.vcn,
  });
  local remote_routing = {
    route_entries: remote_peering.route_entries + hybrid.route_entries,
    network_overlay: remote_peering.network_overlay + hybrid.network_overlay,
  };
  local all_routed_cidr_entries = all_vcn_entries + remote_routing.route_entries;

  // Number categories starting from 1 using the spoke-environment semantic order.
  local spoke_env_indexed = std.mapWithIndex(
    function(i, s) s + { index: i + 1 },
    spoke_envs
  );
  // Build hub with semantic VCN list for NFW policies and example LB backends.
  local hub = hub_builders[config.hub.kind]({
    config: config,
    naming: n,
    hub_config: config.hub,
    vcn_list: [
      { name: entry.name, cidr: entry.vcn }
      for entry in all_vcn_entries
    ],
    create_l7_load_balancer: create_hub_l7_load_balancer,
    lb_backends: lb_backends,
    lb_env_name: lb_env_name,
  });

  local hub_integration = hub_integration_builder({
    config: config,
    naming: n,
    hub: hub,
    all_vcn_entries: all_vcn_entries,
    remote_routing: remote_routing,
  });
  local hub_integration_pre = hub_integration.pre;
  local hub_integration_post = hub_integration.post;

  local spoke_network = network_spokes_builder({
    config: config,
    naming: n,
    topology: topo,
    hub_network: config.hub.network,
    spoke_env_indexed: spoke_env_indexed,
    all_peer_vcn_entries: all_routed_cidr_entries,
    hub_has_spoke_natgw: hub.has_spoke_natgw,
  });

  local network_only_categories = if std.length(network_only_platforms) > 0 then {
    ['%d-%s-platform-%s' % [
      std.length(spoke_env_indexed) + i + 1,
      network_only_platforms[i].scope.scope_name,
      network_only_platforms[i].scope.platform_name,
    ]]:
      platforms.build_network_category({
        config: config,
        platform_entry: network_only_platforms[i],
        naming: n,
        hub_vcn_cidr: hub_vcn_cidr,
        routed_vcn_entries: all_routed_cidr_entries,
        hub_has_spoke_natgw: hub.has_spoke_natgw,
      })
    for i in std.range(0, std.length(network_only_platforms) - 1)
  } else {};

  local extension_state = extensions.resolve({
    config: config,
    bastion: config.bastion,
    extension_registry: extension_registry,
    extension_entries: extension_entries,
    cis_level: config.cis_level,
    naming: n,
    hub_vcn_cidr: hub_vcn_cidr,
    hub_lb_cidr: config.hub.network.subnets.lb,
    routed_vcn_entries: all_routed_cidr_entries,
    hub_has_spoke_natgw: hub.has_spoke_natgw,
  });
  local extension_network = extension_state.network;
  local extension_iam = extension_state.iam;
  local extension_governance = extension_state.governance;
  local extension_security_cis1 = extension_state.security_cis1;
  local extension_security_cis2 = extension_state.security_cis2;
  local extension_observability_cis1 = extension_state.observability_cis1;
  local extension_observability_cis2 = extension_state.observability_cis2;
  local extension_extra = extension_state.extra;
  local assembled_iam = iam_builder(config, n, realm, topo) + extension_iam;
  local checked_iam = policy_limits.validate(assembled_iam, 400);

  // --- Build security, observability, governance ---
  local security = security_builder(config, n, realm, topo);
  local observability = observability_builder(config, n, realm, topo, include_platform_flow_logs);
  local network_base = hub.pre + hub_integration_pre + extension_network + {
    network_configuration+: {
      network_configuration_categories+: spoke_network.categories + network_only_categories,
    },
  };
  local assembled_network =
    if hub.post != null then network_base + hub.post + hub_integration_post
    else network_base;

  // --- Compose output ---
  {
    // Normalized config-mode selector used by landing_zone_multi.jsonnet.
    cis_level: config.cis_level,
    stack_scope: config.stack_scope,

    // Canonical network output: final deployable artifact for all hub types.
    network: assembled_network,

    // Hub C backends: full network config with NLB backend configuration.
    network_backends:
      if std.objectHas(hub, 'backends') then
        assembled_network + hub.backends.build_placeholders()
      else null,

    // IAM output: compartments, groups, identity domains, policies
    iam: checked_iam,

    // Governance output: tag namespaces and definitions
    governance: governance_builder(config, n) + extension_governance,

    // Security outputs: extension-owned prerequisites must be available in the
    // pre phase as well as the final phase. Consumers deploy the pre artifact
    // before extension resources such as OKE clusters and node pools.
    security_cis1_pre: security.cis1_pre + extension_security_cis1,
    security_cis1: security.cis1 + extension_security_cis1,
    security_cis2_pre: security.cis2_pre + extension_security_cis2,
    security_cis2: security.cis2 + extension_security_cis2,

    // Observability outputs: 4 CIS variants. Extension observability is
    // non-logging by contract, so it belongs in pre and final variants.
    observability_cis1_pre: observability.cis1_pre + extension_observability_cis1,
    observability_cis1: observability.cis1 + extension_observability_cis1,
    observability_cis2_pre: observability.cis2_pre + extension_observability_cis2,
    observability_cis2: observability.cis2 + extension_observability_cis2,

    // Config-mode emits optional environment zones separately from the Recipe 01 baseline.
    environment_security_zones()::
      local profiles = [
        {
          realm: config.realm,
          reporting_region: config.region,
          cis_level: config.cis_level,
          environment_name: entry.env_name,
          recipe_compartment_id: n.key_global('CMP', ['SECURITY']),
          target_compartment_id: topo.env_compartment_key(entry),
        }
        for entry in topo.ordered_env_entries()
        if std.member(if std.get(config, 'security_targets') == null then [] else config.security_targets, entry.env_name)
      ];
      if config.stack_scope == 'complete' && std.length(profiles) > 0 then
        (import 'addons/oci-security-zones/combined.libsonnet')(profiles, config)
      else null,

    // Extra outputs from extensions (e.g. oke)
    [if std.length(std.objectFields(extension_extra)) > 0 then 'extra']: extension_extra,
  }
