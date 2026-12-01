// JSON-only examples must deploy without the optional FinOps namespace.
// contains: "addon_without_finops_tags": true
local dns = import 'addons/oci-private-dns/oneoe_network_hub_a_private_dns.json';
local tbac = import 'addons/oci-tbac/oci_open_lz_one-oe_iam.auto.tfvars.json';
local hpc = import 'workload-extensions/hpc/1_hpc_extension/oci_hpc_lz_ext_network.auto.tfvars.json';
assert std.all([
  std.length(std.findSubstr('tagns-lz-cost-governance', std.manifestJson(example))) == 0
  for example in [dns, tbac, hpc]
]);
assert tbac.groups_configuration.groups['GRP-LZP-PROD-PROJ2-ADMINS'].defined_tags['tn-lzp-proj-role.proj-admin'] == 'grp-lzp-prod-proj2';
{ addon_without_finops_tags: true }
