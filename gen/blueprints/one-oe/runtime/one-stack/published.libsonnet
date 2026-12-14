local lz = import '../../../../landing_zone.libsonnet';

{
  render(config)::
    local governance = lz(config).governance;
    local namespace = 'TAGNS-LZ-COST-GOVERNANCE-KEY';
    local tags = governance.tags_configuration.namespaces[namespace].tags;
    {
      governance: governance {
        tags_configuration+: { namespaces+: { [namespace]+: {
          tags: {
            [key]: tags[key] {
              tag_defaults: std.mapWithKey(function(_, d) d { is_user_required: false }, tags[key].tag_defaults),
            }
            for key in std.objectFields(tags)
          },
        } } },
      },
    },
}
