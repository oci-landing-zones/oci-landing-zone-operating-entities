// Render the landing zone's alarm catalog in its applicable metric compartments.
local cost_tags = import '../../lib/cost_tags.libsonnet';

function(config, n, shared_scope, environment_scopes)
  local regional = config.stack_scope == 'regional';
  local security_cmp_key = shared_scope.security_compartment_id;
  local tags(environment) = cost_tags.field(config, 'observability', environment);
  // Alarms use identical segments for their resource keys and display names.
  local shared_network_metric_scope = [shared_scope];
  local security_metric_scope = [shared_scope + { compartment_id: security_cmp_key }];
  local all_network_metric_scopes = shared_network_metric_scope + environment_scopes;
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

  {
    default_compartment_id: security_cmp_key,
    alarms: catalog_alarms,
  } + cost_tags.field(config, 'observability', field='default_defined_tags')
