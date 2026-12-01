local cost_budgets = import '../lib/cost_budgets.libsonnet';
local cost_tags = import '../lib/cost_tags.libsonnet';
local cost_governance = import '../lib/cost_governance.libsonnet';

function(config, n)
  local settings = std.get(config, 'cost_governance');
  local enabled = cost_tags.enabled(config);
  local budgets = if settings == null then null else cost_budgets(
    config=config,
    overrides=settings.budgets,
    recipients=std.get(settings, 'budget_recipients'),
    excluded=settings.exclude_budgets,
    projects=cost_governance.project_names(config),
    additional=settings.additional_budgets,
  );
  local namespace = n.display_global('tagns', ['cost', 'governance']);
  local owner = if settings == null then null else std.get(settings, 'owner_email');
  local tag(parts, description, defaults, required_values=[], fallback='tobedefined') =
    local key = n.key_global('TAG', parts);
    local name = n.display_global('tag', parts);
    {
      [key]: {
        name: name,
        description: description,
        is_cost_tracking: false,
        is_retired: false,
        valid_values:
          local base = if parts == ['OWNER'] && owner != null then [owner]
          else std.get(settings.tag_value_lists, name, defaults);
          local target_prefix = namespace + '.' + name + '.';
          local targeted_values = [
            std.substr(target, std.length(target_prefix), std.length(target) - std.length(target_prefix))
            for budget in std.objectValues(budgets.budgets)
            if budget.target.type == 'TAG'
            for target in budget.target.values
            if std.startsWith(target, target_prefix)
          ];
          base + std.set([value for value in required_values + [fallback] + targeted_values if !std.member(base, value)]),
        tag_defaults: {
          [key + '-REQUIRED']: {
            compartment_ids: ['CMP-LANDINGZONE-KEY'],
            default_value: fallback,
            is_user_required: settings.require_tag_values,
          },
        },
      },
    };
  local platform_values = ['tobedefined', 'network', 'security', 'observability', 'iam', 'governance', 'oke', 'ocvs', 'exacs', 'exacc', 'ebs', 'hpc', 'finops', 'ai-services', 'apps'];
  local environment_values = std.set(['tobedefined', 'shared', 'prod', 'preprod', 'dev', 'staging', 'test'] + std.objectFields(config.environments));
  local project_values = std.set(['notapplicable', 'proj1', 'proj2'] + cost_governance.project_names(config));
  {
    tags_configuration: {
      default_compartment_id: 'TENANCY-ROOT',
      namespaces: {
        [if enabled then n.key_global('TAGNS', ['COST', 'GOVERNANCE'])]: {
          name: namespace,
          description: 'Cost governance tags for FinOps reporting.',
          is_retired: false,
          tags:
            tag(['COST', 'CENTER'],
                'Cost center responsible for the resource.',
                ['tobedefined', 'CC12345'],
                std.objectFields(settings.cost_center_assignments)) +
            tag(['PLATFORM'], 'Platform associated with the resource.', platform_values, platform_values) +
            tag(['ENVIRONMENT'], 'Deployment environment associated with the resource.', environment_values, environment_values) +
            tag(['OWNER'],
                'Person or team accountable for the resource.',
                ['tobedefined', 'email.address@example.com'],
                required_values=['tobedefined'],
                fallback=if owner == null then 'tobedefined' else owner) +
            tag(['BUSINESS', 'UNIT'],
                'Business unit responsible for the resource.',
                ['tobedefined', 'IT', 'Finance', 'Retail'],
                std.objectValues(settings.cost_center_business_units)) +
            tag(['PROJECT'], 'Project associated with the resource.', project_values, project_values, fallback='notapplicable'),
        },
        [n.key_global('TAGNS', ['ROLE'])]: {
          name: n.display_global('tagns', ['role']),
          description: 'Tag namespace for Tag Based Access Controls of Landing Zone Roles.',
          is_retired: false,
          tags: {
            [n.key_global('TAG', ['ROLE'])]: {
              name: n.display_global('tag', ['role']),
              description: 'Tag used to identify different administrative roles within the Landing Zone, across network and security compartments',
              is_cost_tracking: false,
              is_retired: false,
            },
          },
        },
      },
    },
    [if budgets != null then 'budgets_configuration']: budgets,
  }
