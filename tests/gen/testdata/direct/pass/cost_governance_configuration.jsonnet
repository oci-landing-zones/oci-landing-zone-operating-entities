// FinOps configuration preserves required values, editable budgets, and cost-allocation metadata.
// contains: "configuration_contracts": true
local lz = import 'gen/landing_zone.libsonnet';
local prefix = 'tagns-lz-cost-governance.tag-lz-';
local ns = 'TAGNS-LZ-COST-GOVERNANCE-KEY';
local render(settings, projects={}) = lz({
  cis_level: 1,
  hub: { kind: 'hub_e', network: { vcn: '10.0.0.0/21' } },
  environments: { prod: { projects: projects }, preprod: { projects: projects }, qa: {} },
  cost_governance: settings,
}).governance;
local base = render({});
local required = render({ tags_enabled: true, default_owner_email: 'owner@example.com' });
local tags = required.tags_configuration.namespaces[ns].tags;
local custom = render({
  tags_enabled: true,
  default_owner_email: 'owner@example.com',
  default_budget_recipent_emails: ['finops@example.com', 'owner@example.com'],
  tag_value_lists: { 'tag-lz-business-unit': ['IT'], 'tag-lz-cost-center': ['CC900'] },
  cost_center_business_units: { CC900: 'IT' },
  budgets: {
    'BUDGET-LANDINGZONE-KEY': {
      name: 'budget-team', amount: 12500,
      threshold_value: 125.5,
      recipients: 'overridden@example.com',
    },
    'BUDGET-ENV-PROD-KEY': {
      tag: { name: 'tag-lz-environment', value: 'shared' },
    },
    'BUDGET-ENV-PREPROD-KEY': {},
    'BUDGET-CUSTOM-TEAM-KEY': {
      name: 'budget-cc900', amount: 900,
      tag: { name: 'tag-lz-cost-center', value: 'CC900' },
      threshold_value: 95,
    },
    'BUDGET-CUSTOM-QA-KEY': {
      name: 'budget-qa', amount: 400,
      tag: { name: 'tag-lz-environment', value: 'qa' },
    },
  },
}, { payments: {} });
local budgets = custom.budgets_configuration.budgets;
local landingzone = budgets['BUDGET-LANDINGZONE-KEY'];
local budget_tags = budgets['BUDGET-ENV-PROD-KEY'].defined_tags;
local per_budget = render({ budgets: { 'BUDGET-LANDINGZONE-KEY': {
  recipients: 'finops@example.com,owner@example.com',
} } });
assert !std.objectHas(base, 'budgets_configuration');
assert !std.objectHas(render({ budgets: {} }), 'budgets_configuration');
assert custom.budgets_configuration.default_defined_tags[prefix + 'platform'] == 'governance';
assert landingzone.defined_tags[prefix + 'platform'] == 'governance';
assert std.length(std.objectFields(tags)) == 6;
assert std.foldl(function(ok, key)
  local tag = tags[key];
  local defaults = std.objectValues(tag.tag_defaults);
  ok && std.length(defaults) == 1 && defaults[0].is_user_required &&
    defaults[0].compartment_ids == ['CMP-LANDINGZONE-KEY'] &&
    defaults[0].default_value == (if key == 'TAG-LZ-OWNER-KEY' then 'owner@example.com' else if key == 'TAG-LZ-PROJECT-KEY' then 'notapplicable' else 'tobedefined'),
  std.objectFields(tags), true);
assert std.foldl(function(ok, tag) ok && std.objectValues(tag.tag_defaults)[0].is_user_required,
  std.objectValues(base.tags_configuration.namespaces[ns].tags), true);
