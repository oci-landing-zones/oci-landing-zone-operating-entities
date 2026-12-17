// gen/builders/hub_integration.libsonnet
// Builds hub integration overlays for DRG attachments, route distributions,
// hub route-table injection, firewall NSG ingress, and post-deploy routing.
//
// function(params) -> { pre, post }

local common = import '../hub/hub_common.libsonnet';
local cost_tags = import '../lib/cost_tags.libsonnet';

function(params)
  local n = params.naming;
  local hub = params.hub;
  local local_vcn_entries = params.local_vcn_entries;
  local routed_vcn_entries = params.routed_vcn_entries;

  local drg_key = n.key('DRG', ['HUB']);

  // --- 1. DRG Spoke/Platform Attachments ---
  local drg_spoke_attachments = {
    [e.drg_att_key]: cost_tags.field(params.config, 'network', environment=e.environment) + {
      display_name: e.drg_att_display,
      drg_route_table_key: n.key('DRGRT', ['SPOKES']),
      network_details: {
        attached_resource_key: e.vcn_key,
        type: 'VCN',
      },
    }
    for e in local_vcn_entries
  };

  // --- 2. DRG Route Distribution Statements ---
  // OCI omits attachment_type for ID matches; emitting it causes perpetual Terraform drift.
  local drg_distribution_statements(priority_offset, key_suffix) = {
    ['ROUTE-TO-VCN-%s%s-KEY' % [std.asciiUpper(e.name), key_suffix]]: {
      priority: e.priority + priority_offset,
      action: 'ACCEPT',
      match_criteria: {
        match_type: 'DRG_ATTACHMENT_ID',
        drg_attachment_key: e.drg_att_key,
      },
    }
    for e in local_vcn_entries
  };

  // Hub distribution (DRGRD-*-HUB-KEY): accept traffic from each spoke/platform VCN
  local drg_hub_distribution_statements = drg_distribution_statements(0, '');

  // The direct-routing spoke distribution accepts hub, spoke and platform attachments.
  // The hub VCN statement is already there (priority 10), entries start at priority + 10
  // Spoke statement keys append -S before -KEY. Terraform flattens route distribution
  // statements by key across distributions, so hub and spoke statements cannot share
  // the otherwise consistent ROUTE-TO-VCN-<name>-KEY naming standard.
  local drg_spoke_distribution_statements = drg_distribution_statements(10, '-S');

  // --- 3. Hub Route Table Injection ---
  // Route rules for local VCN and external destination CIDRs through the DRG.
  local hub_spoke_routes_via_drg = {
    [e.route_key]: common._route_via_key('%s through DRG' % e.route_desc, e.vcn, drg_key)
    for e in routed_vcn_entries
  };
  local route_tables_with_routes(route_tables, routes) = std.foldl(
    function(acc, rt) acc {
      [rt]+: {
        route_rules+: routes,
      },
    },
    route_tables,
    {}
  );

  // --- 4. Firewall NSG Ingress Rules ---
  local nsg_fw_spoke_ingress = std.foldl(
    function(acc, e) acc {
      ['from_%s' % e.name]: common._tcp_ingress_rule(
        'Allow inbound traffic from %s VCN over TCP' % e.display,
        e.vcn,
        stateless=true
      ),
    },
    routed_vcn_entries,
    {}
  );

  local nsg_lb_spoke_return = std.foldl(
    function(acc, e) acc {
      ['http_%s_80' % e.name]: common._tcp_return_ingress_rule(
        'Return flow: allow inbound HTTP responses from %s VCN to ephemeral ports' % e.display,
        e.vcn,
        80
      ),
      ['https_%s_443' % e.name]: common._tcp_return_ingress_rule(
        'Return flow: allow inbound HTTPS responses from %s VCN to ephemeral ports' % e.display,
        e.vcn,
        443
      ),
    },
    local_vcn_entries,
    {}
  );

  local nsg_ingress_overlay(nsg_key, rules) = {
    [nsg_key]+: { ingress_rules+: rules },
  };
  local nsg_fw_overlays = std.foldl(
    function(acc, nsg_key) acc + nsg_ingress_overlay(nsg_key, nsg_fw_spoke_ingress),
    hub.spoke_ingress_nsg_keys,
    {}
  );
  local nsg_lb_overlay =
    if hub.lb_return_nsg_key == null then {}
    else nsg_ingress_overlay(hub.lb_return_nsg_key, nsg_lb_spoke_return);
  local nsg_integration_overlays = nsg_fw_overlays + nsg_lb_overlay;

  // --- 5. Firewall Routes ---
  // Route rules through the firewall IP for local VCN and external destination CIDRs.
  local post_route_tables =
    if std.objectHas(hub, 'post_route_tables') then hub.post_route_tables else [];
  local post_route_entity_desc =
    if std.objectHas(hub, 'post_route_entity_desc') && hub.post_route_entity_desc != null
    then hub.post_route_entity_desc
    else 'post-route entity';
  local has_post_route_entity =
    std.objectHas(hub, 'post_route_entity_id') && hub.post_route_entity_id != null;
  local hub_spoke_routes_via_nfw = if has_post_route_entity then {
    [e.route_key]: common._route_via_id(
      '%s through %s' % [e.route_desc, post_route_entity_desc],
      e.vcn,
      hub.post_route_entity_id
    )
    for e in routed_vcn_entries
  } else {};

  local pre = {
    network_configuration+: {
      network_configuration_categories+: {
        '0-shared'+: {
          // Inject spoke routes into hub route tables
          vcns+: {
            [n.key('VCN', ['HUB'])]+: {
              route_tables+: route_tables_with_routes(
                hub.spoke_route_tables,
                hub_spoke_routes_via_drg
              ),
            } + (if std.length(std.objectFields(nsg_integration_overlays)) > 0 then {
                   network_security_groups+: {
                     [key]+: nsg_integration_overlays[key]
                     for key in std.objectFields(nsg_integration_overlays)
                   },
                 } else {}),
          },

          // DRG spoke attachments and distribution statements
          non_vcn_specific_gateways+: {
            dynamic_routing_gateways+: {
              [drg_key]+: {
                drg_attachments+: drg_spoke_attachments,

                drg_route_distributions+: {
                  [n.key('DRGRD', ['HUB'])]+: {
                    statements+: drg_hub_distribution_statements,
                  },
                } + (if params.direct_drg_routing then {
                       [n.key('DRGRD', ['SPOKE'])]+: {
                         statements+: drg_spoke_distribution_statements,
                       },
                     } else {}),
              },
            },
          },
        },
      },
    },
  };

  local post =
    if has_post_route_entity
       && std.length(post_route_tables) > 0
       && std.length(routed_vcn_entries) > 0 then {
      network_configuration+: {
        network_configuration_categories+: {
          '0-shared'+: {
            vcns+: {
              [n.key('VCN', ['HUB'])]+: {
                route_tables+: route_tables_with_routes(
                  post_route_tables,
                  hub_spoke_routes_via_nfw
                ),
              },
            },
          },
        },
      },
    } else {};

  {
    pre: pre,
    post: post,
  }
