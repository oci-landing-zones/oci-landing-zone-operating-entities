// The standalone FinOps inputs share customer mappings while preserving shared scopes and topology.
// contains: "finops_customer_tag_mapping": true
local customize = import 'addons/oci-finops/finops-setup/customize_tags.jsonnet';
local published = import 'addons/oci-finops/finops-setup/published_inputs.jsonnet';
local config = import 'tests/addons/testdata/finops_qa.jsonnet';
local prefix = 'tagns-lz-cost-governance.tag-lz-';
local qa = customize(config, 'qa');
local shared = customize(config, 'shared');
local disabled = customize(config + { cost_governance: { enable_tags: false } }, 'qa');
local no_labels = customize(config + { cost_governance: { enable_tags: true, tag_resource_labels: false } }, 'qa');
local maps(value) =
  if std.type(value) == 'array' then std.flattenArrays([maps(item) for item in value])
  else if std.type(value) != 'object' then []
  else std.flattenArrays([
    if std.member(['defined_tags', 'default_defined_tags'], key) && std.type(value[key]) == 'object' then [value[key]] else maps(value[key])
    for key in std.objectFields(value)
  ]);
local topology(value) =
  if std.type(value) == 'array' then [topology(item) for item in value]
  else if std.type(value) != 'object' then value
  else {
    [key]: topology(value[key])
    for key in std.objectFields(value)
    if !std.member(['defined_tags', 'default_defined_tags'], key)
  };
local network = qa['finops_network.auto.tfvars.json'];
local network_config = network.network_configuration;
local categories = network_config.network_configuration_categories;
local network_maps = maps(network);
assert std.length(network_maps) == 30;
assert std.length([tags for tags in network_maps if tags[prefix + 'environment'] == 'qa']) == 9;
assert std.length([tags for tags in network_maps if tags[prefix + 'environment'] == 'shared']) == 21;
assert std.length(maps(qa['finops_iam.auto.tfvars.json'])) == 12;
assert std.foldl(function(ok, tags)
  ok && tags[prefix + 'owner'] == 'qa.owner@example.test' &&
    tags[prefix + 'cost-center'] == (if tags[prefix + 'environment'] == 'shared' then 'SHARED' else 'QA_NETWORK'),
  network_maps, true);
assert std.foldl(function(ok, tags) ok && tags[prefix + 'environment'] == 'shared', maps(shared), true);
assert disabled['finops_adb.auto.tfvars.json'] == {
  enable_cost_governance_tags: false, defined_tags: {}, database_defined_tags: {},
};
assert no_labels == disabled;
assert maps(disabled['finops_network.auto.tfvars.json']) == [];
assert maps(disabled['finops_iam.auto.tfvars.json']) == [];
assert published['finops_network.auto.tfvars.json'] == (import 'addons/oci-finops/finops-setup/finops_network.auto.tfvars.json');
assert published['finops_iam.auto.tfvars.json'] == (import 'addons/oci-finops/finops-setup/finops_iam.auto.tfvars.json');
local sample_iam = published['finops_iam.auto.tfvars.json'];
local sample_root = sample_iam.compartments_configuration.compartments['CMP-LANDINGZONE-P-KEY'];
local sample_finops = sample_root.children['CMP-LZP-PLATFORM-KEY'].children['CMP-LZP-PLATFORM-FINOPS-KEY'].defined_tags;
local sample_group = sample_iam.groups_configuration.groups['GRP-LZP-PLATFORM-FINOPS-ADMINS'].defined_tags;
assert sample_root.defined_tags[prefix + 'environment'] == 'shared' && sample_root.defined_tags[prefix + 'platform'] == 'iam';
assert sample_finops[prefix + 'environment'] == 'prod' && sample_finops[prefix + 'platform'] == 'finops';
assert sample_group[prefix + 'environment'] == 'prod' && sample_group[prefix + 'platform'] == 'iam';
assert std.all([sample_group[prefix + field] == 'tobedefined' for field in ['owner', 'cost-center', 'business-unit']]);
assert std.all([
  topology(published[file]) == disabled[file] && topology(qa[file]) == disabled[file]
  for file in std.objectFields(published)
]);
assert qa['finops_adb.auto.tfvars.json'].defined_tags[prefix + 'cost-center'] == 'QA_IAM';
assert qa['finops_adb.auto.tfvars.json'].database_defined_tags[prefix + 'cost-center'] == 'QA_DATABASE';
// Networking v0.9.0 gives category and module defaults precedence over resource tags.
local network_tags(resource, category) =
  resource.defined_tags + std.get(category, 'category_defined_tags', {}) + std.get(network_config, 'default_defined_tags', {});
local hub_drg = categories.shared.non_vcn_specific_gateways.dynamic_routing_gateways['DRG-FRA-LZP-HUB-KEY'];
local finops_vcn = categories.finops.vcns['VCN-FRA-LZP-P-FINOPS-KEY'];
local hub_tags = network_tags(hub_drg, categories.shared);
local vcn_tags = network_tags(finops_vcn, categories.finops);
local subnet_tags = network_tags(finops_vcn.subnets['SSN-FRA-LZP-P-DB-KEY'], categories.finops);
local attachment_tags = network_tags(hub_drg.drg_attachments['DRGATT-FRA-LZP-P-FINOPS-VCN-KEY'], categories.shared);
assert hub_tags[prefix + 'environment'] == 'shared' && hub_tags[prefix + 'cost-center'] == 'SHARED';
assert std.all([
  tags[prefix + 'environment'] == 'qa' && tags[prefix + 'cost-center'] == 'QA_NETWORK'
  for tags in [vcn_tags, subnet_tags, attachment_tags]
]);
// IAM v0.3.5 uses section defaults only for resources without defined tags.
local iam_tags(resource, section) =
  if std.get(resource, 'defined_tags') == null then section.default_defined_tags else resource.defined_tags;
local iam = qa['finops_iam.auto.tfvars.json'];
local group_section = iam.groups_configuration;
local group = group_section.groups['GRP-LZP-PLATFORM-FINOPS-ADMINS'];
assert group_section.default_defined_tags[prefix + 'cost-center'] == 'SHARED';
assert iam_tags(group, group_section)[prefix + 'cost-center'] == 'QA_IAM';
assert !std.objectHas(iam.policies_configuration, 'default_defined_tags');
{ finops_customer_tag_mapping: true }
