// Render ExaDB platform and project compartments in the IAM layout selected by the caller.
local cost_tags = import '../../lib/cost_tags.libsonnet';
local project_db = import 'project_db.libsonnet';

local add_children(parent, children) = {
  [parent]+: { children+: children },
};

local platform_children(inputs) =
  local product = inputs.product;
  local n = inputs.naming;
  local descriptions = inputs.descriptions;
  local scope = inputs.scope;
  local tag_key = inputs.tag_key;
  local components =
    if std.objectHas(inputs, 'components') then inputs.components
    else project_db.component_defaults;
  (if components.database then {
    [project_db.platform_db_key(product, n, scope)]: {
      name: project_db.platform_db_name(product, scope),
      description: descriptions.platform_child_compartment(scope, 'Database'),
      defined_tags: cost_tags.for_scope(inputs.config, product.code, scope.scope_name, explicit={ [tag_key]: product.tags.db }),
    },
  } else {}) +
  (if components.infrastructure then {
    [project_db.platform_infra_key(product, n, scope)]: {
      name: '%s-infra' % scope.compartment_name,
      description: descriptions.platform_child_compartment(scope, 'Infrastructure'),
      defined_tags: cost_tags.for_scope(inputs.config, product.code, scope.scope_name, explicit={ [tag_key]: product.tags.infra }),
    },
  } else {});

local project_compartment(inputs, scope, project_name) = {
  key: project_db.project_db_key_for_scope(inputs.product, inputs.naming, scope, project_name),
  parent: inputs.naming.key_global('CMP', project_db.scope_key_segments(scope) + [project_name]),
  resource: {
    name: project_db.project_db_name_for_scope(inputs.product, scope, project_name),
    description: inputs.descriptions.project_db_compartment(scope, project_name),
    defined_tags: cost_tags.for_scope(
      inputs.config, inputs.product.code, scope.scope_name, project_name,
      explicit={ [inputs.tag_key]: inputs.product.tags.project_db }
    ),
  },
};

local platform_overlay(inputs) =
  local n = inputs.naming;
  local scope = inputs.scope;
  local env = project_db.scope_key_segments(scope);
  local children = platform_children(inputs);
  local platform = {
    [scope.compartment_key]+: {
      description: inputs.descriptions.platform_compartment(scope),
      defined_tags+: { [inputs.tag_key]: inputs.product.tags.admin },
      children+: children,
    },
  };
  local shared = scope.scope_type == 'shared';
  local platform_root = add_children(n.key_global('CMP', (if shared then [] else env) + ['PLATFORM']), platform);
  add_children(
    'CMP-LANDINGZONE-KEY',
    if shared then platform_root else add_children(n.key_global('CMP', env), platform_root)
  );

local project_overlay(inputs) =
  local n = inputs.naming;
  local model = inputs.model;
  local project_children(env_key) =
    local env_scope = model.environment_scope(env_key);
    std.foldl(
      function(acc, project_name)
        local compartment = project_compartment(inputs, env_scope, project_name);
        acc + add_children(compartment.parent, { [compartment.key]: compartment.resource }),
      model.by_environment[env_key],
      {}
    );
  local environment_children = std.foldl(
    function(acc, env_key)
      local env = project_db.scope_key_segments(model.environment_scope(env_key));
      acc + add_children(
        n.key_global('CMP', env),
        add_children(n.key_global('CMP', env + ['PROJECTS']), project_children(env_key))
      ),
    std.objectFields(model.by_environment),
    {}
  );
  if std.length(model.specs) > 0 then add_children('CMP-LANDINGZONE-KEY', environment_children) else {};

{
  // Attach extension compartments to the integrated landing zone tree.
  tree(inputs):: platform_overlay(inputs) + project_overlay(inputs),

  // Published IAM carries platform children and attaches project DBs by parent_id.
  flat(inputs)::
    local product = inputs.product;
    local descriptions = inputs.descriptions;
    local tag_key = inputs.tag_key;
    {
      [platform.scope.compartment_key]: {
        local scope = platform.scope,
        name: scope.compartment_name,
        description: descriptions.platform_compartment(scope),
        parent_id: scope.parent_compartment_key,
        defined_tags: cost_tags.for_scope(inputs.config, product.code, scope.scope_name, explicit={ [tag_key]: product.tags.admin }),
        children: platform_children(inputs + { scope: scope, components: platform.components }),
      }
      for platform in inputs.platforms
    } + {
      [compartment.key]: compartment.resource + { parent_id: compartment.parent }
      for spec in inputs.projects
      for compartment in [project_compartment(inputs, spec.scope, spec.project_name)]
    },
}
