// Built-in ExaCS placement applies to registry entries by type, including a caller's own renderer.
// contains: "placement_matches": true
local extensions = import 'gen/extensions.libsonnet';
local entry(name, scope_type, params={}) = {
  scope: { platform_name: name, scope_type: scope_type, scope_name: if scope_type == 'shared' then 'shared' else 'prod' },
  platform_config: { extension: { type: 'exacs', params: params } },
};
local state = extensions.resolve({
  extension_registry: {
    exacs: {
      metadata(params):: { network_mode: 'forbidden' },
      render(params):: { iam: { [params.topology.platform_name]: params.scope_config.extension_entry_components } },
    },
  },
  extension_entries: [
    entry('shared', 'shared'),
    entry('environment', 'environment'),
    entry('project', 'environment', params={ project_db_compartments: {} }),
    entry('published', 'environment') + { platform_config+: { publication_components: { infrastructure: false, database: true } } },
  ],
});
{
  placement_matches: state.iam == {
    shared: { infrastructure: true, database: false },
    environment: { infrastructure: false, database: false },
    project: { infrastructure: true, database: true },
    published: { infrastructure: false, database: true },
  },
}
