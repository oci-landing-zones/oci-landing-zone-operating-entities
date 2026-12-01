local iam = import 'templates/iam.libsonnet';
local network = import 'templates/network.libsonnet';
local config = { cost_governance: { enable_tags: true, tag_resource_labels: true } };
local environment = 'prod';

{
  'finops_iam.auto.tfvars.json': iam(config, environment),
  'finops_network.auto.tfvars.json': network(config, environment),
}
