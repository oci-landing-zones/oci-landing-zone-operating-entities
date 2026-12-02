// gen/builders/observability.libsonnet
// Observability builder: alarms, events, notifications, service connectors, and logging.
//
// Generates the same structures as:
//   blueprints/one-oe/runtime/one-stack/oneoe_observability_cis1_pre.json
//   blueprints/one-oe/runtime/one-stack/oneoe_observability_cis1.json
//   blueprints/one-oe/runtime/one-stack/oneoe_observability_cis2_pre.json
//   blueprints/one-oe/runtime/one-stack/oneoe_observability_cis2.json
//
// function(config, n, realm_constants, topo) → { cis1_pre, cis1, cis2_pre, cis2 }
local cost_tags = import '../lib/cost_tags.libsonnet';

function(config, n, realm_constants, topo, include_platform_flow_logs=false)
  local env_entries = topo.ordered_env_entries();
  local networked_env_entries = topo.networked_env_entries();
  local logging_env_entries = if !include_platform_flow_logs then networked_env_entries else [
    entry
    for entry in env_entries
    if std.objectHas(entry.env, 'project_network') || std.any([
      std.get(platform, 'network') != null
      for platform in std.objectValues(std.get(entry.env, 'platforms', {}))
    ])
  ];
  local security_cmp_key = n.key_global('CMP', ['SECURITY']);
  local shared_network_cmp_key = n.key_global('CMP', ['NETWORK']);
  local tags(environment='shared') = cost_tags.field(config, 'observability', environment);
  local default_tags = cost_tags.field(config, 'observability', field='default_defined_tags');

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

  local cloud_guard_enabled = std.get(config, 'enable_cloud_guard', true);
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
  local notification_topic(name_segments, description, topic) = {
    name: n.display_global('nott', name_segments),
    description: description,
    compartment_id: security_cmp_key,
    subscriptions: [{ protocol: 'EMAIL', values: topic_recipients(topic) }],
  } + tags();

  // Concrete operational alarms. Parameterized "disabled candidate" alarms are
  // deliberately omitted: their placeholder thresholds are not valid MQL and
  // must be chosen by the deployer before an alarm can be created.
  local all_network_metric_scopes = [{
    key_segments: [],
    name_segments: [],
    environment: 'shared',
    metric_compartment_id: shared_network_cmp_key,
  }] + [
    {
      key_segments: entry.key_segments,
      name_segments: entry.name_segments,
      environment: entry.env_name,
      metric_compartment_id: topo.env_child_compartment_key(entry, 'NETWORK'),
    }
    for entry in env_entries
  ];
  local shared_network_metric_scope = [{
    key_segments: [],
    name_segments: [],
    environment: 'shared',
    metric_compartment_id: shared_network_cmp_key,
  }];
  local security_metric_scope = [{
    key_segments: [],
    name_segments: [],
    environment: 'shared',
    metric_compartment_id: security_cmp_key,
  }];
  // Alarms are created preemptively. A scope does not need to contain a
  // matching resource yet; evaluation starts when the metric stream appears.
  // Warning-severity and NLB backend-readiness alarms are disabled by default.
  local alarm_catalog = [
    // VNIC (oci_vcn)
    { key: ['VNIC', 'CONNTRACK', 'WARNING'], name: ['vnic', 'conntrack', 'warning'], topic: 'NETWORK', namespace: 'oci_vcn', query: 'VnicConntrackUtilPercent[5m].groupBy(resourceId).max() >= 80', severity: 'WARNING', pending: 'PT10M', default_enabled: false, scopes: all_network_metric_scopes },
    { key: ['VNIC', 'CONNTRACK', 'CRITICAL'], name: ['vnic', 'conntrack', 'critical'], topic: 'NETWORK', namespace: 'oci_vcn', query: 'VnicConntrackUtilPercent[5m].groupBy(resourceId).max() >= 90', severity: 'CRITICAL', pending: 'PT5M', default_enabled: true, scopes: all_network_metric_scopes },
    { key: ['VNIC', 'CONNTRACK', 'FULL'], name: ['vnic', 'conntrack', 'full'], topic: 'NETWORK', namespace: 'oci_vcn', query: 'VnicConntrackIsFull[1m].groupBy(resourceId).max() > 0', severity: 'CRITICAL', pending: 'PT1M', default_enabled: true, scopes: all_network_metric_scopes },
    { key: ['VNIC', 'INGRESS', 'CONNTRACK', 'DROPS'], name: ['vnic', 'ingress', 'conntrack', 'drops'], topic: 'NETWORK', namespace: 'oci_vcn', query: 'VnicIngressDropsConntrackFull[1m].groupBy(resourceId).sum() > 0', severity: 'CRITICAL', pending: 'PT1M', default_enabled: true, scopes: all_network_metric_scopes },
    { key: ['VNIC', 'EGRESS', 'CONNTRACK', 'DROPS'], name: ['vnic', 'egress', 'conntrack', 'drops'], topic: 'NETWORK', namespace: 'oci_vcn', query: 'VnicEgressDropsConntrackFull[1m].groupBy(resourceId).sum() > 0', severity: 'CRITICAL', pending: 'PT1M', default_enabled: true, scopes: all_network_metric_scopes },
    { key: ['VNIC', 'INGRESS', 'THROTTLE', 'DROPS'], name: ['vnic', 'ingress', 'throttle', 'drops'], topic: 'NETWORK', namespace: 'oci_vcn', query: 'VnicIngressDropsThrottle[1m].groupBy(resourceId).sum() > 0', severity: 'CRITICAL', pending: 'PT1M', default_enabled: true, scopes: all_network_metric_scopes },
    { key: ['VNIC', 'EGRESS', 'THROTTLE', 'DROPS'], name: ['vnic', 'egress', 'throttle', 'drops'], topic: 'NETWORK', namespace: 'oci_vcn', query: 'VnicEgressDropsThrottle[1m].groupBy(resourceId).sum() > 0', severity: 'CRITICAL', pending: 'PT1M', default_enabled: true, scopes: all_network_metric_scopes },
    { key: ['VNIC', 'SMARTNIC', 'NETWORK', 'DROPS'], name: ['vnic', 'smartnic', 'network', 'drops'], topic: 'NETWORK', namespace: 'oci_vcn', query: 'SmartnicBufferDropsFromNetwork[1m].groupBy(resourceId).sum() > 0', severity: 'CRITICAL', pending: 'PT1M', default_enabled: true, scopes: all_network_metric_scopes },
    { key: ['VNIC', 'SMARTNIC', 'HOST', 'DROPS'], name: ['vnic', 'smartnic', 'host', 'drops'], topic: 'NETWORK', namespace: 'oci_vcn', query: 'SmartnicBufferDropsFromHost[1m].groupBy(resourceId).sum() > 0', severity: 'CRITICAL', pending: 'PT1M', default_enabled: true, scopes: all_network_metric_scopes },
    { key: ['VNIC', 'EGRESS', 'SECURITY', 'DROPS'], name: ['vnic', 'egress', 'security', 'drops'], topic: 'NETWORK', namespace: 'oci_vcn', query: 'VnicEgressDropsSecurityList[5m].groupBy(resourceId).sum() > 0', severity: 'WARNING', pending: 'PT5M', default_enabled: false, scopes: all_network_metric_scopes },

    // Load Balancer (oci_lbaas)
    { key: ['NETWORK', 'LB', 'UNHEALTHY', 'BACKEND'], name: ['network', 'lb', 'unhealthy', 'backend'], topic: 'NETWORK', namespace: 'oci_lbaas', query: 'unhealthyBackendServers[1m]{lbComponent = "backendSet"}.max() > 0', severity: 'CRITICAL', pending: 'PT2M', default_enabled: true, scopes: shared_network_metric_scope },
    { key: ['NETWORK', 'LB', 'BACKEND', 'TIMEOUT'], name: ['network', 'lb', 'backend', 'timeout'], topic: 'NETWORK', namespace: 'oci_lbaas', query: 'backendTimeouts[1m]{lbComponent = "backendSet"}.sum() > 0', severity: 'CRITICAL', pending: 'PT2M', default_enabled: true, scopes: shared_network_metric_scope },

    // Network Load Balancer (oci_nlb)
    { key: ['NETWORK', 'NLB', 'UNHEALTHY', 'BACKEND'], name: ['network', 'nlb', 'unhealthy', 'backend'], topic: 'NETWORK', namespace: 'oci_nlb', query: 'UnhealthyBackendsPerNlb[1m].groupBy(resourceId).max() > 0', severity: 'CRITICAL', pending: 'PT2M', default_enabled: false, scopes: shared_network_metric_scope },
    { key: ['NETWORK', 'NLB', 'NO', 'HEALTHY', 'BACKENDS'], name: ['network', 'nlb', 'no', 'healthy', 'backends'], topic: 'NETWORK', namespace: 'oci_nlb', query: 'HealthyBackendsPerNlb[1m].groupBy(resourceId).min() < 1', severity: 'CRITICAL', pending: 'PT2M', default_enabled: false, scopes: shared_network_metric_scope },
    { key: ['NETWORK', 'NLB', 'INGRESS', 'SECURITY', 'DROPS'], name: ['network', 'nlb', 'ingress', 'security', 'drops'], topic: 'NETWORK', namespace: 'oci_nlb', query: 'IngressPacketsDroppedBySL[1m].groupBy(resourceId).sum() > 0', severity: 'WARNING', pending: 'PT2M', default_enabled: false, scopes: shared_network_metric_scope },
    { key: ['NETWORK', 'NLB', 'EGRESS', 'SECURITY', 'DROPS'], name: ['network', 'nlb', 'egress', 'security', 'drops'], topic: 'NETWORK', namespace: 'oci_nlb', query: 'EgressPacketsDroppedBySL[1m].groupBy(resourceId).sum() > 0', severity: 'WARNING', pending: 'PT2M', default_enabled: false, scopes: shared_network_metric_scope },

    // Compute accessibility and infrastructure health
    { key: ['COMPUTE', 'VM', 'UNRESPONSIVE'], name: ['compute', 'vm', 'unresponsive'], topic: 'SECURITY', namespace: 'oci_compute_instance_health', query: 'instance_accessibility_status[1m].groupBy(resourceId).max() > 0', severity: 'CRITICAL', pending: 'PT2M', default_enabled: true, scopes: shared_network_metric_scope },
    { key: ['COMPUTE', 'FILE', 'SYSTEM', 'ANOMALY'], name: ['compute', 'file', 'system', 'anomaly'], topic: 'SECURITY', namespace: 'oci_compute_instance_health', query: 'InstanceFileSystemStatus[5m].groupBy(resourceId).max() > 0', severity: 'CRITICAL', pending: 'PT1M', default_enabled: true, scopes: shared_network_metric_scope },
    { key: ['COMPUTE', 'INFRASTRUCTURE', 'ISSUE'], name: ['compute', 'infrastructure', 'issue'], topic: 'SECURITY', namespace: 'oci_compute_infrastructure_health', query: 'instance_status[1m].groupBy(resourceId).max() > 0', severity: 'CRITICAL', pending: 'PT2M', default_enabled: true, scopes: shared_network_metric_scope },
    { key: ['COMPUTE', 'BARE', 'METAL', 'DEFECT'], name: ['compute', 'bare', 'metal', 'defect'], topic: 'SECURITY', namespace: 'oci_compute_infrastructure_health', query: 'health_status[1m].groupBy(resourceId).max() > 0', severity: 'CRITICAL', pending: 'PT1M', default_enabled: true, scopes: shared_network_metric_scope },
    { key: ['COMPUTE', 'MAINTENANCE', 'SCHEDULED'], name: ['compute', 'maintenance', 'scheduled'], topic: 'SECURITY', namespace: 'oci_compute_infrastructure_health', query: 'maintenance_status[5m].groupBy(resourceId).max() > 0', severity: 'WARNING', pending: 'PT1M', default_enabled: false, scopes: shared_network_metric_scope },

    // Compute utilization (oci_computeagent)
    { key: ['COMPUTE', 'CPU', 'WARNING'], name: ['compute', 'cpu', 'warning'], topic: 'SECURITY', namespace: 'oci_computeagent', query: 'CpuUtilization[5m].groupBy(resourceId).mean() >= 75', severity: 'WARNING', pending: 'PT10M', default_enabled: false, scopes: shared_network_metric_scope },
    { key: ['COMPUTE', 'CPU', 'CRITICAL'], name: ['compute', 'cpu', 'critical'], topic: 'SECURITY', namespace: 'oci_computeagent', query: 'CpuUtilization[5m].groupBy(resourceId).mean() >= 90', severity: 'CRITICAL', pending: 'PT5M', default_enabled: true, scopes: shared_network_metric_scope },
    { key: ['COMPUTE', 'MEMORY', 'WARNING'], name: ['compute', 'memory', 'warning'], topic: 'SECURITY', namespace: 'oci_computeagent', query: 'MemoryUtilization[5m].groupBy(resourceId).mean() >= 75', severity: 'WARNING', pending: 'PT10M', default_enabled: false, scopes: shared_network_metric_scope },
    { key: ['COMPUTE', 'MEMORY', 'CRITICAL'], name: ['compute', 'memory', 'critical'], topic: 'SECURITY', namespace: 'oci_computeagent', query: 'MemoryUtilization[5m].groupBy(resourceId).mean() >= 90', severity: 'CRITICAL', pending: 'PT5M', default_enabled: true, scopes: shared_network_metric_scope },

    // Block Volume (oci_blockstore)
    { key: ['BLOCK', 'VOLUME', 'THROTTLED', 'IO'], name: ['block', 'volume', 'throttled', 'io'], topic: 'SECURITY', namespace: 'oci_blockstore', query: 'VolumeThrottledIOs[1m].groupBy(resourceId).sum() > 0', severity: 'CRITICAL', pending: 'PT1M', default_enabled: true, scopes: shared_network_metric_scope },

    // Shared observability services
    { key: ['NOTIFICATION', 'DELIVERY', 'FAILED'], name: ['notification', 'delivery', 'failed'], topic: 'SECURITY', namespace: 'oci_notification', query: 'FailedMessagesCount[5m].groupBy(resourceId).sum() > 0', severity: 'CRITICAL', pending: 'PT1M', default_enabled: true, scopes: security_metric_scope },
    { key: ['EVENT', 'DELIVERY', 'FAILED'], name: ['event', 'delivery', 'failed'], topic: 'SECURITY', namespace: 'oci_cloudevents', query: 'DeliveryFailedEvents[1m].groupBy(resourceId).sum() > 0', severity: 'CRITICAL', pending: 'PT1M', default_enabled: true, scopes: security_metric_scope },
    { key: ['AUDIT', 'CONNECTOR', 'INTERNAL', 'ERRORS'], name: ['audit', 'connector', 'internal', 'errors'], topic: 'SECURITY', namespace: 'oci_service_connector_hub', query: 'ServiceConnectorHubErrors[5m].groupBy(connectorId).sum() > 0', severity: 'CRITICAL', pending: 'PT15M', default_enabled: true, scopes: security_metric_scope },
    { key: ['AUDIT', 'CONNECTOR', 'SOURCE', 'ERRORS'], name: ['audit', 'connector', 'source', 'errors'], topic: 'SECURITY', namespace: 'oci_service_connector_hub', query: 'ErrorsAtSource[15m].groupBy(errorCode,connectorId).min() > 0', severity: 'WARNING', pending: 'PT30M', default_enabled: false, scopes: security_metric_scope },
    { key: ['AUDIT', 'CONNECTOR', 'TARGET', 'ERRORS'], name: ['audit', 'connector', 'target', 'errors'], topic: 'SECURITY', namespace: 'oci_service_connector_hub', query: 'ErrorsAtTarget[15m].groupBy(errorCode,connectorId).min() > 0', severity: 'CRITICAL', pending: 'PT30M', default_enabled: true, scopes: security_metric_scope },
    { key: ['AUDIT', 'CONNECTOR', 'STALE'], name: ['audit', 'connector', 'stale'], topic: 'SECURITY', namespace: 'oci_service_connector_hub', query: 'DataFreshness[1h].groupBy(connectorId).mean() > 43200000', severity: 'CRITICAL', pending: 'PT30M', default_enabled: true, scopes: security_metric_scope },
  ];

  local catalog_alarms = {
    [n.key_global('AL', scope.key_segments + spec.key)]: {
      compartment_id: security_cmp_key,
      display_name: n.display_global('al', scope.name_segments + spec.name),
      destination_topic_ids: [n.key_global('NOTT', [spec.topic])],
      is_enabled: spec.default_enabled,
      supplied_alarm: {
        message_format: 'PRETTY_JSON',
        metric_compartment_id: scope.metric_compartment_id,
        namespace: spec.namespace,
        pending_duration: spec.pending,
        query: spec.query,
        severity: spec.severity,
      },
    } + tags(scope.environment)
    for spec in alarm_catalog
    for scope in spec.scopes
  };

  // --- Per-env event rules ---
  // Each env gets a security notify rule. Only envs with project_network
  // get network notify rules because only those envs have env network compartments.
  local env_security_event_rules = std.foldl(
    function(acc, entry)
      acc + {
        [n.key_global('RUL', entry.key_segments + ['NOTIFY', 'SECURITY'])]: {
          compartment_id: topo.env_child_compartment_key(entry, 'SECURITY'),
          destination_topic_ids: [n.key_global('NOTT', ['SECURITY'])],
          event_display_name: n.display_global('rul', entry.name_segments + ['notify', 'security']),
          supplied_events: security_events,
        } + tags(entry.env_name),
      },
    env_entries,
    {}
  );
  local env_network_event_rules = std.foldl(
    function(acc, entry)
      acc + {
        [n.key_global('RUL', entry.key_segments + ['NOTIFY', 'NETWORK'])]: {
          compartment_id: topo.env_child_compartment_key(entry, 'NETWORK'),
          destination_topic_ids: [n.key_global('NOTT', ['NETWORK'])],
          event_display_name: n.display_global('rul', entry.name_segments + ['notify', 'network']),
          supplied_events: network_events,
        } + tags(entry.env_name),
      },
    networked_env_entries,
    {}
  );

  // --- Base observability (CIS1 pre / CIS1) ---
  local base = {
    alarms_configuration: {
      default_compartment_id: security_cmp_key,

      alarms: catalog_alarms,
    } + default_tags,

    events_configuration: {
      default_compartment_id: 'CMP-LANDINGZONE-KEY',

      event_rules: {
        [n.key_global('RUL', ['NOTIFY', 'NETWORK'])]: {
          compartment_id: n.key_global('CMP', ['NETWORK']),
          destination_topic_ids: [n.key_global('NOTT', ['NETWORK'])],
          event_display_name: n.display_global('rul', ['notify', 'network']),
          supplied_events: network_events,
        } + tags(),

        [n.key_global('RUL', ['NOTIFY', 'SECURITY'])]: {
          compartment_id: n.key_global('CMP', ['SECURITY']),
          destination_topic_ids: [n.key_global('NOTT', ['SECURITY'])],
          event_display_name: n.display_global('rul', ['notify', 'security']),
          supplied_events: security_events,
        } + tags(),
      } + env_security_event_rules + env_network_event_rules,
    } + default_tags,

    home_region_events_configuration: {
      default_compartment_id: 'TENANCY-ROOT',

      event_rules: {
        [if cloud_guard_enabled then n.key_global('RUL', ['CLOUDGUARD'])]: {
          destination_topic_ids: [n.key_global('NOTT', ['CLOUDGUARD'])],
          event_display_name: n.display_global('rul', ['notify-on-cloudguard-changes']),
          supplied_events: cloudguard_events,
        } + tags(),

        [n.key_global('RUL', ['IAM'])]: {
          destination_topic_ids: [n.key_global('NOTT', ['IAM'])],
          event_display_name: n.display_global('rul', ['notify-on-iam-changes']),
          supplied_events: iam_events,
        } + tags(),
      },
    } + default_tags,

    notifications_configuration: {
      default_compartment_id: security_cmp_key,

      topics: {
        [if cloud_guard_enabled then n.key_global('NOTT', ['CLOUDGUARD'])]: notification_topic(['cloudguard'], 'Topic for Cloud Guard related notifications.', 'cloudguard'),
        [n.key_global('NOTT', ['IAM'])]: notification_topic(['iam'], 'Topic for IAM related notifications.', 'iam'),
        [n.key_global('NOTT', ['NETWORK'])]: notification_topic(['network'], 'Topic for network related notifications.', 'network'),
        [n.key_global('NOTT', ['SECURITY'])]: notification_topic(['security'], 'Topic for notifications.', 'security'),
      },
    } + default_tags,

    service_connectors_configuration: {
      default_compartment_id: n.key_global('CMP', ['SECURITY']),

      buckets: {
        [n.key_global('BKT', ['SERVICE', 'CONNECTOR'])]: {
          name: n.display_global('bkt', ['service', 'connector']),
          compartment_id: n.key_global('CMP', ['SECURITY']),
          cis_level: '1',
        } + tags(),
      },

      service_connectors: {
        [n.key_global('SCH', ['MONITOR'])]: {
          display_name: n.display_global('sch', ['monitor']),

          policy: {
            name: 'service-connector-audit-policy',
            description: 'IAM policy for letting Service Connector to push data to target resource.',
            compartment_id: n.key_global('CMP', ['SECURITY']),
          },

          source: {
            kind: 'logging',
            audit_logs: [{ cmp_id: 'ALL' }],
          },

          target: {
            bucket_name: n.display_global('bkt', ['service', 'connector']),
            bucket_object_name_prefix: 'sch',
            kind: 'objectstorage',
          },
        } + tags(),
      },
    } + default_tags,
  };

  // --- Per-env flow logs and log groups (CIS2 only) ---
  local env_flow_logs = std.foldl(
    function(acc, entry)
      acc + {
        [n.key_global('LOG', entry.key_segments + ['SUBNET', 'FLOW'])]: {
          log_group_id: n.key_global('LGRP', entry.key_segments + ['VCN', 'FLOW']),
          target_compartment_ids: [topo.env_child_compartment_key(entry, 'NETWORK')],
          target_resource_type: 'subnet',
        } + tags(entry.env_name),
        [n.key_global('LOG', entry.key_segments + ['VCN', 'FLOW'])]: {
          log_group_id: n.key_global('LGRP', entry.key_segments + ['VCN', 'FLOW']),
          target_compartment_ids: [topo.env_child_compartment_key(entry, 'NETWORK')],
          target_resource_type: 'vcn',
        } + tags(entry.env_name),
      },
    logging_env_entries,
    {}
  );

  local env_log_groups = std.foldl(
    function(acc, entry)
      acc + {
        [n.key_global('LGRP', entry.key_segments + ['VCN', 'FLOW'])]: {
          name: n.display_global('lgrp', entry.name_segments + ['vcn', 'flow']),
          compartment_id: topo.env_child_compartment_key(entry, 'SECURITY'),
        } + tags(entry.env_name),
      },
    logging_env_entries,
    {}
  );

  local logging_configuration = {
    logging_configuration: {
      default_compartment_id: n.key_global('CMP', ['SECURITY']),

      flow_logs: env_flow_logs + {
        [n.key_global('LOG', ['SUBNET', 'FLOW'])]: {
          log_group_id: n.key_global('LGRP', ['VCN', 'FLOW']),
          target_compartment_ids: [n.key_global('CMP', ['NETWORK'])],
          target_resource_type: 'subnet',
        } + tags(),
        [n.key_global('LOG', ['VCN', 'FLOW'])]: {
          log_group_id: n.key_global('LGRP', ['VCN', 'FLOW']),
          target_compartment_ids: [n.key_global('CMP', ['NETWORK'])],
          target_resource_type: 'vcn',
        } + tags(),
      },

      log_groups: env_log_groups + {
        [n.key_global('LGRP', ['VCN', 'FLOW'])]: {
          name: n.display_global('lgrp', ['vcn', 'flow']),
          compartment_id: n.key_global('CMP', ['SECURITY']),
        } + tags(),
      },
    } + default_tags,
  };

  // --- CIS2 bucket override (cis_level 2 + KMS) ---
  local cis2_bucket_override = {
    service_connectors_configuration+: {
      buckets+: {
        [n.key_global('BKT', ['SERVICE', 'CONNECTOR'])]+: {
          cis_level: '2',
          kms_key_id: n.key_global('KEY', ['SHARED', 'OSS', 'AUDIT', 'BKT']),
        },
      },
    },
  };

  // Pre variants: no logging_configuration
  // Non-pre variants: add logging_configuration (flow logs)
  // CIS1: bucket cis_level "1", no KMS
  // CIS2: bucket cis_level "2" + KMS key
  local cis1_pre = base;
  local cis1 = base + logging_configuration;

  local cis2_pre = base + cis2_bucket_override;
  local cis2 = base + logging_configuration + cis2_bucket_override;

  local without_home_region_events(observability) = {
    [key]: observability[key]
    for key in std.objectFields(observability)
    if key != 'home_region_events_configuration'
  };
  local regional_observability(observability, cis_number) =
    if config.stack_scope != 'regional' then observability else
    local cis_level = std.toString(cis_number);
    local bucket_key = n.key('BKT', ['SERVICE-CONNECTOR']);
    local bucket_name = n.display('bkt', ['service-connector']);
    local regional = without_home_region_events(observability);
    local unused_topic_keys = [
      n.key_global('NOTT', ['CLOUDGUARD']),
      n.key_global('NOTT', ['IAM']),
    ];
    regional + {
      alarms_configuration+: {
        alarms: {
          [key]: regional.alarms_configuration.alarms[key]
          for key in std.objectFields(regional.alarms_configuration.alarms)
          if regional.alarms_configuration.alarms[key].supplied_alarm.namespace !=
             'oci_service_connector_hub'
        },
      },
      notifications_configuration+: {
        topics: {
          [key]: regional.notifications_configuration.topics[key]
          for key in std.objectFields(regional.notifications_configuration.topics)
          if !std.member(unused_topic_keys, key)
        },
      },
      service_connectors_configuration+: {
        buckets: {
          [bucket_key]: {
            name: bucket_name,
            compartment_id: 'CMP-LZ-SECURITY-KEY',
            cis_level: cis_level,
          } + tags() + if cis_number == 2 then {
            kms_key_id: 'KEY-LZ-SHARED-OSS-AUDIT-BKT-KEY',
          } else {},
        },
        service_connectors: {},
      },
    };

  // Return all four variants
  {
    cis1_pre: regional_observability(cis1_pre, 1),
    cis1: regional_observability(cis1, 1),
    cis2_pre: regional_observability(cis2_pre, 2),
    cis2: regional_observability(cis2, 2),
  }
