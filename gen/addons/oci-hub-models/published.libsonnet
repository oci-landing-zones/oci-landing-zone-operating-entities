local governance_builder = import '../../builders/governance.libsonnet';
local iam_builder = import '../../builders/iam.libsonnet';
local hub_models = import '../../hub/models.libsonnet';
local render_context = import '../../render_context.libsonnet';
local topology = import '../../topology.libsonnet';
local published_models = {
  [kind]: hub_models[kind]
  for kind in ['hub_a', 'hub_b', 'hub_c', 'hub_e']
};

{
  render(config)::
    local ctx = render_context.from_raw_config(config);
    local hub = published_models[ctx.config.hub.kind].render({
      config: ctx.config,
      naming: ctx.n,
      hub_config: ctx.config.hub,
      vcn_list: [
        { name: s.name, cidr: s.env.project_network.network.vcn }
        for s in ctx.spoke_envs
      ],
      lb_backends: ctx.lb_backends,
      lb_env_name: ctx.lb_env_name,
    });
    {
      network:
        if hub.post != null then hub.pre + hub.post
        else hub.pre,

      [if std.objectHas(hub, 'backends') then 'network_backends']:
        self.network + hub.backends.build_placeholders(),
    },

  render_iam(config)::
    local ctx = render_context.from_raw_config(config);
    local shared_only_topo = topology(ctx.shared_only_config, ctx.n);
    iam_builder(ctx.shared_only_config, ctx.n, ctx.realm_constants, shared_only_topo),

  render_governance(config)::
    local ctx = render_context.from_raw_config(config);
    governance_builder(ctx.shared_only_config, ctx.n),
}
