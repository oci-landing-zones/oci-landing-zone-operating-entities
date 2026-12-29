local cost_tags = import '../../lib/cost_tags.libsonnet';
local exadb_events = import './events.libsonnet';

{
  render(inputs)::
    local tags(environment, project='notapplicable') = cost_tags.field(inputs.config, 'observability', environment, project);
    local product = inputs.product;
    local n = inputs.naming;
    local descriptions = inputs.descriptions;
    local scope = inputs.scope;
    local scope_config =
      if std.objectHas(inputs, 'scope_config') then inputs.scope_config
      else {};
    local model = inputs.model;
    local notification = inputs.notification;
    local components =
      if std.objectHas(inputs, 'components') then inputs.components
      else { infrastructure: true, database: true };
    local product_upper = std.asciiUpper(product.code);
    local subscriptions(email_key, environment=null) = [{ protocol: 'EMAIL', values: notification.topic_emails(email_key, environment) }];

    local env_scope(env_name) = model.environment_scope(env_name);
    local shared_infra_topic_key = n.key_global('NOTT', [product_upper, 'SHARED', 'INFRA', 'WORKLOADS']);
    local db_topic_key = n.key_global('NOTT', [product_upper, 'DB', 'WORKLOADS']);
    local env_topic_key(env_name) = n.key_global(
      'NOTT',
      env_scope(env_name).key_segments + [product_upper, 'PROJECTS']
    );
    local split_environment_topics = notification.split_environment_topics;
    local env_workload_topic_key(env_name, workload) = n.key_global(
      'NOTT', env_scope(env_name).key_segments + [product_upper, workload, 'WORKLOADS']
    );
    local has_environment_platform_topic =
      scope.scope_type == 'environment' &&
      (split_environment_topics ||
       (std.objectHas(scope_config, 'extension_entry_uses_publication_components') &&
        scope_config.extension_entry_uses_publication_components)) &&
      (components.infrastructure || components.database);
    local project_environment_names = [
      env_name
      for env_name in std.objectFields(model.by_environment)
      if std.length(model.by_environment[env_name]) > 0
    ];
    local topic_environment_names =
      if has_environment_platform_topic && !split_environment_topics &&
         !std.member(project_environment_names, model.scope_key) then
        project_environment_names + [model.scope_key]
      else project_environment_names;
    local project_topics = {
      [env_topic_key(env_name)]: tags(env_scope(env_name).scope_name) + {
        name: n.display_global('nott', env_scope(env_name).name_segments + [product.code, 'projects']),
        description: descriptions.project_topic(env_scope(env_name)),
        compartment_id: n.key_global('CMP', env_scope(env_name).key_segments + ['SECURITY']),
        subscriptions: subscriptions('projects', env_name),
      }
      for env_name in topic_environment_names
    };

    local topics =
      (if scope.scope_type == 'shared' then
        (if components.database then {
        [db_topic_key]: tags(scope.scope_name) + {
          name: n.display_global('nott', [product.code, 'db', 'workloads']),
          description: descriptions.shared_db_topic,
          compartment_id: n.key_global('CMP', ['SECURITY']),
          subscriptions: subscriptions('db_workloads'),
        },
        } else {}) +
        (if components.infrastructure then {
        [shared_infra_topic_key]: tags(scope.scope_name) + {
          name: n.display_global('nott', [product.code, 'infra', 'workloads']),
          description: descriptions.shared_infra_topic,
          compartment_id: n.key_global('CMP', ['SECURITY']),
          subscriptions: subscriptions('infra_workloads'),
        },
        } else {})
      else {}) + project_topics +
      (if has_environment_platform_topic && split_environment_topics then
        local env_name = model.scope_key;
        local compartment = n.key_global('CMP', env_scope(env_name).key_segments + ['SECURITY']);
        {
          [env_workload_topic_key(env_name, 'INFRA')]: tags(env_scope(env_name).scope_name) + {
            name: n.display_global('nott', env_scope(env_name).name_segments + [product.code, 'infra', 'workloads']),
            description: '%s infrastructure and VMC notifications.' % env_scope(env_name).scope_long_title,
            compartment_id: compartment,
            subscriptions: subscriptions('environment_infra', env_name),
          },
          [env_workload_topic_key(env_name, 'DB')]: tags(env_scope(env_name).scope_name) + {
            name: n.display_global('nott', env_scope(env_name).name_segments + [product.code, 'db', 'workloads']),
            description: '%s database workload notifications.' % env_scope(env_name).scope_long_title,
            compartment_id: compartment,
            subscriptions: subscriptions('environment_db', env_name),
          },
        }
      else {});

    local event_catalog = exadb_events.catalog(product);
    local shared_operator_rule_segments =
      if product.code == 'exacc' then ['NOTIFICATION', 'OPERATOR', 'ACCESS', 'CONTROL']
      else ['NOTIFICATION', product_upper, 'OPERATOR', 'ACCESS', 'CONTROL'];
    local project_rule_segments(env_name, project_name, project_count) =
      local scope = env_scope(env_name);
      local base =
        if product.code == 'exacc' then scope.key_segments + ['NOTIFICATION', 'PROJECTS']
        else scope.key_segments + [product_upper, 'NOTIFICATION', 'PROJECTS'];
      if project_count == 1 then base else base + [project_name];
    local project_display_segments(env_name, project_name, project_count) =
      local scope = env_scope(env_name);
      if project_count == 1 then
        scope.name_segments + ['notify-on-notifications']
      else
        scope.name_segments + ['notify-on-notifications', project_name];
    local project_event_rules_for_env(env_name) =
      local project_names = model.by_environment[env_name];
      local scope = env_scope(env_name);
      {
        [n.key_global('RUL', project_rule_segments(env_name, project_name, std.length(project_names)))]: tags(scope.scope_name, project_name) + {
          compartment_id: inputs.project_db_key(scope, project_name),
          destination_topic_ids: [env_topic_key(env_name)],
          event_display_name:
            n.display_global('rul', project_display_segments(env_name, project_name, std.length(project_names))),
          supplied_events: event_catalog.db,
        }
        for project_name in project_names
      };
    local all_project_event_rules = std.foldl(
      function(acc, env_name) acc + project_event_rules_for_env(env_name),
      project_environment_names,
      {}
    );

    local event_rules =
      if scope.scope_type == 'shared' then
        (if components.infrastructure then {
        [n.key_global('RUL', shared_operator_rule_segments)]: tags(scope.scope_name) + {
          compartment_id: n.key_global('CMP', ['SECURITY']),
          destination_topic_ids: [shared_infra_topic_key],
          event_display_name: n.display_global('rul', ['notify-on-opctl-events']),
          supplied_events: event_catalog.operator,
        },
        [n.key_global('RUL', ['NOTIFICATION', 'PLATFORM', product_upper, 'INFRA'])]: tags(scope.scope_name) + {
          compartment_id: inputs.infra_key,
          destination_topic_ids: [shared_infra_topic_key],
          event_display_name: n.display_global('rul', ['notify-on-%s-infra-events' % product.code]),
          supplied_events: event_catalog.infra,
        },
        } else {}) +
        (if components.database then {
        [n.key_global('RUL', ['NOTIFICATION', 'PLATFORM', product_upper, 'DB'])]: tags(scope.scope_name) + {
          compartment_id: inputs.db_key,
          destination_topic_ids: [db_topic_key],
          event_display_name: n.display_global('rul', ['notify-on-%s-db-events' % product.code]),
          supplied_events: event_catalog.db,
        },
        [n.key_global('RUL', ['NOTIFICATION', 'PLATFORM', product_upper, 'VMC'])]: tags(scope.scope_name) + {
          compartment_id: inputs.db_key,
          destination_topic_ids: [if components.infrastructure then shared_infra_topic_key else db_topic_key],
          event_display_name: n.display_global('rul', ['notify-on-%s-vmc-events' % product.code]),
          supplied_events: event_catalog.vmc,
        },
        } else {}) + all_project_event_rules
      else
        if !has_environment_platform_topic then
          if std.objectHas(model.by_environment, model.scope_key) then
            project_event_rules_for_env(model.scope_key)
          else {}
        else
        local env_topic = env_topic_key(model.scope_key);
        local infra_topic = if split_environment_topics then env_workload_topic_key(model.scope_key, 'INFRA') else env_topic;
        local db_topic = if split_environment_topics then env_workload_topic_key(model.scope_key, 'DB') else env_topic;
        (if components.infrastructure then {
        [n.key_global('RUL', scope.key_segments + ['NOTIFICATION', 'PLATFORM', product_upper, 'INFRA'])]: tags(scope.scope_name) + {
          compartment_id: inputs.infra_key,
          destination_topic_ids: [infra_topic],
          event_display_name: n.display_global('rul', scope.name_segments + ['notify-on-%s-infra-events' % product.code]),
          supplied_events: event_catalog.infra,
        },
        } else {}) +
        (if components.database then {
        [n.key_global('RUL', scope.key_segments + ['NOTIFICATION', 'PLATFORM', product_upper, 'DB'])]: tags(scope.scope_name) + {
          compartment_id: inputs.db_key,
          destination_topic_ids: [db_topic],
          event_display_name: n.display_global('rul', scope.name_segments + ['notify-on-%s-db-events' % product.code]),
          supplied_events: event_catalog.db,
        },
        [n.key_global('RUL', scope.key_segments + ['NOTIFICATION', 'PLATFORM', product_upper, 'VMC'])]: tags(scope.scope_name) + {
          compartment_id: inputs.db_key,
          destination_topic_ids: [infra_topic],
          event_display_name: n.display_global('rul', scope.name_segments + ['notify-on-%s-vmc-events' % product.code]),
          supplied_events: event_catalog.vmc,
        },
        } else {}) +
        if std.objectHas(model.by_environment, model.scope_key) then
          project_event_rules_for_env(model.scope_key)
        else {};

    local alarm(scope_segments, key_segments, display_segments, topic_key, namespace, query, severity='CRITICAL') = {
      [n.key_global('AL', scope_segments + key_segments)]: tags(scope.scope_name) + {
        display_name: n.display_global('al', display_segments),
        compartment_id: inputs.db_key,
        destination_topic_ids: [topic_key],
        is_enabled: 'false',
        supplied_alarm: {
          message_format: 'PRETTY_JSON',
          namespace: namespace,
          pending_duration: 'PT5M',
          query: query,
          severity: severity,
        },
      },
    };
    local alarms =
      if components.database && (scope.scope_type == 'shared' || has_environment_platform_topic) then
        local platform_segments =
          if product.code == 'exacs' && scope.platform_name != product.code &&
             std.get(scope_config, 'extension_has_platform_peers', false) then
            ['platform', scope.platform_name]
          else [];
        local scope_segments =
          (if scope.scope_type == 'shared' then [] else scope.key_segments) +
          (if product.code == 'exacs' then [product_upper] else []) + platform_segments;
        local display_prefix =
          (if scope.scope_type == 'shared' then [] else scope.name_segments) + platform_segments;
        local db_alarm_topic =
          if scope.scope_type == 'shared' then db_topic_key
          else if split_environment_topics then env_workload_topic_key(model.scope_key, 'DB')
          else env_topic_key(model.scope_key);
        local infra_alarm_topic =
          if scope.scope_type == 'shared' then
            if components.infrastructure then shared_infra_topic_key else db_topic_key
          else if split_environment_topics then env_workload_topic_key(model.scope_key, 'INFRA')
          else env_topic_key(model.scope_key);
        alarm(scope_segments, ['CPUUTIL'], display_prefix + ['db', 'cpuutil'], db_alarm_topic, 'oci_database', 'CpuUtilization[1m].mean() >= 90') +
        alarm(scope_segments, ['STORAGEUTIL'], display_prefix + ['db', 'storageutil'], db_alarm_topic, 'oci_database', 'StorageUtilization[1m].mean() >= 90') +
        alarm(scope_segments, ['DB', 'CLUSTER', 'CPUUTIL'], display_prefix + ['vmc', 'cpuutil'], infra_alarm_topic, 'oci_database_cluster', 'CpuUtilization[1m].mean() >= 90') +
        alarm(scope_segments, ['DB', 'CLUSTER', 'DISKUTIL'], display_prefix + ['vmc', 'dgutil'], infra_alarm_topic, 'oci_database_cluster', 'ASMDiskgroupUtilization[1m].mean() >= 90') +
        alarm(scope_segments, ['DB', 'CLUSTER', 'FSUTIL'], display_prefix + ['vmc', 'fsutil'], db_alarm_topic, 'oci_database_cluster', 'FilesystemUtilization[1m].mean() >= 90') +
        alarm(scope_segments, ['DB', 'CLUSTER', 'MEMUTIL'], display_prefix + ['vmc', 'memutil'], infra_alarm_topic, 'oci_database_cluster', 'MemoryUtilization[1m].mean() >= 80') +
        alarm(scope_segments, ['DB', 'CLUSTER', 'SWAPUTIL'], display_prefix + ['vmc', 'swaputil'], infra_alarm_topic, 'oci_database_cluster', 'SwapUtilization[1m].mean() >= 75')
      else {};

    {
      alarms: alarms,
      event_rules: event_rules,
      topics: topics,
    },
}
