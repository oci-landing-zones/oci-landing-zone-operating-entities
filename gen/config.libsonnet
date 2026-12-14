// gen/config.libsonnet
// Config normalization and subnet policy selection for OCI Landing Zone.
local constants = import 'constants.libsonnet';
local cidrs = import 'lib/cidrs.libsonnet';
local collections = import 'lib/collections.libsonnet';
local subnet_utils = import 'lib/subnets.libsonnet';
local validation = import 'lib/validation.libsonnet';
local cost_governance = import 'lib/cost_governance.libsonnet';
local identity_domain = import 'lib/identity_domain.libsonnet';
local scope_inventory = import 'lib/scope_inventory.libsonnet';
local hub_definitions = import 'hub/definitions.libsonnet';
local hybrid_contract = import 'addons/oci-hybrid-connectivity/config.libsonnet';
local bastion_contract = import 'addons/oci-bastion/config.libsonnet';

{
  local supported_hub_kinds = std.objectFields(hub_definitions),
  local supported_realms = std.objectFields(constants),
  local supported_stack_scopes = ['complete', 'regional'],

  local spoke_subnet_names = ['web', 'app', 'db', 'infra'],

  local required_vcn(network, label) =
    cidrs.validate(
      '%s.vcn' % label,
      validation.required(network, 'vcn', '%s.vcn' % label)
    ),

  local has_prefix(value, prefix) =
    std.substr(value, 0, std.length(prefix)) == prefix,

  local optional_non_empty_string(parent, key, label) =
    if std.objectHas(parent, key) && parent[key] != null then
      assert std.type(parent[key]) == 'string' && parent[key] != '' :
             '%s must be a non-empty string' % label;
      parent[key]
    else null,

  local connection_name_segment(value) = std.strReplace(value, '_', '-'),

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
    ]),

  local normalize_remote_peering_connections(connections, region) =
    local values = validation.object(
      connections,
      'config.remote_peering_connections'
    );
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
        local peer_id = optional_non_empty_string(entry, 'peer_id', '%s.peer_id' % label);
        local peer_region_name =
          if std.objectHas(entry, 'peer_region_name') && entry.peer_region_name != null then
            assert std.type(entry.peer_region_name) == 'string' && entry.peer_region_name != '' :
                   '%s.peer_region_name must be a non-empty string' % label;
            entry.peer_region_name
          else region;
        local peer_tenancy_ocid = optional_non_empty_string(
          entry,
          'peer_tenancy_ocid',
          '%s.peer_tenancy_ocid' % label
        );
        local requestor_group_ocid = optional_non_empty_string(
          entry,
          'requestor_group_ocid',
          '%s.requestor_group_ocid' % label
        );
        assert peer_tenancy_ocid == null || has_prefix(peer_tenancy_ocid, 'ocid1.tenancy') :
               '%s.peer_tenancy_ocid must start with ocid1.tenancy' % label;
        assert requestor_group_ocid == null || has_prefix(requestor_group_ocid, 'ocid1.group') :
               '%s.requestor_group_ocid must start with ocid1.group' % label;
        assert peer_id == null || !has_prefix(peer_id, 'ocid1.') ||
               has_prefix(peer_id, 'ocid1.remotepeeringconnection') :
               '%s.peer_id must reference a remote peering connection OCID or dependency key' % label;
        assert peer_tenancy_ocid != null || requestor_group_ocid == null :
               '%s.peer_tenancy_ocid is required when requestor_group_ocid is provided' % label;
        assert peer_id == null || requestor_group_ocid == null :
               '%s.requestor_group_ocid is only valid on the acceptor, where peer_id is omitted' % label;
        assert peer_id != null || requestor_group_ocid != null || peer_tenancy_ocid == null :
               '%s.requestor_group_ocid is required for a cross-tenancy acceptor' % label;
        {
          name: connection_name,
          remote_cidrs: [
            cidrs.validate('%s.remote_cidrs[%d]' % [label, i], remote_cidrs[i])
            for i in std.range(0, std.length(remote_cidrs) - 1)
          ],
          peer_id: peer_id,
          peer_region_name: peer_region_name,
          peer_tenancy_ocid: peer_tenancy_ocid,
          requestor_group_ocid: requestor_group_ocid,
        }
      for connection_name in std.objectFields(values)
    },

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
    local environments =
      if std.objectHas(config, 'environments') then
        validation.object(config.environments, 'config.environments')
      else {};
    local env_names = std.objectFields(environments);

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
    local dr_region = optional_non_empty_string(config, 'dr_region', 'config.dr_region');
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
    local hub_vcn = required_vcn(hub_network, 'config.hub.network');
    local hub_subnets =
      if std.objectHas(hub_network, 'subnets') then
        subnet_utils.validate_subnet_map(hub_network.subnets, hub_subnet_keys, hub_subnet_label, hub_vcn)
      else subnet_utils.auto_subnets(hub_vcn, hub_model.subnets);
    local remote_peering_connections =
      if std.objectHas(config, 'remote_peering_connections') &&
         config.remote_peering_connections != null then
        normalize_remote_peering_connections(config.remote_peering_connections, region)
      else {};
    local regional_cross_tenancy_connections = [
      name
      for name in std.objectFields(remote_peering_connections)
      if remote_peering_connections[name].peer_tenancy_ocid != null
    ];
    assert stack_scope != 'regional' ||
           std.length(regional_cross_tenancy_connections) == 0 :
           'config.stack_scope regional does not support cross-tenancy remote peering until its IAM policy is owned by a complete stack: %s' %
           regional_cross_tenancy_connections[0];

    local norm_platform(plat, p_name) =
      local extension =
        if std.objectHas(plat, 'extension') then
          local ext = validation.required_object(
            plat,
            'extension',
            'Platform %s.extension' % p_name
          );
          ext {
            type: validation.required(ext, 'type', 'Platform %s.extension.type' % p_name),
            params: validation.required_object(
              ext,
              'params',
              'Platform %s.extension.params' % p_name
            ),
          }
        else null;
      local has_network = std.objectHas(plat, 'network') && plat.network != null;
      assert has_network || extension != null : 'Platform %s.network is required' % p_name;
      local normalized_network =
        if has_network then
          local network = validation.object(plat.network, 'Platform %s.network' % p_name);
          local network_label = 'Platform %s.network' % p_name;
          local platform_vcn = required_vcn(network, network_label);
          {
            network: network {
              vcn: platform_vcn,
              subnets:
                if std.objectHas(network, 'subnets') then
                  if extension != null then network.subnets
                  else subnet_utils.validate_named_subnets(
                    network.subnets,
                    '%s.subnets' % network_label,
                    platform_vcn
                  )
                else if extension != null then null
                else error 'Platform %s requires explicit subnets (no extension to auto-compute from)' % p_name,
            },
          }
        else {};
      plat
      + (if extension != null then { extension: extension } else {})
      + normalized_network;

    local norm_project_network(env_name, raw_network) =
      local project_network = validation.object(
        raw_network,
        'Environment %s.project_network' % env_name
      );
      local network = validation.required_object(
        project_network,
        'network',
        'Environment %s.project_network.network' % env_name
      );
      local network_label = 'Environment %s.project_network.network' % env_name;
      local vcn = required_vcn(network, network_label);
      // Tri-state contract: omitted uses defaults, {} emits none, and a
      // non-empty map is authoritative (no implicit standard subnets).
      local shared_subnets =
        if std.objectHas(network, 'subnets') then
          local raw_subnets = validation.object(network.subnets, '%s.subnets' % network_label);
          if std.length(std.objectFields(raw_subnets)) == 0 then {}
          else subnet_utils.validate_named_subnets(
            raw_subnets,
            '%s.subnets' % network_label,
            vcn
          )
        else subnet_utils.auto_subnets_24(vcn, spoke_subnet_names);
      local routing =
        if std.objectHas(project_network, 'subnet_routing') && project_network.subnet_routing != null then project_network.subnet_routing
        else 'vcn';
      assert routing == 'vcn' || routing == 'hub' :
        'Environment %s.project_network.subnet_routing must be one of: vcn, hub' % env_name;
      assert !(routing == 'hub' && hub_model.direct_drg_routing) :
        'Environment %s.project_network.subnet_routing hub is not supported with %s' % [env_name, hub_kind];
      project_network {
        subnet_routing: routing,
        network+: {
          vcn: vcn,
          subnets: shared_subnets,
        },
      };

    local environment_scopes = {
      [env_name]:
        local env = validation.object(environments[env_name], 'Environment %s' % env_name);
        assert !std.objectHas(env, 'shared_project_network') :
          'Environment %s.shared_project_network is not supported; use project_network' % env_name;
        local raw_project_network =
          if std.objectHas(env, 'project_network') then env.project_network
          else null;
        local normalized_project_network =
          if raw_project_network != null then norm_project_network(env_name, raw_project_network)
          else null;
        local raw_projects =
          if std.objectHas(env, 'projects') then
            validation.object(env.projects, 'Environment %s.projects' % env_name)
          else {};
        local project_names = std.objectFields(raw_projects);
        local projects = {
          [name]: validation.object(raw_projects[name], 'Environment %s.projects.%s' % [env_name, name])
          for name in project_names
        };
        local projects_with_subnets = [
          project_name
          for project_name in project_names
          if std.objectHas(projects[project_name], 'subnets')
        ];
        assert raw_project_network != null || std.length(projects_with_subnets) == 0 :
          'Environment %s.projects.%s.subnets requires project_network' % [
            env_name,
            projects_with_subnets[0],
          ];
        local normalized_env = {
          [key]: env[key]
          for key in std.objectFields(env)
          if key != 'project_network' && key != 'projects'
        } + {
          [if normalized_project_network != null then 'project_network']: normalized_project_network,
          [if std.objectHas(env, 'projects') then 'projects']: {
            [project_name]:
              local project = projects[project_name];
              project + if std.objectHas(project, 'subnets') then {
                subnets: subnet_utils.validate_named_subnets(
                  project.subnets,
                  'Environment %s.projects.%s.subnets' % [env_name, project_name],
                  normalized_project_network.network.vcn
                ),
              } else {}
            for project_name in project_names
          },
          [if std.objectHas(env, 'platforms') then 'platforms']: {
            [p_name]: norm_platform(env.platforms[p_name], p_name)
            for p_name in std.objectFields(env.platforms)
          },
        };
        local scope = scope_inventory.environment(env_name, normalized_env);
        assert scope.vcn == null || cidrs.assert_non_overlapping(
          scope.subnets,
          'Environment %s project network subnets' % env_name
        );
        scope
      for env_name in env_names
    };
    local norm_envs = {
      [name]: environment_scopes[name].config
      for name in env_names
    };
    local norm_shared = if std.objectHas(config, 'shared_platforms') then {
      [p_name]: norm_platform(config.shared_platforms[p_name], p_name)
      for p_name in std.objectFields(config.shared_platforms)
    } else {};
    local shared_platforms = scope_inventory.platforms(norm_shared);
    // Keep input field order for overlap diagnostics. Topology orders the same scopes for rendering.
    local env_vcn_entries = std.flattenArrays([
      local scope = environment_scopes[env_name];
      (if scope.vcn == null then [] else [scope.vcn])
      + [platform.vcn for platform in scope.platforms if platform.vcn != null]
      for env_name in env_names
    ]);
    local shared_vcn_entries = [
      platform.vcn
      for platform in shared_platforms
      if platform.vcn != null
    ];
    local remote_vcn_entries = std.flattenArrays([
      [
        {
          label: 'Remote peering connection %s CIDR %d' % [connection_name, i + 1],
          cidr: remote_peering_connections[connection_name].remote_cidrs[i],
        }
        for i in std.range(
          0,
          std.length(remote_peering_connections[connection_name].remote_cidrs) - 1
        )
      ]
      for connection_name in std.objectFields(remote_peering_connections)
    ]);
    local local_vcn_entries =
      [{ label: 'Hub VCN', cidr: hub_vcn }] + env_vcn_entries + shared_vcn_entries;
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
      environment_scopes: environment_scopes,
      shared_platforms: shared_platforms,
      config: config + {
        [if std.objectHas(config, 'identity_domains') then 'identity_domains']: identity_domains,
        [if std.objectHas(config, 'cost_governance') then 'cost_governance']:
          cost_governance.normalize(config.cost_governance, projects=cost_governance.project_names({ environments: norm_envs })),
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
        environments: norm_envs,
        [if security_target_names != null then 'security_targets']: security_target_names,
        [if std.length(std.objectFields(norm_shared)) > 0 then 'shared_platforms']: norm_shared,
      },
    },
}
