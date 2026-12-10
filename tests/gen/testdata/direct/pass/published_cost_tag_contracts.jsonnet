// Representative published inputs keep valid cost tags, IAM role tags, and the agreed budget defaults.
// contains: "published_contracts": true
local prefix = 'tagns-lz-cost-governance.tag-lz-';
local governance = import 'blueprints/one-oe/runtime/one-stack/oneoe_governance.json';
local definitions = governance.tags_configuration.namespaces['TAGNS-LZ-COST-GOVERNANCE-KEY'].tags;
local allowed = { [prefix + std.substr(tag.name, 7, std.length(tag.name) - 7)]: tag.valid_values for tag in std.objectValues(definitions) };
local required = std.objectFields(allowed);
local valid(tags) = std.foldl(function(ok, key) ok && std.objectHas(tags, key) && std.member(allowed[key], tags[key]), required, true);
local collections = [
  'compartments', 'children', 'groups', 'dynamic_groups', 'identity_domains', 'supplied_policies',
  'vcns', 'subnets', 'route_tables', 'security_lists', 'network_security_groups',
  'internet_gateways', 'nat_gateways', 'service_gateways', 'dynamic_routing_gateways',
  'drg_attachments', 'drg_route_tables', 'drg_route_distributions', 'l7_load_balancers',
  'network_firewalls', 'network_firewall_policies', 'nlbs', 'remote_peering_connections',
  'alarms', 'event_rules', 'log_groups', 'service_logs', 'topics', 'buckets', 'service_connectors',
  'targets', 'host_recipes', 'host_targets', 'recipes', 'security_zones', 'vaults', 'keys',
  'clusters', 'node_pools', 'worker_pools', 'virtual_node_pools',
];
local check(value, path=[]) =
  if std.type(value) == 'array' then std.foldl(function(ok, item) ok && check(item, path), value, true)
  else if std.type(value) != 'object' then true
  else
    local resource = (std.length(path) > 1 && std.member(collections, path[std.length(path) - 2])) ||
      (std.length(path) > 0 && std.member(['default_security_list', 'cluster_configuration'], path[std.length(path) - 1]));
    local node = std.length(path) > 1 && path[std.length(path) - 2] == 'worker_pools';
    (!resource || (std.objectHas(value, 'defined_tags') && valid(value.defined_tags))) &&
    (!node || (std.objectHas(value, 'node_defined_tags') && valid(value.node_defined_tags))) &&
    std.foldl(function(ok, key) ok && check(value[key], path + [key]), std.objectFields(value), true);
// Explicit imports fail when a selected artifact disappears; there is no exists-and-skip path.
local networks = [
  import 'blueprints/one-oe/runtime/one-stack/oneoe_network_hub_a.json',
  import 'blueprints/one-oe/runtime/one-stack/oneoe_network_hub_b.json',
  import 'blueprints/one-oe/runtime/one-stack/oneoe_network_hub_c.json',
  import 'blueprints/one-oe/runtime/one-stack/oneoe_network_hub_c_backends.json',
  import 'blueprints/one-oe/runtime/one-stack/oneoe_network_hub_e.json',
];
local observability = [
  import 'blueprints/one-oe/runtime/one-stack/oneoe_observability_cis1.json',
  import 'blueprints/one-oe/runtime/one-stack/oneoe_observability_cis2.json',
];
local iam = import 'blueprints/one-oe/runtime/one-stack/oneoe_iam.json';
local samples = networks + observability + [
  iam,
  import 'blueprints/one-oe/runtime/one-stack/oneoe_security_cis1.json',
  import 'blueprints/one-oe/runtime/one-stack/oneoe_security_cis2.json',
];
assert std.foldl(function(ok, doc) ok && check(doc), samples, true);
assert std.length(std.objectFields(definitions)) == 6;
assert std.foldl(function(ok, key)
  local tag = definitions[key];
  local defaults = std.objectValues(tag.tag_defaults);
  ok && std.length(defaults) == 1 && defaults[0].is_user_required == false &&
    defaults[0].compartment_ids == ['CMP-LANDINGZONE-KEY'] &&
    defaults[0].default_value == (if key == 'TAG-LZ-PROJECT-KEY' then 'notapplicable' else 'tobedefined'),
  std.objectFields(definitions), true);
local budgets = governance.budgets_configuration.budgets;
assert std.objectFields(budgets) == ['BUDGET-LANDINGZONE-KEY'];
local budget = budgets['BUDGET-LANDINGZONE-KEY'];
assert budget.target == { type: 'COMPARTMENT', values: ['CMP-LANDINGZONE-KEY'] };
assert budget.amount == 10000;
assert valid(budget.defined_tags);
assert budget.defined_tags[prefix + 'environment'] == 'shared' && budget.defined_tags[prefix + 'platform'] == 'governance';
assert budget.schedule == { reset_period: 'MONTHLY', processing_period_type: 'MONTH', day_of_month_to_begin: 1 };
assert budget.alert_rule.threshold_metric == 'ACTUAL' && budget.alert_rule.threshold_type == 'PERCENTAGE';
assert budget.alert_rule.threshold_value == 80 && budget.alert_rule.recipients == 'email.address@example.com';
assert !std.objectHas(governance.tags_configuration, 'default_defined_tags');
{ published_contracts: true }
