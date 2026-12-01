local cost_tags = import 'cost_tags.libsonnet';

function(config)
  local prefix = 'tagns-lz-cost-governance.';
  local settings = std.get(config, 'cost_governance', {});
  local entries = std.get(settings, 'budgets', {});
  local default_recipients = std.join(',', std.get(settings, 'default_budget_recipent_emails', ['email.address@example.com']));
  local tags_enabled = cost_tags.enabled(config);
  local active_keys = [key for key in std.objectFields(entries) if tags_enabled || !std.objectHas(entries[key], 'tag')];
  local target(budget) = if std.objectHas(budget, 'tag') then prefix + budget.tag.name + '.' + budget.tag.value else 'CMP-LANDINGZONE-KEY';
  local targets = [target(entries[key]) for key in active_keys];
  assert std.length(std.set(targets)) == std.length(targets) :
    'Duplicate active budget targets in config.cost_governance: ' +
    std.join(', ', [t for t in std.set(targets) if std.count(targets, t) > 1]);
  cost_tags.field(config, 'governance', field='default_defined_tags') + {
    budgets: {
      [key]:
        local budget = entries[key];
        local threshold = std.get(budget, 'threshold_value', 80);
        local is_compartment = !std.objectHas(budget, 'tag');
        local scope = if is_compartment then 'compartment cmp-landingzone and its child compartments' else '%s=%s' % [budget.tag.name, budget.tag.value];
        {
          name: budget.name,
          description: 'Monthly budget for %s.' % scope,
          amount: budget.amount,
          target: {
            type: if is_compartment then 'COMPARTMENT' else 'TAG',
            values: [target(budget)],
          },
          schedule: {
            reset_period: 'MONTHLY',
            processing_period_type: 'MONTH',
            day_of_month_to_begin: 1,
          },
          alert_rule: {
            name: budget.name + '-' + std.strReplace(std.toString(threshold), '.', '-'),
            threshold_metric: 'ACTUAL',
            threshold_type: 'PERCENTAGE',
            threshold_value: threshold,
            recipients: std.get(budget, 'recipients', default_recipients),
            message: 'Actual spending for %s has reached %s%% of the monthly budget.' % [scope, std.toString(threshold)],
          },
        } + cost_tags.field(
          config,
          'governance',
          explicit=if !tags_enabled || is_compartment || std.member(['tag-lz-platform', 'tag-lz-environment'], budget.tag.name) then {}
          else { [prefix + budget.tag.name]: budget.tag.value },
        )
      for key in active_keys
    },
  }
