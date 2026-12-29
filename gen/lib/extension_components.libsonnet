local collections = import 'collections.libsonnet';
local component_defaults = import '../workload-extensions/component_defaults.libsonnet';

local default_components = { infrastructure: true, database: true };
local extension_type(entry) = entry.platform_config.extension.type;
local has_network(entry) =
  std.objectHas(entry.platform_config, 'network') && entry.platform_config.network != null;

local publication_components(entry) =
  if std.objectHas(entry.platform_config, 'publication_components') then
    local components = entry.platform_config.publication_components;
    local label = 'Platform %s/%s publication_components' % [entry.scope.scope_name, entry.scope.platform_name];
    assert std.type(components) == 'object' : '%s must be an object' % label;
    assert std.objectHas(components, 'infrastructure') && std.objectHas(components, 'database') :
           '%s must define infrastructure and database' % label;
    assert std.type(components.infrastructure) == 'boolean' && std.type(components.database) == 'boolean' :
           '%s values must be boolean' % label;
    components
  else null;

// Inspect every matching entry so an earlier positive result cannot hide invalid component values.
local has_match(entries, matches) = std.length([entry for entry in entries if matches(entry)]) > 0;

{
  // Retain a single component decision per platform for entry and type-level scope fields.
  summarize(extension_entries)::
    local entry_types = [extension_type(entry) for entry in extension_entries];
    local types = collections.unique(entry_types);
    local entries_by_type = {
      [kind]: [i for i in std.range(0, std.length(entry_types) - 1) if entry_types[i] == kind]
      for kind in types
    };
    local is_shared(i) = extension_entries[i].scope.scope_type == 'shared';
    local has_shared_platform = {
      [kind]: has_match(entries_by_type[kind], is_shared)
      for kind in types
    };
    local entry_state(entry) = {
      type: extension_type(entry),
      has_network: has_network(entry),
      publication_components: publication_components(entry),
      components:
        local kind = self.type;
        if self.publication_components != null then self.publication_components
        else if std.type(kind) == 'string' && std.objectHasAll(component_defaults, kind) then
          component_defaults[kind](entry, std.get(has_shared_platform, kind, false), self.has_network)
        else default_components,
    };
    local entries = [entry_state(entry) for entry in extension_entries];
    local rollup(kind, shared_only=false) = {
      [component]: has_match(
        entries_by_type[kind],
        function(i) (!shared_only || is_shared(i)) && entries[i].components[component]
      )
      for component in std.objectFields(default_components)
    };
    local type_fields = {
      extension_has_networks: {
        [kind]: has_match(entries_by_type[kind], function(i) entries[i].has_network)
        for kind in types
      },
      extension_components: {
        [kind]: rollup(kind)
        for kind in types
      },
      extension_shared_components: {
        [kind]: rollup(kind, shared_only=true) {
          infrastructure_platforms:: [
            extension_entries[i].scope.platform_name
            for i in entries_by_type[kind]
            if is_shared(i) && entries[i].components.infrastructure
          ],
        }
        for kind in types
      },
    };

    type_fields + {
      entry_components(entry):: entry_state(entry).components,
      entry_uses_publication_components(entry):: publication_components(entry) != null,
      scope_fields(index)::
        local entry = entries[index];
        local scope = extension_entries[index].scope;
        type_fields + {
          extension_has_platform_peers: std.any([
            extension_entries[i].scope.platform_name != scope.platform_name &&
            extension_entries[i].scope.parent_compartment_key == scope.parent_compartment_key
            for i in entries_by_type[entry.type]
          ]),
          extension_entry_components: entry.components,
          extension_entry_uses_publication_components: entry.publication_components != null,
        },
    },
}
