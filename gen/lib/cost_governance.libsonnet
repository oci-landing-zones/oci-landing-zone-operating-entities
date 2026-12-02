local validation = import 'validation.libsonnet';
local cost_tags = import 'cost_tags.libsonnet';
local tag_names = ['tag-lz-cost-center', 'tag-lz-business-unit', 'tag-lz-owner', 'tag-lz-platform', 'tag-lz-environment', 'tag-lz-project'];
local letters = 'abcdefghijklmnopqrstuvwxyz';
local alphanumeric = letters + '0123456789';
local chars_in(text, allowed) = std.length([char for char in std.stringChars(std.asciiLower(text)) if std.length(std.findSubstr(char, allowed)) == 0]) == 0;
local valid_email(address) =
  local parts = std.split(address, '@');
  if std.length(parts) != 2 then false else
  local user_part = parts[0];
  local labels = std.split(parts[1], '.');
  std.length(address) <= 254 && std.length(user_part) > 0 && std.length(user_part) <= 64 &&
  !std.startsWith(user_part, '.') && !std.endsWith(user_part, '.') && std.length(std.findSubstr('..', user_part)) == 0 &&
  chars_in(user_part, "abcdefghijklmnopqrstuvwxyz0123456789.!#$%&'*+/=?^_`{|}~-") &&
  std.length(labels) >= 2 && std.length(labels[std.length(labels) - 1]) >= 2 && chars_in(labels[std.length(labels) - 1], letters) &&
  std.length([label for label in labels if std.length(label) == 0 || std.length(label) > 63 ||
    !chars_in(label, alphanumeric + '-') || std.startsWith(label, '-') || std.endsWith(label, '-')]) == 0;
local email_list(value, label) =
  assert std.type(value) == 'string' : label + ' must be a string';
  local separated = std.foldl(function(text, separator) std.strReplace(text, separator, ','), [';', ' ', '\t', '\r', '\n'], value);
  local addresses = [address for address in std.split(separated, ',') if address != ''];
  assert std.length([address for address in addresses if !valid_email(address)]) == 0 : label + ' must contain valid email addresses';
  std.join(',', addresses);
local name(value, label) =
  assert std.type(value) == 'string' && std.length(value) > 0 : label + ' must be a non-empty string';
  local alphabet = 'abcdefghijklmnopqrstuvwxyz';
  assert std.length(std.findSubstr(std.substr(value, 0, 1), '0123456789')) == 0 &&
         std.length([letter for letter in std.stringChars(std.asciiLower(value))
           if std.length(std.findSubstr(letter, alphabet + '0123456789_-')) == 0]) == 0 :
    label + ' must contain letters, numbers, underscores or hyphens and must not start with a number';
  value;

local budget_presets(projects) =
  local definitions = {
    'BUDGET-LANDINGZONE-KEY': { name: 'budget-landingzone', amount: 10000 },
    'BUDGET-COST-CENTER-CC12345-KEY': { name: 'budget-cost-center-cc12345', tag: { name: 'tag-lz-cost-center', value: 'CC12345' }, amount: 5000 },
    'BUDGET-BUSINESS-UNIT-IT-KEY': { name: 'budget-business-unit-it', tag: { name: 'tag-lz-business-unit', value: 'IT' }, amount: 5000 },
    'BUDGET-BUSINESS-UNIT-FINANCE-KEY': { name: 'budget-business-unit-finance', tag: { name: 'tag-lz-business-unit', value: 'Finance' }, amount: 5000 },
    'BUDGET-BUSINESS-UNIT-RETAIL-KEY': { name: 'budget-business-unit-retail', tag: { name: 'tag-lz-business-unit', value: 'Retail' }, amount: 5000 },
    'BUDGET-ENV-PROD-KEY': { name: 'budget-env-prod', tag: { name: 'tag-lz-environment', value: 'prod' }, amount: 3000 },
    'BUDGET-ENV-PREPROD-KEY': { name: 'budget-env-preprod', tag: { name: 'tag-lz-environment', value: 'preprod' }, amount: 2000 },
    'BUDGET-PROJ1-KEY': { name: 'budget-proj1', tag: { name: 'tag-lz-project', value: 'proj1' }, amount: 500 },
  };
  local safe_project(project) = std.join('', [if std.length(std.findSubstr(std.asciiLower(char), 'abcdefghijklmnopqrstuvwxyz0123456789_-')) > 0 then char else '-' for char in std.stringChars(project)]);
  definitions + {
    ['BUDGET-PROJECT-' + std.asciiUpper(safe_project(project)) + '-KEY']: {
      name: 'budget-' + safe_project(project),
      tag: { name: 'tag-lz-project', value: project },
      amount: definitions['BUDGET-PROJ1-KEY'].amount,
    }
    for project in std.set(projects)
    if project != 'proj1'
  };

