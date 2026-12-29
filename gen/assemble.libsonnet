// Assemble the domain documents for an already prepared render context.
local combine_environment_zones = import 'addons/oci-security-zones/combined.libsonnet';
local governance_builder = import 'builders/governance.libsonnet';
local iam_builder = import 'builders/iam.libsonnet';
local network_builder = import 'builders/network.libsonnet';
local observability_builder = import 'builders/observability.libsonnet';
local security_builder = import 'builders/security.libsonnet';
local extensions = import 'extensions.libsonnet';
local explicit_flow_logs = import 'lib/explicit_flow_logs.libsonnet';
local policy_limits = import 'lib/policy_limits.libsonnet';

local extension_registry = {
  oke_simple: import 'workload-extensions/oke/simple/oke_simple.libsonnet',
  exacc: import 'workload-extensions/exacc/exacc.libsonnet',
  exacs: import 'workload-extensions/exacs/exacs.libsonnet',
  ocvs: import 'workload-extensions/ocvs/ocvs.libsonnet',
};

function(ctx)
  local config = ctx.config;
  local n = ctx.n;
  local topo = ctx.topo;
  local realm = ctx.realm_constants;
  local networking = network_builder(ctx);
  local contributions = extensions.resolve(
    ctx.extension_resolve_inputs(extension_registry, ctx.extension_entries) + {
      bastion: config.bastion,
      routed_vcn_entries: networking.routed_vcn_entries,
    }
  );
  local network = networking.assemble(contributions.network);
  local security = security_builder(config, n, realm);
  local observability = observability_builder(config, n, realm, topo);
  local zone_profiles = [
    {
      realm: config.realm,
      reporting_region: config.region,
      cis_level: config.cis_level,
      environment_name: entry.env_name,
      recipe_compartment_id: n.key_global('CMP', ['SECURITY']),
      target_compartment_id: topo.env_compartment_key(entry),
    }
    for entry in topo.security_target_env_entries()
  ];
  {
    cis_level: config.cis_level,
    stack_scope: config.stack_scope,
    network: network.network,
    network_backends: network.network_backends,
    iam: policy_limits.validate(iam_builder(config, n, realm, topo) + contributions.iam, 400),
    governance: governance_builder(config, n) + contributions.governance,
    security_cis1: security.cis1 + contributions.security_cis1,
    security_cis2: security.cis2 + contributions.security_cis2,
    [if config.stack_scope == 'complete' && std.length(zone_profiles) > 0 then 'security_zones_environment']:
      combine_environment_zones(zone_profiles, config),
    observability_cis1: explicit_flow_logs(network.network, observability.cis1 + contributions.observability_cis1),
    observability_cis2: explicit_flow_logs(network.network, observability.cis2 + contributions.observability_cis2),
    [if std.length(std.objectFields(contributions.extra)) > 0 then 'extra']: contributions.extra,
  }
