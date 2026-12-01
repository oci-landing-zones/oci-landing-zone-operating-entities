// hub_lb.libsonnet — L7 Load Balancer and LB NSG fragments.
// Used by all hub models (A, B, C, E).
//
// PURE FUNCTION LIBRARY — no module-level imports of config or subnetting.
// Every function accepts a naming object (n) and explicit values.
//
// Exports:
//   _lb_nsg(n)                      — NSG for LB (TCP egress, HTTP/HTTPS ingress from 0.0.0.0/0)
//   _l7_load_balancer(n, backends, env_name='prod', tag_fields={}) — L7 LB with routing policies and backend sets
//
// Architecture notes:
//   All hubs share the same LB components. Hub-specific NSG rules for
//   spoke ingress (FW/NLB NSGs) are defined in each hub's own file.
local common = import 'hub_common.libsonnet';

{
  // --- LB NSG ---

  _lb_nsg(n, ingress_cidr='0.0.0.0/0', stateless=false, tag_fields={}):: {
    [n.key('NSG', ['HUB', 'LB'])]: tag_fields + {
      display_name: n.display('nsg', ['hub', 'lb']),

      egress_rules:
        if stateless then common._nsg_egress_tcp_stateless
        else common._nsg_egress_tcp_only,

      ingress_rules: {
        http_80: {
          description: 'Allow inbound traffic from 0.0.0.0/0 over HTTP',
          src: ingress_cidr,
          src_type: 'CIDR_BLOCK',
          dst_port_max: 80,
          dst_port_min: 80,
          protocol: 'TCP',
          stateless: stateless,
        },

        https_443: {
          description: 'Allow inbound traffic from 0.0.0.0/0 over HTTPS',
          src: ingress_cidr,
          src_type: 'CIDR_BLOCK',
          dst_port_max: 443,
          dst_port_min: 443,
          protocol: 'TCP',
          stateless: stateless,
        },
      },
    },
  },

  // --- L7 Load Balancer ---
  // backends: required object { backend1_ip, backend2_ip }.
  // Callers must decide whether to provide subnet-derived examples or explicit placeholders.

  _l7_load_balancer(n, backends, env_name='prod', tag_fields={})::
    assert backends != null : 'L7 load balancer backends must be provided explicitly';
    local be = backends;
    local env = if env_name == null then 'prod' else env_name;
    {
      [n.key('LB', [env, '01'])]: tag_fields + {
        display_name: n.display('lb', [env, '01']),
        ip_mode: 'IPV4',
        is_private: false,
        subnet_ids: [],
        subnet_keys: [n.key('SN', ['HUB', 'LB'])],
        network_security_group_keys: [n.key('NSG', ['HUB', 'LB'])],
        shape: 'flexible',

        shape_details: {
          maximum_bandwidth_in_mbps: 10,
          minimum_bandwidth_in_mbps: 10,
        },

        listeners: {
          [n.key('LBLSNR', [env, '01'])]: {
            connection_configuration: {
              idle_timeout_in_seconds: 1200,
            },
            name: n.display('lblsnr', [env, '01']),
            default_backend_set_key: n.key('LBBKST', [env, '01']),
            port: '80',
            protocol: 'HTTP',
            routing_policy_key: n.key('LBRT', [env, '01']),
          },
        },

        backend_sets: {
          [n.key('LBBKST', [env, '01'])]: {
            name: n.display('lbbkst', [env, '01']),
            policy: 'ROUND_ROBIN',

            backends: {
              [n.key('LBBE', [env, '01'])]: {
                ip_address: be.backend1_ip,
                port: 80,
              },
            },

            health_checker: {
              interval_ms: 10000,
              is_force_plain_text: true,
              port: 80,
              protocol: 'HTTP',
              retries: 3,
              return_code: 200,
              timeout_in_millis: 3000,
              url_path: '/testapp1/',
            },
          },

          [n.key('LBBKST', [env, '02'])]: {
            name: n.display('lbbkst', [env, '02']),
            policy: 'ROUND_ROBIN',

            backends: {
              [n.key('LBBE', [env, '02'])]: {
                ip_address: be.backend2_ip,
                port: 80,
              },
            },

            health_checker: {
              interval_ms: 10000,
              is_force_plain_text: true,
              port: 80,
              protocol: 'HTTP',
              retries: 3,
              return_code: 200,
              timeout_in_millis: 3000,
              url_path: '/testapp2/',
            },
          },
        },

        routing_policies: {
          [n.key('LBRT', [env, '01'])]: {
            name: std.strReplace(n.display('lbrt', [env, '01']), '-', '_'),
            condition_language_version: 'V1',

            rules: {
              lbrouterule_testapp1: {
                actions: {
                  'action-1': {
                    backend_set_key: n.key('LBBKST', [env, '01']),
                    name: 'FORWARD_TO_BACKENDSET',
                  },
                },
                condition: "all(http.request.url.path sw (i '/testapp1/'))",
                name: 'testapp1',
              },

              lbrouterule_testapp2: {
                actions: {
                  'action-2': {
                    backend_set_key: n.key('LBBKST', [env, '02']),
                    name: 'FORWARD_TO_BACKENDSET',
                  },
                },
                condition: "all(http.request.url.path sw (i '/testapp2/'))",
                name: 'testapp2',
              },
            },
          },
        },
      },
    },
}
