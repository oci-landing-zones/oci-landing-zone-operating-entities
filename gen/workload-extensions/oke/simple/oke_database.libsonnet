// Database NSG modes and TCP ports follow the OKE RM infrastructure stack.
local services = import 'database-services.json';
local validation = import '../../../lib/validation.libsonnet';
local nsg = (import 'oke_network_rule_factories.libsonnet').nsg;

{
  settings(params)::
    local boolean(key) =
      local value = if std.objectHas(params, key) then params[key] else false;
      assert std.type(value) == 'boolean' : 'config_params.%s must be a boolean' % key;
      value;
    local selected = validation.array(
      if std.objectHas(params, 'db_service_list') then params.db_service_list else [],
      'config_params.db_service_list'
    );
    assert std.all([std.type(id) == 'string' && std.objectHas(services, id) for id in selected]) :
      'config_params.db_service_list must contain only: %s' % std.join(', ', std.objectFields(services));
    {
      services: if boolean('create_database_nsgs') then std.set(selected) else [],
      separate: boolean('separate_db_nsg'),
    },

  resources(ctx, groups, tag_fields={})::
    local settings = ctx.database;
    local make_key(segments) = ctx.n.key('NSG', ctx.key_segments + segments);
    local client_role = if ctx.is_overlay_network then 'workers' else 'pods';
    local shared_client = if ctx.is_overlay_network then ctx.nsg_workers_key else ctx.nsg_pods_key;
    local db_key(id) = make_key(['db', id]);
    local client_key(id) = if settings.separate then make_key([client_role, 'db', id]) else shared_client;
    local group(segments, ingress, egress) = tag_fields + {
      display_name: ctx.n.display('nsg', ctx.display_segments + segments),
      ingress_rules: ingress,
      egress_rules: egress,
    };
    local port_rules(id, rule, peer, description) = {
      ['db_%s_%d_%d' % [id, port[0], port[1]]]: rule(description % services[id].label, peer, std.toString(port[0]), std.toString(port[1]))
      for port in services[id].ports
    };
    local client_ingress(id) =
      port_rules(id, nsg.tcp_ingress_src_range, db_key(id), 'Allow TCP responses from %s');
    local client_egress(id) =
      port_rules(id, nsg.tcp_egress_range, db_key(id), 'Allow TCP connections to %s');

    groups + {
      [db_key(id)]: group(
        ['db', id],
        port_rules(id, nsg.tcp_ingress_range, client_key(id), 'Allow client TCP connections to %s'),
        port_rules(id, nsg.tcp_egress_src_range, client_key(id), 'Allow TCP responses from %s')
      )
      for id in settings.services
    } + (if settings.separate then {
      [client_key(id)]: group([client_role, 'db', id], client_ingress(id), client_egress(id))
      for id in settings.services
    } else if std.length(settings.services) > 0 then {
      [shared_client]+: {
        ingress_rules+: std.foldl(function(acc, id) acc + client_ingress(id), settings.services, {}),
        egress_rules+: std.foldl(function(acc, id) acc + client_egress(id), settings.services, {}),
      },
    } else {}),
}
