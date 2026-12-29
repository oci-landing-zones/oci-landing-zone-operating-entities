// Render event rules and the notification topics they refer to.
local cost_tags = import '../../lib/cost_tags.libsonnet';

function(config, n, topo)
  local env_entries = topo.ordered_env_entries();
  local networked_env_entries = topo.networked_env_entries();
  local regional = config.stack_scope == 'regional';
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

  {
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
  }
