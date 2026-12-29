// Hub C uses trust and untrust NLBs in front of third-party firewalls.
// function(hub_ctx) -> hub network fragments and routing integration metadata.
local definitions = import 'definitions.libsonnet';
local network = import 'hub_network.libsonnet';
local common = import 'hub_common.libsonnet';

local nlb_backend(n, zone, suffix, target_id) = {
  [n.key('FW-BACKEND', [zone, suffix])]: {
    name: n.display('fw-backend', [zone, std.asciiLower(suffix)]),
    port: '0',
    is_backup: 'false',
    is_drain: 'false',
    is_offline: 'false',
    target_id: target_id,
    weight: '1',
  },
};

local nlb_backends(n, zone, ip1=null, ip2=null) =
  if ip1 == null && ip2 == null then {}
  else nlb_backend(n, zone, '01', ip1) + nlb_backend(n, zone, '02', ip2);

local nlb(n, zone, backends={}, tag_fields={}) = {
  [n.key('NLB', ['HUB', std.asciiUpper(zone)])]: tag_fields + {
    display_name: n.display('nlb', ['hub', zone]),
    enable_symmetric_hashing: true,
    is_preserve_source_destination: true,
    is_private: true,
    network_security_group_ids: [n.key('NSG', ['HUB', std.asciiUpper(zone), 'NLB'])],
    subnet_id: n.key('SN', ['HUB', std.asciiUpper(zone)]),
    listeners: {
      [n.key('NLBLSNR', ['HUB', std.asciiUpper(zone)])]: {
        name: n.display('listener', ['hub', zone]),
        protocol: 'ANY',
        port: '0',
        backend_set: {
          name: n.display('backend-set', ['hub', zone]),
          backends: backends,
          health_checker: {
            protocol: 'TCP',
            port: '22',
            interval_in_millis: '10000',
            retries: '3',
            timeout_in_millis: '3000',
          },
        },
      },
    },
  },
};

function(hub_ctx)
  local hub = network(hub_ctx, definitions.hub_c);
  local n = hub_ctx.naming;
  local subnets = hub_ctx.hub_config.network.subnets;
  local tag_fields = hub.tag_fields;
  local untrust_nlb_key = n.key('NLB', ['HUB', 'UNTRUST']);
  local trust_nlb_key = n.key('NLB', ['HUB', 'TRUST']);
  local internet_via_trust_nlb = hub.internet_via_firewall('Route to the Internet through Trust NLB and Firewalls', trust_nlb_key);
  local firewall_egress_description = 'Allow outbound traffic to 0.0.0.0/0 over TCP';

  hub.output({
    hub_vcn: hub.vcn() + {
      subnets+: hub.subnet('untrust', public=true) + hub.subnet('trust'),
      route_tables: hub.route_tables({
        igw: {},
        ingress: {},
        lb: {},
        mgmt: common._services_route_via_sgw(n),
        trust: {},
        untrust: common._internet_route_via_igw(n),
      }),
      security_lists+: hub.inspection_security_lists(['trust', 'untrust']),
      network_security_groups: hub.lb_nsg()
        + hub.inspection_nsg('trust-fw', egress_description=firewall_egress_description)
        + hub.inspection_nsg('trust-nlb', egress_description=firewall_egress_description)
        + hub.inspection_nsg('untrust-fw', ingress=hub.public_web_ingress + hub.public_web_return)
        + hub.inspection_nsg('untrust-nlb', ingress=hub.public_web_ingress),
      vcn_specific_gateways: hub.vcn_gateways(igw_route_table='igw'),
    },

    extra_pre: {
      nlb_configuration: {
        default_compartment_id: 'CMP-LZ-NETWORK-KEY',
        nlbs: nlb(n, 'trust', tag_fields=tag_fields) + nlb(n, 'untrust', tag_fields=tag_fields),
      },
    },

    post: hub.route_overlay({
      igw: { route_rules: {
        [n.route_rule([n.region, 'igw', 'ingress'])]: common._route_via_id(
          "Route to Public LoadBalancer's subnet through Untrust NLB and Firewalls", subnets.lb, untrust_nlb_key
        ),
      } },
      ingress: { route_rules: internet_via_trust_nlb },
      lb: { route_rules+: hub.internet_via_firewall('Route to the Internet through Untrust NLB and Firewalls', untrust_nlb_key) },
      mgmt: { route_rules+: internet_via_trust_nlb },
    }),

    spoke_route_tables: [
      n.key('RT', ['HUB', 'LB']),
      n.key('RT', ['HUB', 'MGMT']),
      n.key('RT', ['HUB', 'TRUST']),
    ],
    post_route_tables: [n.key('RT', ['HUB', 'INGRESS'])],
    fw_nsg_key: n.key('NSG', ['HUB', 'TRUST', 'NLB']),
    spoke_ingress_nsg_keys: [n.key('NSG', ['HUB', 'TRUST', 'FW']), n.key('NSG', ['HUB', 'TRUST', 'NLB'])],
    lb_return_nsg_key: n.key('NSG', ['HUB', 'LB']),
    post_route_entity_id: trust_nlb_key,
    post_route_entity_desc: 'Trust NLB and Firewalls',

    // NLB backend builder for third-party firewall integration
    backends: {
      nlb_backends:: nlb_backends,
      nlb(n, zone, backends={}):: nlb(n, zone, backends=backends, tag_fields=tag_fields),
      placeholder_targets:: {
        trust: [
          'NETWORK FIREWALL-1 PRIVATE IP OCID IN TRUST SUBNET, e.g. ocid1.privateip.oc1.eu-frankfurt-1.abtheljrr...',
          'NETWORK FIREWALL-2 PRIVATE IP OCID IN TRUST SUBNET, e.g. ocid1.privateip.oc1.eu-frankfurt-1.abtheljrt...',
        ],
        untrust: [
          'NETWORK FIREWALL-1 PRIVATE IP OCID IN UNTRUST SUBNET, e.g. ocid1.privateip.oc1.eu-frankfurt-1.abtheljsm...',
          'NETWORK FIREWALL-2 PRIVATE IP OCID IN UNTRUST SUBNET, e.g. ocid1.privateip.oc1.eu-frankfurt-1.abtheljsh...',
        ],
      },

      build(targets):: {
        nlb_configuration+: {
          nlbs:
            nlb(n, 'trust', backends=nlb_backends(n, 'trust', targets.trust[0], targets.trust[1]), tag_fields=tag_fields)
            + nlb(n, 'untrust', backends=nlb_backends(n, 'untrust', targets.untrust[0], targets.untrust[1]), tag_fields=tag_fields),
        },
      },

      build_placeholders():: self.build(self.placeholder_targets),
    },
  })
