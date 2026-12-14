// gen/config.libsonnet
// Compose normalized config inputs and validate constraints that span domains.
local constants = import 'constants.libsonnet';
local cidrs = import 'lib/cidrs.libsonnet';
local collections = import 'lib/collections.libsonnet';
local subnet_utils = import 'lib/subnets.libsonnet';
local validation = import 'lib/validation.libsonnet';
local cost_governance = import 'lib/cost_governance.libsonnet';
local identity_domain = import 'lib/identity_domain.libsonnet';
local prepare_workloads = import 'config/workload_scopes.libsonnet';
local hub_definitions = import 'hub/definitions.libsonnet';
local rpc_contract = import 'addons/oci-x-rpc/config.libsonnet';
local hybrid_contract = import 'addons/oci-hybrid-connectivity/config.libsonnet';
local bastion_contract = import 'addons/oci-bastion/config.libsonnet';

{
  local supported_hub_kinds = std.objectFields(hub_definitions),
  local supported_realms = std.objectFields(constants),
  local supported_stack_scopes = ['complete', 'regional'],

  normalize(config):: $.prepare(config).config,

  // Returns the normalized config and its addressable environment and platform scopes.
  prepare(config)::
    local hub = validation.required_object(config, 'hub', 'config.hub');
    local identity_domains = identity_domain.normalize(std.get(config, 'identity_domains', {}));
    // Validate the domain settings even when a regional stack skips IAM.
    assert std.objectHas(identity_domains, 'common');
    local hub_kind = validation.required(hub, 'kind', 'config.hub.kind');
    assert std.member(supported_hub_kinds, hub_kind) :
           'config.hub.kind must be one of: %s' % std.join(', ', supported_hub_kinds);
    local hub_model = hub_definitions[hub_kind];
    local hub_network = validation.required_object(hub, 'network', 'config.hub.network');
    local workloads = prepare_workloads(config, hub_kind, hub_model.direct_drg_routing);
    local env_names = std.objectFields(workloads.environment_scopes);

    local security_target_names =
      if std.objectHas(config, 'security_targets') && config.security_targets != null then
        local targets = validation.array(config.security_targets, 'config.security_targets');
        assert collections.all([
          std.member(env_names, env_name)
          for env_name in targets
        ]) :
               'config.security_targets must only reference defined environments: %s' % std.join(', ', [
          env_name
          for env_name in targets
          if !std.member(env_names, env_name)
        ]);
        targets
      else null;

    local has_region = std.objectHas(config, 'region') && config.region != null;
    local has_region_short_name =
      std.objectHas(config, 'region_short_name') && config.region_short_name != null;
    assert has_region == has_region_short_name :
           'config.region and config.region_short_name must either both be provided or both be omitted';
    local region =
      if has_region then config.region
      else 'eu-frankfurt-1';
    local region_short_name =
      if has_region_short_name then config.region_short_name
      else 'fra';
    local dr_region = validation.optional_non_empty_string(config, 'dr_region', 'config.dr_region');
    assert dr_region == null || (
      std.length(std.split(dr_region, '-')) >= 3 &&
      collections.all([
        std.member('abcdefghijklmnopqrstuvwxyz0123456789-', character)
        for character in std.stringChars(dr_region)
      ])
    ) : 'config.dr_region must be an OCI region identifier';
    assert dr_region == null || dr_region != region :
           'config.dr_region must differ from config.region';
    local realm =
      if std.objectHas(config, 'realm') && config.realm != null then config.realm
      else 'oc1';
    assert std.member(supported_realms, realm) :
           'config.realm must be one of: %s' % std.join(', ', supported_realms);

    local raw_cis_level =
      if std.objectHas(config, 'cis_level') && config.cis_level != null then config.cis_level
      else 2;
    assert raw_cis_level == 1 || raw_cis_level == 2 ||
           raw_cis_level == '1' || raw_cis_level == '2' :
           'config.cis_level must be 1 or 2';
    local cis_level =
      if raw_cis_level == 1 || raw_cis_level == '1' then 1
      else 2;
    local stack_scope =
      if std.objectHas(config, 'stack_scope') && config.stack_scope != null then
        config.stack_scope
      else 'complete';
    assert std.member(supported_stack_scopes, stack_scope) :
           'config.stack_scope must be one of: %s' %
           std.join(', ', supported_stack_scopes);

    local notification_emails =
      if std.objectHas(config, 'notification_emails') && config.notification_emails != null then
        local values = validation.allowed_keys(
          validation.object(config.notification_emails, 'config.notification_emails'),
          'config.notification_emails',
          ['default', 'cloudguard', 'iam', 'network', 'security']
        );
        {
          [topic]:
            local recipients = validation.array(
              values[topic], 'config.notification_emails.%s' % topic, require_non_empty=true
            );
            assert collections.all([
              std.type(recipient) == 'string' && recipient != ''
              for recipient in recipients
            ]) : 'config.notification_emails.%s must contain non-empty email strings' % topic;
            recipients
          for topic in std.objectFields(values)
        }
      else null;

    local hub_subnet_keys = [subnet.name for subnet in hub_model.subnets];
    local hub_subnet_label = 'config.hub.network.subnets for %s' % hub_kind;
    local hub_vcn = subnet_utils.required_vcn(hub_network, 'config.hub.network');
    local hub_subnets =
      if std.objectHas(hub_network, 'subnets') then
        subnet_utils.validate_subnet_map(hub_network.subnets, hub_subnet_keys, hub_subnet_label, hub_vcn)
      else subnet_utils.auto_subnets(hub_vcn, hub_model.subnets);
    local remote_peering_connections = rpc_contract.normalize(
      std.get(config, 'remote_peering_connections', inc_hidden=false),
      region
    );
    local regional_cross_tenancy_connections = rpc_contract.cross_tenancy_names(remote_peering_connections);
    assert stack_scope != 'regional' ||
           std.length(regional_cross_tenancy_connections) == 0 :
           'config.stack_scope regional does not support cross-tenancy remote peering until its IAM policy is owned by a complete stack: %s' %
           regional_cross_tenancy_connections[0];

    local remote_vcn_entries = rpc_contract.overlap_entries(remote_peering_connections);
    local local_vcn_entries =
      [{ label: 'Hub VCN', cidr: hub_vcn }] + workloads.vcn_entries;
    local hybrid = hybrid_contract.normalize(if std.objectHas(config, 'hybrid_connectivity') then config.hybrid_connectivity else {});
    local hybrid_cidrs = hybrid_contract.remote_cidrs(hybrid);
    local hybrid_entries = [{ label: 'Hybrid connectivity', cidr: c } for c in hybrid_cidrs];
    assert cidrs.assert_non_overlapping(
      local_vcn_entries,
      'VCN CIDRs'
    );
    assert cidrs.assert_non_overlapping(
      local_vcn_entries + remote_vcn_entries + hybrid_entries,
      'Local and remote routed VCN CIDRs'
    );

    {
      environment_scopes: workloads.environment_scopes,
      shared_platforms: workloads.shared_platforms,
      config: config + workloads.config + {
        [if std.objectHas(config, 'identity_domains') then 'identity_domains']: identity_domains,
        [if std.objectHas(config, 'cost_governance') then 'cost_governance']:
          cost_governance.normalize(config.cost_governance, projects=cost_governance.project_names(workloads.config)),
        bastion: bastion_contract.normalize(if std.objectHas(config, 'bastion') then config.bastion else null),
        [if std.objectHas(config, 'hybrid_connectivity') then 'hybrid_connectivity']: hybrid,
        region: region,
        region_short_name: region_short_name,
        realm: realm,
        cis_level: cis_level,
        stack_scope: stack_scope,
        dr_region: dr_region,
        [if notification_emails != null then 'notification_emails']: notification_emails,
        hub+: hub_model.normalize_options(hub) + {
          network+: { subnets: hub_subnets },
        },
        [if std.length(std.objectFields(remote_peering_connections)) > 0 then 'remote_peering_connections']:
          remote_peering_connections,
        [if security_target_names != null then 'security_targets']: security_target_names,
      },
    },
}
