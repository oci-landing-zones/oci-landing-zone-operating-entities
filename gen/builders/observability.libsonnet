// gen/builders/observability.libsonnet
// Observability builder: alarms, events, notifications, service connectors, and logging.
//
// function(config, n, realm_constants, topo) → { cis1, cis2 }
local cost_tags = import '../lib/cost_tags.libsonnet';

function(config, n, realm_constants, topo)
  local env_entries = topo.ordered_env_entries();
  local networked_env_entries = topo.networked_env_entries();
  local logging_env_entries = [
    entry
    for entry in env_entries
    if std.objectHas(entry.env, 'project_network') || std.any([
      std.get(platform, 'network') != null
      for platform in std.objectValues(std.get(entry.env, 'platforms', {}))
    ])
  ];
  local regional = config.stack_scope == 'regional';
  local security_cmp_key = n.key_global('CMP', ['SECURITY']);
  local shared_network_cmp_key = n.key_global('CMP', ['NETWORK']);
  local tags(environment='shared') = cost_tags.field(config, 'observability', environment);
  local default_tags = cost_tags.field(config, 'observability', field='default_defined_tags');

  local shared_scope = {
    key_segments: [],
    name_segments: [],
    environment: 'shared',
    compartment_id: shared_network_cmp_key,
    security_compartment_id: security_cmp_key,
  };
  local environment_scope(entry) = {
    key_segments: entry.key_segments,
    name_segments: entry.name_segments,
    environment: entry.env_name,
    compartment_id: topo.env_child_compartment_key(entry, 'NETWORK'),
    security_compartment_id: topo.env_child_compartment_key(entry, 'SECURITY'),
  };
  local logging_scopes = [environment_scope(entry) for entry in logging_env_entries] + [shared_scope];

  // --- Event type constants ---
  local network_events = [
    'com.oraclecloud.virtualnetwork.createvcn',
    'com.oraclecloud.virtualnetwork.deletevcn',
    'com.oraclecloud.virtualnetwork.updatevcn',
    'com.oraclecloud.virtualnetwork.createroutetable',
    'com.oraclecloud.virtualnetwork.deleteroutetable',
    'com.oraclecloud.virtualnetwork.updateroutetable',
    'com.oraclecloud.virtualnetwork.changeroutetablecompartment',
    'com.oraclecloud.virtualnetwork.createsecuritylist',
    'com.oraclecloud.virtualnetwork.deletesecuritylist',
    'com.oraclecloud.virtualnetwork.updatesecuritylist',
    'com.oraclecloud.virtualnetwork.changesecuritylistcompartment',
    'com.oraclecloud.virtualnetwork.createnetworksecuritygroup',
    'com.oraclecloud.virtualnetwork.deletenetworksecuritygroup',
    'com.oraclecloud.virtualnetwork.updatenetworksecuritygroup',
    'com.oraclecloud.virtualnetwork.updatenetworksecuritygroupsecurityrules',
    'com.oraclecloud.virtualnetwork.changenetworksecuritygroupcompartment',
    'com.oraclecloud.virtualnetwork.createdrg',
    'com.oraclecloud.virtualnetwork.deletedrg',
    'com.oraclecloud.virtualnetwork.updatedrg',
    'com.oraclecloud.virtualnetwork.createdrgattachment',
    'com.oraclecloud.virtualnetwork.deletedrgattachment',
    'com.oraclecloud.virtualnetwork.updatedrgattachment',
    'com.oraclecloud.virtualnetwork.createinternetgateway',
    'com.oraclecloud.virtualnetwork.deleteinternetgateway',
    'com.oraclecloud.virtualnetwork.updateinternetgateway',
    'com.oraclecloud.virtualnetwork.changeinternetgatewaycompartment',
    'com.oraclecloud.virtualnetwork.createlocalpeeringgateway',
    'com.oraclecloud.virtualnetwork.deletelocalpeeringgateway.end',
    'com.oraclecloud.virtualnetwork.updatelocalpeeringgateway',
    'com.oraclecloud.virtualnetwork.changelocalpeeringgatewaycompartment',
    'com.oraclecloud.natgateway.createnatgateway',
    'com.oraclecloud.natgateway.deletenatgateway',
    'com.oraclecloud.natgateway.updatenatgateway',
    'com.oraclecloud.natgateway.changenatgatewaycompartment',
    'com.oraclecloud.servicegateway.createservicegateway',
    'com.oraclecloud.servicegateway.deleteservicegateway.end',
    'com.oraclecloud.servicegateway.attachserviceid',
    'com.oraclecloud.servicegateway.detachserviceid',
    'com.oraclecloud.servicegateway.updateservicegateway',
    'com.oraclecloud.servicegateway.changeservicegatewaycompartment',
    'com.oraclecloud.virtualnetwork.changepublicipcompartment',
    'com.oraclecloud.virtualnetwork.createpublicip',
    'com.oraclecloud.virtualnetwork.changedhcpoptionscompartment',
  ];

  local security_events = [
    'com.oraclecloud.notification.createsubscription',
    'com.oraclecloud.notification.deletesubscription',
    'com.oraclecloud.notification.getunsubscription',
    'com.oraclecloud.notification.movesubscription',
    'com.oraclecloud.notification.resendsubscriptionconfirmation',
    'com.oraclecloud.notification.updatesubscription',
  ];

  local cloudguard_events = [
    'com.oraclecloud.cloudguard.problemdetected',
    'com.oraclecloud.cloudguard.problemdismissed',
    'com.oraclecloud.cloudguard.problemremediated',
    'com.oraclecloud.cloudguard.announcements',
    'com.oraclecloud.cloudguard.status',
    'com.oraclecloud.cloudguard.problemthresholdreached',
  ];

  local iam_events = [
    'com.oraclecloud.identitycontrolplane.createidentityprovider',
    'com.oraclecloud.identitycontrolplane.deleteidentityprovider',
    'com.oraclecloud.identitycontrolplane.updateidentityprovider',
    'com.oraclecloud.identitycontrolplane.createidpgroupmapping',
    'com.oraclecloud.identitycontrolplane.deleteidpgroupmapping',
    'com.oraclecloud.identitycontrolplane.updateidpgroupmapping',
    'com.oraclecloud.identitycontrolplane.addusertogroup',
    'com.oraclecloud.identitycontrolplane.creategroup',
    'com.oraclecloud.identitycontrolplane.deletegroup',
    'com.oraclecloud.identitycontrolplane.removeuserfromgroup',
    'com.oraclecloud.identitycontrolplane.updategroup',
    'com.oraclecloud.identitycontrolplane.createpolicy',
    'com.oraclecloud.identitycontrolplane.deletepolicy',
    'com.oraclecloud.identitycontrolplane.updatepolicy',
    'com.oraclecloud.identitycontrolplane.createuser',
    'com.oraclecloud.identitycontrolplane.deleteuser',
    'com.oraclecloud.identitycontrolplane.updateuser',
    'com.oraclecloud.identitycontrolplane.updateusercapabilities',
    'com.oraclecloud.identitycontrolplane.updateuserstate',
    'com.oraclecloud.identityControlPlane.UpdateSwiftPassword',
    'com.oraclecloud.identityControlPlane.CreateOrResetPassword',
  ];

  local placeholder_email = 'email.address@example.com';
  local notification_emails =
    if std.objectHas(config, 'notification_emails') && config.notification_emails != null then config.notification_emails else {};
  local topic_recipients(topic) =
    if std.objectHas(notification_emails, topic) then notification_emails[topic]
    else if std.objectHas(notification_emails, 'default') then notification_emails.default
    else [placeholder_email];
  // Alarms use identical segments for their resource keys and display names.
  local shared_network_metric_scope = [shared_scope];
  local security_metric_scope = [shared_scope + { compartment_id: security_cmp_key }];
  local all_network_metric_scopes = shared_network_metric_scope + [environment_scope(entry) for entry in env_entries];
  local service_connector_namespace = 'oci_service_connector_hub';
  // Alarms are created preemptively. A scope does not need to contain a
  // matching resource yet; evaluation starts when the metric stream appears.
  // Warning-severity and NLB backend-readiness alarms are disabled by default.
  local alarm_catalog = [
    // VNIC (oci_vcn)
    { segments: ['VNIC', 'CONNTRACK', 'WARNING'], topic: 'NETWORK', namespace: 'oci_vcn', query: 'VnicConntrackUtilPercent[5m].groupBy(resourceId).max() >= 80', severity: 'WARNING', pending: 'PT10M', default_enabled: false, scopes: all_network_metric_scopes },
    { segments: ['VNIC', 'CONNTRACK', 'CRITICAL'], topic: 'NETWORK', namespace: 'oci_vcn', query: 'VnicConntrackUtilPercent[5m].groupBy(resourceId).max() >= 90', severity: 'CRITICAL', pending: 'PT5M', default_enabled: true, scopes: all_network_metric_scopes },
    { segments: ['VNIC', 'CONNTRACK', 'FULL'], topic: 'NETWORK', namespace: 'oci_vcn', query: 'VnicConntrackIsFull[1m].groupBy(resourceId).max() > 0', severity: 'CRITICAL', pending: 'PT1M', default_enabled: true, scopes: all_network_metric_scopes },
    { segments: ['VNIC', 'INGRESS', 'CONNTRACK', 'DROPS'], topic: 'NETWORK', namespace: 'oci_vcn', query: 'VnicIngressDropsConntrackFull[1m].groupBy(resourceId).sum() > 0', severity: 'CRITICAL', pending: 'PT1M', default_enabled: true, scopes: all_network_metric_scopes },
    { segments: ['VNIC', 'EGRESS', 'CONNTRACK', 'DROPS'], topic: 'NETWORK', namespace: 'oci_vcn', query: 'VnicEgressDropsConntrackFull[1m].groupBy(resourceId).sum() > 0', severity: 'CRITICAL', pending: 'PT1M', default_enabled: true, scopes: all_network_metric_scopes },
    { segments: ['VNIC', 'INGRESS', 'THROTTLE', 'DROPS'], topic: 'NETWORK', namespace: 'oci_vcn', query: 'VnicIngressDropsThrottle[1m].groupBy(resourceId).sum() > 0', severity: 'CRITICAL', pending: 'PT1M', default_enabled: true, scopes: all_network_metric_scopes },
    { segments: ['VNIC', 'EGRESS', 'THROTTLE', 'DROPS'], topic: 'NETWORK', namespace: 'oci_vcn', query: 'VnicEgressDropsThrottle[1m].groupBy(resourceId).sum() > 0', severity: 'CRITICAL', pending: 'PT1M', default_enabled: true, scopes: all_network_metric_scopes },
    { segments: ['VNIC', 'SMARTNIC', 'NETWORK', 'DROPS'], topic: 'NETWORK', namespace: 'oci_vcn', query: 'SmartnicBufferDropsFromNetwork[1m].groupBy(resourceId).sum() > 0', severity: 'CRITICAL', pending: 'PT1M', default_enabled: true, scopes: all_network_metric_scopes },
    { segments: ['VNIC', 'SMARTNIC', 'HOST', 'DROPS'], topic: 'NETWORK', namespace: 'oci_vcn', query: 'SmartnicBufferDropsFromHost[1m].groupBy(resourceId).sum() > 0', severity: 'CRITICAL', pending: 'PT1M', default_enabled: true, scopes: all_network_metric_scopes },
    { segments: ['VNIC', 'EGRESS', 'SECURITY', 'DROPS'], topic: 'NETWORK', namespace: 'oci_vcn', query: 'VnicEgressDropsSecurityList[5m].groupBy(resourceId).sum() > 0', severity: 'WARNING', pending: 'PT5M', default_enabled: false, scopes: all_network_metric_scopes },

    // Load Balancer (oci_lbaas)
    { segments: ['NETWORK', 'LB', 'UNHEALTHY', 'BACKEND'], topic: 'NETWORK', namespace: 'oci_lbaas', query: 'unhealthyBackendServers[1m]{lbComponent = "backendSet"}.max() > 0', severity: 'CRITICAL', pending: 'PT2M', default_enabled: true, scopes: shared_network_metric_scope },
    { segments: ['NETWORK', 'LB', 'BACKEND', 'TIMEOUT'], topic: 'NETWORK', namespace: 'oci_lbaas', query: 'backendTimeouts[1m]{lbComponent = "backendSet"}.sum() > 0', severity: 'CRITICAL', pending: 'PT2M', default_enabled: true, scopes: shared_network_metric_scope },

    // Network Load Balancer (oci_nlb)
    { segments: ['NETWORK', 'NLB', 'UNHEALTHY', 'BACKEND'], topic: 'NETWORK', namespace: 'oci_nlb', query: 'UnhealthyBackendsPerNlb[1m].groupBy(resourceId).max() > 0', severity: 'CRITICAL', pending: 'PT2M', default_enabled: false, scopes: shared_network_metric_scope },
    { segments: ['NETWORK', 'NLB', 'NO', 'HEALTHY', 'BACKENDS'], topic: 'NETWORK', namespace: 'oci_nlb', query: 'HealthyBackendsPerNlb[1m].groupBy(resourceId).min() < 1', severity: 'CRITICAL', pending: 'PT2M', default_enabled: false, scopes: shared_network_metric_scope },
    { segments: ['NETWORK', 'NLB', 'INGRESS', 'SECURITY', 'DROPS'], topic: 'NETWORK', namespace: 'oci_nlb', query: 'IngressPacketsDroppedBySL[1m].groupBy(resourceId).sum() > 0', severity: 'WARNING', pending: 'PT2M', default_enabled: false, scopes: shared_network_metric_scope },
    { segments: ['NETWORK', 'NLB', 'EGRESS', 'SECURITY', 'DROPS'], topic: 'NETWORK', namespace: 'oci_nlb', query: 'EgressPacketsDroppedBySL[1m].groupBy(resourceId).sum() > 0', severity: 'WARNING', pending: 'PT2M', default_enabled: false, scopes: shared_network_metric_scope },

    // Compute accessibility and infrastructure health
    { segments: ['COMPUTE', 'VM', 'UNRESPONSIVE'], topic: 'SECURITY', namespace: 'oci_compute_instance_health', query: 'instance_accessibility_status[1m].groupBy(resourceId).max() > 0', severity: 'CRITICAL', pending: 'PT2M', default_enabled: true, scopes: shared_network_metric_scope },
    { segments: ['COMPUTE', 'FILE', 'SYSTEM', 'ANOMALY'], topic: 'SECURITY', namespace: 'oci_compute_instance_health', query: 'InstanceFileSystemStatus[5m].groupBy(resourceId).max() > 0', severity: 'CRITICAL', pending: 'PT1M', default_enabled: true, scopes: shared_network_metric_scope },
    { segments: ['COMPUTE', 'INFRASTRUCTURE', 'ISSUE'], topic: 'SECURITY', namespace: 'oci_compute_infrastructure_health', query: 'instance_status[1m].groupBy(resourceId).max() > 0', severity: 'CRITICAL', pending: 'PT2M', default_enabled: true, scopes: shared_network_metric_scope },
    { segments: ['COMPUTE', 'BARE', 'METAL', 'DEFECT'], topic: 'SECURITY', namespace: 'oci_compute_infrastructure_health', query: 'health_status[1m].groupBy(resourceId).max() > 0', severity: 'CRITICAL', pending: 'PT1M', default_enabled: true, scopes: shared_network_metric_scope },
    { segments: ['COMPUTE', 'MAINTENANCE', 'SCHEDULED'], topic: 'SECURITY', namespace: 'oci_compute_infrastructure_health', query: 'maintenance_status[5m].groupBy(resourceId).max() > 0', severity: 'WARNING', pending: 'PT1M', default_enabled: false, scopes: shared_network_metric_scope },

    // Compute utilization (oci_computeagent)
    { segments: ['COMPUTE', 'CPU', 'WARNING'], topic: 'SECURITY', namespace: 'oci_computeagent', query: 'CpuUtilization[5m].groupBy(resourceId).mean() >= 75', severity: 'WARNING', pending: 'PT10M', default_enabled: false, scopes: shared_network_metric_scope },
    { segments: ['COMPUTE', 'CPU', 'CRITICAL'], topic: 'SECURITY', namespace: 'oci_computeagent', query: 'CpuUtilization[5m].groupBy(resourceId).mean() >= 90', severity: 'CRITICAL', pending: 'PT5M', default_enabled: true, scopes: shared_network_metric_scope },
    { segments: ['COMPUTE', 'MEMORY', 'WARNING'], topic: 'SECURITY', namespace: 'oci_computeagent', query: 'MemoryUtilization[5m].groupBy(resourceId).mean() >= 75', severity: 'WARNING', pending: 'PT10M', default_enabled: false, scopes: shared_network_metric_scope },
    { segments: ['COMPUTE', 'MEMORY', 'CRITICAL'], topic: 'SECURITY', namespace: 'oci_computeagent', query: 'MemoryUtilization[5m].groupBy(resourceId).mean() >= 90', severity: 'CRITICAL', pending: 'PT5M', default_enabled: true, scopes: shared_network_metric_scope },

    // Block Volume (oci_blockstore)
    { segments: ['BLOCK', 'VOLUME', 'THROTTLED', 'IO'], topic: 'SECURITY', namespace: 'oci_blockstore', query: 'VolumeThrottledIOs[1m].groupBy(resourceId).sum() > 0', severity: 'CRITICAL', pending: 'PT1M', default_enabled: true, scopes: shared_network_metric_scope },

    // Shared observability services
    { segments: ['NOTIFICATION', 'DELIVERY', 'FAILED'], topic: 'SECURITY', namespace: 'oci_notification', query: 'FailedMessagesCount[5m].groupBy(resourceId).sum() > 0', severity: 'CRITICAL', pending: 'PT1M', default_enabled: true, scopes: security_metric_scope },
    { segments: ['EVENT', 'DELIVERY', 'FAILED'], topic: 'SECURITY', namespace: 'oci_cloudevents', query: 'DeliveryFailedEvents[1m].groupBy(resourceId).sum() > 0', severity: 'CRITICAL', pending: 'PT1M', default_enabled: true, scopes: security_metric_scope },
    { segments: ['AUDIT', 'CONNECTOR', 'INTERNAL', 'ERRORS'], topic: 'SECURITY', namespace: service_connector_namespace, query: 'ServiceConnectorHubErrors[5m].groupBy(connectorId).sum() > 0', severity: 'CRITICAL', pending: 'PT15M', default_enabled: true, scopes: security_metric_scope },
    { segments: ['AUDIT', 'CONNECTOR', 'SOURCE', 'ERRORS'], topic: 'SECURITY', namespace: service_connector_namespace, query: 'ErrorsAtSource[15m].groupBy(errorCode,connectorId).min() > 0', severity: 'WARNING', pending: 'PT30M', default_enabled: false, scopes: security_metric_scope },
    { segments: ['AUDIT', 'CONNECTOR', 'TARGET', 'ERRORS'], topic: 'SECURITY', namespace: service_connector_namespace, query: 'ErrorsAtTarget[15m].groupBy(errorCode,connectorId).min() > 0', severity: 'CRITICAL', pending: 'PT30M', default_enabled: true, scopes: security_metric_scope },
    { segments: ['AUDIT', 'CONNECTOR', 'STALE'], topic: 'SECURITY', namespace: service_connector_namespace, query: 'DataFreshness[1h].groupBy(connectorId).mean() > 43200000', severity: 'CRITICAL', pending: 'PT30M', default_enabled: true, scopes: security_metric_scope },
  ];

  local catalog_alarms = {
    [n.key_global('AL', scope.key_segments + spec.segments)]: {
      compartment_id: security_cmp_key,
      display_name: n.display_global('al', scope.name_segments + spec.segments),
      destination_topic_ids: [n.key_global('NOTT', [spec.topic])],
      is_enabled: spec.default_enabled,
      supplied_alarm: {
        message_format: 'PRETTY_JSON',
        metric_compartment_id: scope.compartment_id,
        namespace: spec.namespace,
        pending_duration: spec.pending,
        query: spec.query,
        severity: spec.severity,
      },
    } + tags(scope.environment)
    for spec in alarm_catalog
    if !regional || spec.namespace != service_connector_namespace
    for scope in spec.scopes
  };

  local topic_key(topic) = n.key_global('NOTT', [topic]);
  local topic_descriptions = {
    NETWORK: 'Topic for network related notifications.',
    SECURITY: 'Topic for notifications.',
  } + (if regional then {} else {
    CLOUDGUARD: 'Topic for Cloud Guard related notifications.',
    IAM: 'Topic for IAM related notifications.',
  });
  local event_rule(topic, events, name_segments, compartment_id=null, environment='shared') = {
    [if compartment_id != null then 'compartment_id']: compartment_id,
    destination_topic_ids: [topic_key(topic)],
    event_display_name: n.display_global('rul', name_segments),
    supplied_events: events,
  } + tags(environment);
  // Security events apply to every environment. Network events apply to shared
  // services and project networks, while logging also covers platform networks.
  local scoped_event_rules(topic, events, shared_compartment, entries) = std.foldl(
    function(rules, entry)
      rules + {
        [n.key_global('RUL', entry.key_segments + ['NOTIFY', topic])]: event_rule(
          topic,
          events,
          entry.name_segments + ['notify', topic],
          compartment_id=topo.env_child_compartment_key(entry, topic),
          environment=entry.env_name
        ),
      },
    entries,
    {
      [n.key_global('RUL', ['NOTIFY', topic])]: event_rule(topic, events, ['notify', topic], compartment_id=shared_compartment),
    }
  );

  local log_group_segments(scope) = scope.key_segments + ['VCN', 'FLOW'];
  local logging = {
    default_compartment_id: security_cmp_key,
    flow_logs: std.foldl(
      function(logs, scope)
        logs + {
          [n.key_global('LOG', scope.key_segments + [resource_type, 'FLOW'])]: {
            log_group_id: n.key_global('LGRP', log_group_segments(scope)),
            target_compartment_ids: [scope.compartment_id],
            target_resource_type: resource_type,
          } + tags(scope.environment)
          for resource_type in ['subnet', 'vcn']
        },
      logging_scopes,
      {}
    ),
    log_groups: std.foldl(
      function(groups, scope)
        groups + {
          [n.key_global('LGRP', log_group_segments(scope))]: {
            name: n.display_global('lgrp', scope.name_segments + ['vcn', 'flow']),
            compartment_id: scope.security_compartment_id,
          } + tags(scope.environment),
        },
      logging_scopes,
      {}
    ),
  } + default_tags;

  local service_connectors(cis_level) =
    local segments = ['SERVICE', 'CONNECTOR'];
    local bucket_key = if regional then n.key('BKT', segments) else n.key_global('BKT', segments);
    local bucket_name = if regional then n.display('bkt', segments) else n.display_global('bkt', segments);
    {
      default_compartment_id: security_cmp_key,
      buckets: {
        [bucket_key]: {
          name: bucket_name,
          compartment_id: security_cmp_key,
          cis_level: std.toString(cis_level),
          [if cis_level == 2 then 'kms_key_id']: n.key_global('KEY', ['SHARED', 'OSS', 'AUDIT', 'BKT']),
        } + tags(),
      },
      service_connectors: if regional then {} else {
        [n.key_global('SCH', ['MONITOR'])]: {
          display_name: n.display_global('sch', ['monitor']),
          policy: {
            name: 'service-connector-audit-policy',
            description: 'IAM policy for letting Service Connector to push data to target resource.',
            compartment_id: security_cmp_key,
          },
          source: {
            kind: 'logging',
            audit_logs: [{ cmp_id: 'ALL' }],
          },
          target: {
            bucket_name: bucket_name,
            bucket_object_name_prefix: 'sch',
            kind: 'objectstorage',
          },
        } + tags(),
      },
    } + default_tags;

  local build(cis_level) = {
    alarms_configuration: {
      default_compartment_id: security_cmp_key,
      alarms: catalog_alarms,
    } + default_tags,
    events_configuration: {
      default_compartment_id: 'CMP-LANDINGZONE-KEY',
      event_rules: scoped_event_rules('SECURITY', security_events, security_cmp_key, env_entries) +
                   scoped_event_rules('NETWORK', network_events, shared_network_cmp_key, networked_env_entries),
    } + default_tags,
    [if !regional then 'home_region_events_configuration']: {
      default_compartment_id: 'TENANCY-ROOT',
      event_rules: {
        [n.key_global('RUL', ['CLOUDGUARD'])]: event_rule('CLOUDGUARD', cloudguard_events, ['notify-on-cloudguard-changes']),
        [n.key_global('RUL', ['IAM'])]: event_rule('IAM', iam_events, ['notify-on-iam-changes']),
      },
    } + default_tags,
    notifications_configuration: {
      default_compartment_id: security_cmp_key,
      topics: {
        [topic_key(topic)]: {
          name: n.display_global('nott', [topic]),
          description: topic_descriptions[topic],
          compartment_id: security_cmp_key,
          subscriptions: [{ protocol: 'EMAIL', values: topic_recipients(std.asciiLower(topic)) }],
        } + tags()
        for topic in std.objectFields(topic_descriptions)
      },
    } + default_tags,
    service_connectors_configuration: service_connectors(cis_level),
    logging_configuration: logging,
  };

  {
    cis1: build(1),
    cis2: build(2),
  }