{
  project_names(config)::
    local envs = if std.objectHas(config, 'environments') then config.environments else {};
    std.set(std.flattenArrays([std.objectFields(envs[env].projects) for env in std.objectFields(envs) if std.objectHas(envs[env], 'projects')])),

  normalize(raw, projects=[])::
    local label = 'config.cost_governance';
    local cfg = validation.allowed_keys(validation.object(raw, label), label, ['tags_enabled', 'default_owner_email', 'default_budget_recipent_emails', 'budgets', 'tag_value_lists', 'cost_center_assignments', 'cost_center_business_units']);
    local tags_enabled = std.get(cfg, 'tags_enabled', true);
    assert std.type(tags_enabled) == 'boolean' : label + '.tags_enabled must be a boolean';
    local assignments = validation.object(if std.objectHas(cfg, 'cost_center_assignments') then cfg.cost_center_assignments else {}, label + '.cost_center_assignments');
    local raw_units = validation.object(if std.objectHas(cfg, 'cost_center_business_units') then cfg.cost_center_business_units else {}, label + '.cost_center_business_units');
    local presets = budget_presets(projects);
    local entries = validation.object(std.get(cfg, 'budgets', {}), label + '.budgets');
    local new_keys = std.setDiff(std.objectFields(entries), std.objectFields(presets));
    assert std.length([key for key in new_keys if !std.startsWith(key, 'BUDGET-CUSTOM-') || !std.endsWith(key, '-KEY') || !chars_in(key, alphanumeric + '_-') || std.length(key) <= 18]) == 0 : label + '.budgets requires BUDGET-CUSTOM-<ID>-KEY keys for new budgets';
    local lists = validation.allowed_keys(validation.object(if std.objectHas(cfg, 'tag_value_lists') then cfg.tag_value_lists else {}, label + '.tag_value_lists'), label + '.tag_value_lists', tag_names);
    local unit_assignments = {
      [center]:
        assert center != '' && center == std.stripChars(center, ' \t\n\r') : label + '.cost_center_business_units requires non-empty cost center keys';
        local unit = raw_units[center];
        assert std.type(unit) == 'string' && unit != '' && unit == std.stripChars(unit, ' \t\n\r') : label + '.cost_center_business_units requires non-empty business unit values';
        assert !std.objectHas(lists, 'tag-lz-business-unit') || std.member(lists['tag-lz-business-unit'], unit) : label + '.cost_center_business_units must use a configured Business Unit';
        unit
      for center in std.objectFields(raw_units)
    };
    assert !std.objectHas(cfg, 'cost_center_business_units') || !std.objectHas(lists, 'tag-lz-business-unit') ||
      std.length([unit for unit in lists['tag-lz-business-unit'] if !std.member(std.objectValues(unit_assignments), unit)]) == 0 : label + ': each Business Unit must have at least one cost center';
    {
      tags_enabled: tags_enabled,
      cost_center_business_units: unit_assignments,
      assignment_buckets:: cost_tags.assignment_buckets(self.cost_center_assignments),
      cost_center_assignments: {
        [center]:
          assert center != '' && center == std.stripChars(center, ' \t\n\r') : label + '.cost_center_assignments requires non-empty cost center values';
          local rule = validation.allowed_keys(validation.object(assignments[center], label + '.cost_center_assignments.' + center), label + '.cost_center_assignments.' + center, ['platform', 'environment', 'project']);
          {
            [dimension]:
              local values = if std.objectHas(rule, dimension) then rule[dimension] else null;
              assert values == null || (std.type(values) == 'array' && std.length([v for v in values if std.type(v) != 'string' || v == '' || v != std.stripChars(v, ' \t\n\r')]) == 0) : label + '.cost_center_assignments filters must be arrays of non-empty strings or null';
              if values == null then null else std.set(values)
            for dimension in ['platform', 'environment', 'project']
          }
        for center in std.objectFields(assignments)
      },
      [if std.objectHas(cfg, 'default_owner_email') then 'default_owner_email']:
        assert std.type(cfg.default_owner_email) == 'string' && valid_email(cfg.default_owner_email) : label + '.default_owner_email must be one valid email address';
        cfg.default_owner_email,
      [if std.objectHas(cfg, 'default_budget_recipent_emails') then 'default_budget_recipent_emails']:
        local path = label + '.default_budget_recipent_emails';
        local addresses = validation.array(cfg.default_budget_recipent_emails, path, require_non_empty=true);
        assert std.all([std.type(address) == 'string' && valid_email(address) for address in addresses]) : path + ' must contain valid email addresses';
        addresses,
      tag_value_lists: {
        [tag]:
          local values = validation.array(lists[tag], label + '.tag_value_lists.' + tag);
          assert std.length(values) > 0 && std.length([v for v in values if std.type(v) != 'string' || v == '' || v != std.stripChars(v, ' \t\n\r') || std.length(std.findSubstr('\n', v)) > 0 || std.length(std.findSubstr('\r', v)) > 0]) == 0 : label + '.tag_value_lists requires non-empty string lists';
          std.set(values)
        for tag in std.objectFields(lists)
      },
      budgets: {
        [key]:
          local path = label + '.budgets.' + key;
          local entry = validation.allowed_keys(validation.object(entries[key], path), path, ['name', 'amount', 'threshold_value', 'recipients', 'tag']);
          assert !std.member(new_keys, key) || (std.objectHas(entry, 'name') && std.objectHas(entry, 'amount')) : path + ' requires name and amount';
          std.get(presets, key, {}) + entry + {
            [if std.objectHas(entry, 'tag') then 'tag']:
              local tag = validation.allowed_keys(validation.object(entry.tag, path + '.tag'), path + '.tag', ['name', 'value']);
              assert std.member(tag_names, std.get(tag, 'name')) : path + '.tag.name must be a known FinOps tag name';
              assert std.type(std.get(tag, 'value')) == 'string' && std.length(std.stripChars(tag.value, ' \t\n\r')) > 0 : path + '.tag.value must be a non-empty string';
              tag,
            [if std.objectHas(entry, 'name') then 'name']: name(entry.name, path + '.name'),
            [if std.objectHas(entry, 'amount') then 'amount']:
              assert std.type(entry.amount) == 'number' && entry.amount >= 1 && entry.amount <= 999999999999 && std.floor(entry.amount) == entry.amount :
                path + '.amount must be an integer between 1 and 999999999999';
              entry.amount,
            [if std.objectHas(entry, 'threshold_value') then 'threshold_value']:
              local threshold = entry.threshold_value;
              assert std.type(threshold) == 'number' && threshold > 0 && threshold <= 10000 &&
                     std.abs(threshold * 100 - std.floor(threshold * 100 + 0.5)) < 0.000001 :
                path + '.threshold_value must be greater than 0 and at most 10000, with up to two decimals';
              threshold,
            [if std.objectHas(entry, 'recipients') then 'recipients']: email_list(entry.recipients, path + '.recipients'),
          }
        for key in std.objectFields(entries)
      },
    },
}
