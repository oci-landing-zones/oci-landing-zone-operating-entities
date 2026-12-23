// OCI Streaming private endpoint rules follow the OKE RM infrastructure stack.
local apis = import 'streaming-apis.json';
local nsg = (import 'oke_network_rule_factories.libsonnet').nsg;

{
  settings(params)::
    local boolean(key) =
      local value = if std.objectHas(params, key) then params[key] else false;
      assert std.type(value) == 'boolean' : 'config_params.%s must be a boolean' % key;
      value;
    {
      enabled: boolean('create_streaming_nsg'),
      separate: boolean('separate_streaming_nsg'),
    },

  resources(ctx, groups, tag_fields={})::
    if !ctx.streaming.enabled then groups
    else
      local endpoint = ctx.n.key('NSG', ctx.key_segments + ['streaming']);
      local client_suffix = ['streaming', 'client'];
      local shared_client = if ctx.is_overlay_network then ctx.nsg_workers_key else ctx.nsg_pods_key;
      local client = if ctx.streaming.separate then ctx.n.key('NSG', ctx.key_segments + client_suffix) else shared_client;
      local client_group = if ctx.streaming.separate then tag_fields + {
        display_name: ctx.n.display('nsg', ctx.display_segments + client_suffix),
      } else groups[shared_client];
      local rules(rule, peer, description) = {
        ['streaming_' + id]: rule(description % apis[id].label, peer, std.toString(apis[id].port))
        for id in std.objectFields(apis)
      };
      groups + {
        [endpoint]: tag_fields + {
          display_name: ctx.n.display('nsg', ctx.display_segments + ['streaming']),
          ingress_rules: rules(nsg.tcp_ingress, client, 'Allow workload TCP connections to OCI Streaming %s'),
          egress_rules: rules(nsg.tcp_egress_src, client, 'Allow OCI Streaming %s TCP responses to workloads'),
        },
        [client]: client_group + {
          egress_rules+: rules(nsg.tcp_egress, endpoint, 'Allow TCP connections to OCI Streaming %s'),
          ingress_rules+: rules(nsg.tcp_ingress_src, endpoint, 'Allow TCP responses from OCI Streaming %s'),
        },
      },
}