assert !std.objectHas(required.tags_configuration.namespaces['TAGNS-LZ-ROLE-KEY'].tags['TAG-LZ-ROLE-KEY'], 'tag_defaults');
assert landingzone.name == 'budget-team' && landingzone.amount == 12500;
assert landingzone.target.values == ['CMP-LANDINGZONE-KEY'];
assert landingzone.alert_rule.threshold_value == 125.5 && landingzone.alert_rule.name == 'budget-team-125-5';
assert std.length(std.findSubstr('125.5%', landingzone.alert_rule.message)) == 1;
assert landingzone.alert_rule.recipients == 'overridden@example.com';
assert budgets['BUDGET-ENV-PROD-KEY'].alert_rule.recipients == 'finops@example.com,owner@example.com';
assert budgets['BUDGET-CUSTOM-TEAM-KEY'].alert_rule.recipients == 'finops@example.com,owner@example.com';
assert per_budget.budgets_configuration.budgets['BUDGET-LANDINGZONE-KEY'].alert_rule.recipients == 'finops@example.com,owner@example.com';
assert !std.objectHas(budgets, 'BUDGET-PROJ1-KEY') && !std.objectHas(budgets, 'BUDGET-COST-CENTER-CC12345-KEY');
assert !std.objectHas(budgets, 'BUDGET-BUSINESS-UNIT-FINANCE-KEY') && !std.objectHas(budgets, 'BUDGET-BUSINESS-UNIT-RETAIL-KEY');
assert !std.objectHas(budgets, 'BUDGET-PROJECT-PAYMENTS-KEY');
local project_budget = render({
  budgets: { 'BUDGET-PROJECT-PAYMENTS-KEY': {} },
}, { payments: {} }).budgets_configuration.budgets;
assert std.objectFields(project_budget) == ['BUDGET-PROJECT-PAYMENTS-KEY'];
assert project_budget['BUDGET-PROJECT-PAYMENTS-KEY'].target.values == [prefix + 'project.payments'];
assert project_budget['BUDGET-PROJECT-PAYMENTS-KEY'].amount == 500;
assert project_budget['BUDGET-PROJECT-PAYMENTS-KEY'].alert_rule.threshold_value == 80;
assert budgets['BUDGET-CUSTOM-TEAM-KEY'].target == { type: 'TAG', values: [prefix + 'cost-center.CC900'] };
assert budgets['BUDGET-CUSTOM-TEAM-KEY'].amount == 900 && budgets['BUDGET-CUSTOM-TEAM-KEY'].alert_rule.threshold_value == 95;
assert custom.tags_configuration.namespaces[ns].tags['TAG-LZ-COST-CENTER-KEY'].valid_values == ['CC900', 'tobedefined'];
assert custom.tags_configuration.namespaces[ns].tags['TAG-LZ-BUSINESS-UNIT-KEY'].valid_values == ['IT', 'tobedefined'];
// A budget's allocation labels describe the budget resource, not the spend it measures.
assert budget_tags[prefix + 'environment'] == 'shared' && budget_tags[prefix + 'platform'] == 'governance';
assert budgets['BUDGET-ENV-PROD-KEY'].target == { type: 'TAG', values: [prefix + 'environment.shared'] };
assert budgets['BUDGET-ENV-PROD-KEY'].amount == 3000 && budgets['BUDGET-ENV-PROD-KEY'].name == 'budget-env-prod';
assert budgets['BUDGET-ENV-PREPROD-KEY'].target.values == [prefix + 'environment.preprod'];
assert budgets['BUDGET-CUSTOM-QA-KEY'].target.values == [prefix + 'environment.qa'];
assert std.member(custom.tags_configuration.namespaces[ns].tags['TAG-LZ-ENVIRONMENT-KEY'].valid_values, 'qa');
local replacement_settings = {
  budgets: {
    'BUDGET-CUSTOM-PROD-KEY': {
      name: 'budget-production', amount: 4500,
      tag: { name: 'tag-lz-environment', value: 'prod' },
    },
  },
};
local replaced = render(replacement_settings).budgets_configuration.budgets;
assert std.objectFields(replaced) == ['BUDGET-CUSTOM-PROD-KEY'];
assert replaced['BUDGET-CUSTOM-PROD-KEY'].target.values == [prefix + 'environment.prod'];
assert !std.objectHas(render(replacement_settings + { tags_enabled: false }), 'budgets_configuration');
local compartment = render({
  budgets: replacement_settings.budgets + {
    'BUDGET-CUSTOM-LANDINGZONE-KEY': { name: 'budget-custom-landingzone', amount: 6500 },
  },
  tags_enabled: false,
}).budgets_configuration.budgets;
assert std.objectFields(compartment) == ['BUDGET-CUSTOM-LANDINGZONE-KEY'];
assert compartment['BUDGET-CUSTOM-LANDINGZONE-KEY'].target == { type: 'COMPARTMENT', values: ['CMP-LANDINGZONE-KEY'] };
{ configuration_contracts: true }
