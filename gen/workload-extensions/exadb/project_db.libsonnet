// Resolve ExaDB component and project placement and supply consistent compartment identities.
local labels = import '../../labels.libsonnet';
local collections = import '../../lib/collections.libsonnet';
local validation = import '../../lib/validation.libsonnet';

// Resolve either a qualified environment key or its unambiguous short name.
local environment_lookup(scope_config) =
  local qualified = std.get(scope_config, 'environment_entries', {}, inc_hidden=false);
  local unqualified = std.get(scope_config, 'environment_entries_by_env_name', {}, inc_hidden=false);
  function(key)
    if std.objectHas(qualified, key) then qualified[key]
    else std.get(unqualified, key, inc_hidden=false);

local qualify_project_map(projects, lookup) = {
  [if entry == null then key else entry.qualified_name]: projects[key]
  for key in std.objectFields(projects)
  for entry in [lookup(key)]
};

local project_specs(by_environment, scope_for) = [
  local scope = scope_for(env_name);
  {
    env_key: env_name,
    env_name: scope.scope_name,
    qualified_name: env_name,
    project_name: project_name,
    scope: scope,
  }
  for env_name in std.objectFields(by_environment)
  for project_name in by_environment[env_name]
];

{
  component_defaults:: { infrastructure: true, database: true },

  normalize_components(product, cfg, inferred=null)::
    local has_components = std.objectHas(cfg, 'components') && cfg.components != null;
    assert !has_components :
           '%s components is not supported' % product.code;
    local base_components =
      if inferred != null then inferred
      else self.component_defaults;
    local components = base_components;
    local invalid = [
      key
      for key in std.objectFields(components)
      if std.type(components[key]) != 'boolean'
    ];
    assert std.length(invalid) == 0 :
           '%s placement.%s must be a boolean' % [product.code, invalid[0]];
    assert components.infrastructure || components.database :
           '%s placement must include infrastructure or database' % product.code;
    components,

  scope_key_segments(scope)::
    if std.objectHas(scope, 'key_segments') then scope.key_segments else [scope.scope_name],

  scope_name_segments(scope)::
    if std.objectHas(scope, 'name_segments') then scope.name_segments else [scope.scope_name],

  scope_qualified_name(scope)::
    if std.objectHas(scope, 'qualified_name') then scope.qualified_name else scope.scope_name,

  platform_db_key(product, n, scope)::
    n.key_global('CMP', $.scope_key_segments(scope) + [scope.platform_name, 'DB']),

  platform_db_name(product, scope)::
    '%s-db' % scope.compartment_name,

  platform_infra_key(product, n, scope)::
    n.key_global('CMP', $.scope_key_segments(scope) + [scope.platform_name, 'INFRA']),

  project_db_key_for_scope(product, n, scope, project_name)::
    n.key_global('CMP', $.scope_key_segments(scope) + [
      project_name,
      std.asciiUpper(product.code),
      'DB',
    ]),

  project_db_name_for_scope(product, scope, project_name)::
    'cmp-lz-%s-%s-%s-db' % [
      std.join('-', [std.asciiLower(s) for s in $.scope_name_segments(scope)]),
      std.asciiLower(project_name),
      product.code,
    ],

  // Combine project placements from all selected platforms in the publication.
  publication_specs(entries, product, topo)::
    local lookup = environment_lookup(
      if std.length(entries) > 0 then std.get(entries[0], 'scope_config', {}, inc_hidden=false)
      else {}
    );
    local entry_project_db_map(entry) =
      local params = entry.platform_config.extension.params;
      if std.objectHas(params, 'project_db_compartments')
         && params.project_db_compartments != null then
        if entry.scope.scope_type == 'shared' then
          qualify_project_map(params.project_db_compartments, lookup)
        else
          { [$.scope_qualified_name(entry.scope)]: params.project_db_compartments }
      else {};
    local merged_project_db_map = std.foldl(
      function(acc, entry)
        local entry_map = entry_project_db_map(entry);
        acc + {
          [env_name]:
            (if std.objectHas(acc, env_name) then acc[env_name] else [])
            + entry_map[env_name]
          for env_name in std.objectFields(entry_map)
        },
      entries,
      {}
    );
    local project_db_compartments = {
      [env_name]: collections.unique(merged_project_db_map[env_name])
      for env_name in std.objectFields(merged_project_db_map)
    };
    local scope_for(env_key) =
      local platform_scopes = [
        entry.scope
        for entry in entries
        if entry.scope.scope_type == 'environment' && $.scope_qualified_name(entry.scope) == env_key
      ];
      local env_entry = lookup(env_key);
      if std.length(platform_scopes) > 0 then platform_scopes[0]
      else if env_entry != null && topo != null then topo.env_platform(env_entry, product.code)
      else if topo != null then topo.env_platform(env_key, product.code)
      else error 'cannot resolve project DB environment scope %s' % env_key;
    project_specs(project_db_compartments, scope_for),

  raw_project_db_map(product, scope, cfg)::
    local projects = std.get(cfg, 'project_db_compartments', inc_hidden=false);
    if projects == null then {} else
    assert std.member(['exacc', 'exacs'], product.code) : 'Unsupported ExaDB product: %s' % product.code;
    if scope.scope_type == 'shared' then
      assert std.type(projects) == 'object' : '%s project_db_compartments must be an object when set on shared platforms' % product.code;
      projects
    else
      assert std.type(projects) == 'array' : '%s project_db_compartments must be an array when set on environment platforms' % product.code;
      { [$.scope_qualified_name(scope)]: projects },

  validate_project_db_map(product, raw_project_db_compartments)::
    validation.string_array_map(
      raw_project_db_compartments,
      '%s project_db_compartments' % product.code
    ),

  normalize(inputs)::
    local product = inputs.product;
    local scope = inputs.scope;
    local scope_config = std.get(inputs, 'scope_config', {}, inc_hidden=false);
    local lookup = environment_lookup(scope_config);
    local raw_project_db_compartments = qualify_project_map(
      self.validate_project_db_map(product, self.raw_project_db_map(product, scope, inputs.cfg)),
      lookup
    );
    local components =
      if std.objectHas(inputs, 'components') then inputs.components
      else self.normalize_components(product, inputs.cfg);
    assert components.database || std.length(std.objectFields(raw_project_db_compartments)) == 0 :
           '%s project_db_compartments require database placement' % product.code;
    local extension_has_networks =
      if std.objectHas(scope_config, 'extension_has_networks') then scope_config.extension_has_networks
      else {};
    local exacs_has_platform_network =
      std.objectHas(extension_has_networks, product.code) && extension_has_networks[product.code];
    assert product.code != 'exacs' ||
           std.length(std.objectFields(raw_project_db_compartments)) == 0 ||
           exacs_has_platform_network :
           'exacs project_db_compartments require an ExaCS platform network for AVMC placement';

    local by_environment = {
      [env_name]: collections.unique(raw_project_db_compartments[env_name])
      for env_name in std.objectFields(raw_project_db_compartments)
    };
    local environment_projects =
      if std.objectHas(scope_config, 'environment_projects') then scope_config.environment_projects
      else if std.objectHas(scope_config, 'projects') && scope.scope_type == 'environment' then
        { [$.scope_qualified_name(scope)]: scope_config.projects }
      else {};
    local environment_labels =
      if std.objectHas(scope_config, 'environment_labels') then scope_config.environment_labels
      else {};
    local exacs_unknown_envs = [
      env_name
      for env_name in std.objectFields(by_environment)
      if product.code == 'exacs' && !std.objectHas(environment_projects, env_name)
    ];
    assert std.length(exacs_unknown_envs) == 0 :
           'exacs project_db_compartments must reference defined environments: %s' %
           std.join(', ', exacs_unknown_envs);

    local unknown_projects = std.flattenArrays([
      [
        project_name
        for project_name in by_environment[env_name]
        if !std.member(environment_projects[env_name], project_name)
      ]
      for env_name in std.objectFields(by_environment)
    ]);
    assert std.length(unknown_projects) == 0 :
           '%s project_db_compartments must reference projects defined in the same environment: %s' % [
      product.code,
      std.join(', ', unknown_projects),
    ];
    local environment_scope(env_name) =
      local env_entry = lookup(env_name);
      local env_label =
        if std.objectHas(environment_labels, env_name) then environment_labels[env_name]
        else { scope_title: labels.title_case(env_name), scope_long_title: labels.title_case(env_name) };
      if scope.scope_type == 'environment' && $.scope_qualified_name(scope) == env_name then scope
      else if env_entry != null then scope {
        scope_type: 'environment',
        scope_name: env_entry.env_name,
        qualified_name: env_entry.qualified_name,
        key_segments: env_entry.key_segments,
        display_segments: env_entry.display_segments,
        name_segments: env_entry.name_segments,
        compartment_segments: env_entry.compartment_segments,
        dns_segments: env_entry.dns_segments,
        scope_title: env_label.scope_title,
        scope_long_title: env_label.scope_long_title,
      }
      else scope {
        scope_type: 'environment',
        scope_name: env_name,
        qualified_name: env_name,
        key_segments: [env_name],
        display_segments: [env_label.scope_title],
        name_segments: [env_name],
        compartment_segments: [env_name],
        scope_title: env_label.scope_title,
        scope_long_title: env_label.scope_long_title,
      };

    {
      by_environment: by_environment,
      scope_key: $.scope_qualified_name(scope),
      scope_project_names:
        if std.objectHas(by_environment, $.scope_qualified_name(scope)) then
          by_environment[$.scope_qualified_name(scope)]
        else [],

      environment_scope(env_name):: environment_scope(env_name),

      specs: project_specs(by_environment, environment_scope),
    },
}
