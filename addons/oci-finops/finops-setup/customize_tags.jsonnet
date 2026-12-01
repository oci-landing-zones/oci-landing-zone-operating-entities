local iam = import 'templates/iam.libsonnet';
local network = import 'templates/network.libsonnet';
local cost_governance = import '../../../gen/lib/cost_governance.libsonnet';
local cost_tags = import '../../../gen/lib/cost_tags.libsonnet';

function(config, environment)
  assert std.type(config) == 'object' && std.objectHas(config, 'cost_governance') : 'FinOps tagging requires config.cost_governance';
  assert std.type(environment) == 'string' && (environment == 'shared' ||
                                               (std.objectHas(config, 'environments') && std.objectHas(config.environments, environment))) :
         'FinOps environment must be shared or an environment in config.environments';
  local governance = cost_governance.normalize({ tag_resource_labels: true } + config.cost_governance, projects=cost_governance.project_names(config));
  assert !governance.tag_resource_labels || std.objectHas(governance, 'owner_email') : 'FinOps tagging requires cost_governance.owner_email';
  local tag_config = { cost_governance: governance };
  local iam_tags = cost_tags.for_scope(tag_config, 'iam', environment);
  local database_tags = cost_tags.for_scope(tag_config, 'finops', environment);
  local scope_tags = [
    cost_tags.for_scope(tag_config, 'iam'),
    cost_tags.for_scope(tag_config, 'network'),
    cost_tags.for_scope(tag_config, 'security'),
    cost_tags.for_scope(tag_config, 'network', environment),
    iam_tags,
    database_tags,
  ];
  local unassigned = [tags for tags in scope_tags if
  tags['tagns-lz-cost-governance.tag-lz-cost-center'] == 'tobedefined' ||
  tags['tagns-lz-cost-governance.tag-lz-business-unit'] == 'tobedefined'];
  assert !governance.tag_resource_labels || std.length(unassigned) == 0 :
         'FinOps tagging requires complete cost center and Business Unit assignments for shared and selected environment/platform scopes';
  {
    'finops_iam.auto.tfvars.json': iam(tag_config, environment),
    'finops_network.auto.tfvars.json': network(tag_config, environment),
    'finops_adb.auto.tfvars.json': {
      enable_cost_governance_tags: governance.tag_resource_labels,
      defined_tags: iam_tags,
      database_defined_tags: database_tags,
    },
  }
