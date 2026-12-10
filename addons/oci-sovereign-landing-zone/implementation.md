# OCI Sovereign Landing Zone Implementation <!-- omit from toc -->

## Table of contents <!-- omit from toc -->
- [Summary](#summary)
- [1. Groups](#1-groups)
- [2. Policies](#2-policies)
- [3. Quota Policies](#3-quota-policies)
- [4. Security Zones](#4-security-zones)

## Summary
This guide shows how to scope administrators’ One-OE access to Germany Central (`eu-frankfurt-2`) and optionally limit provisioning in other regions for selected services. See the [Sovereign Landing Zone overview](./readme.md) for workload data residency considerations.

## Requirements
This example uses the [One-OE blueprint](../../blueprints/one-oe/) in EU Sovereign Cloud. Include the `prod` environment and its `proj1` project in the base design. The regional IAM policies use their project, network and security compartments.

You can prepare the One-OE deployment in [OCI Landing Zone Studio](https://oci-landing-zones.github.io/oci-landing-zone-operating-entities/). In **Foundation**, set **Realm** to **OC19 - EU Sovereign**. For this example, select `eu-frankfurt-2` as the region and confirm the short name `str`. In **Review**, download the ZIP with the generated deployment JSON files. Add the regional IAM entries described below before deploying the configuration with OCI Resource Manager. See [Studio review and deployment](../oci-landingzone-studio/README.md#4-review-and-deployment).

Alternatively, generate the same One-OE base directly with [OCI LZ Blueprint Factory](../oci-lz-blueprint-factory/blueprint-factory-configuration-reference.md#1-region-stack-scope-and-security-settings) using `realm: 'oc19'`, `region: 'eu-frankfurt-2'` and `region_short_name: 'str'`.

## IAM Layer
The [IAM fragment](./identity.auto.tfvars.json) uses keys defined by the [One-OE IAM blueprint](../../blueprints/one-oe/runtime/one-stack/oneoe_iam.json). Use it in the same stack configuration so the orchestrator can resolve `COMMON-DOMAIN` and the project compartment key, `CMP-LZ-PROD-PROJ1-KEY`.

Keep the base service policy (`PCY-SERVICES-ADMIN-KEY`). It grants OCI services access using the service names for that realm and region, including `fssocprod` and `objectstorage-eu-frankfurt-2` for encryption keys. The add-on supplies the regional user-group policies.

When preparing inputs for OCI Resource Manager, add the regional group entries to the existing `identity_domain_groups_configuration.groups` map and the regional policy entries to `policies_configuration.supplied_policies`. Preserve the existing entries and settings in both blocks. The orchestrator's `rms-facade` requires each top-level configuration key to appear only once across the input files. Supplying the fragment as a second input with the same keys causes a duplicate-key error.

Studio rebuilds `iam.json` from the design each time you export. After each export, merge the regional entries into the newly generated `iam.json` before uploading it. Review the Terraform plan to confirm that the intended regional groups and policies are present.

**Custom identity domain.** Blueprint Factory uses your chosen domain name in the One-OE policies it generates. The sovereign IAM fragment uses the default name, `id_lz_common`. If you chose a different name in your design, keep `default_identity_domain_id` set to `COMMON-DOMAIN` and replace the quoted domain prefix in every regional group policy before merging the fragment. For example, with a domain named `workforce`, the project group is `'workforce'/'grp-str-lz-prod-proj1-admin'`. Use the same prefix for the network and security groups.

## 1. Groups

Create one regional administrator group per project that needs regional access. In the Frankfurt example, the IAM fragment defines the following groups in the shared identity domain, `id_lz_common`.

| Group | Who should belong |
| --- | --- |
| `grp-str-lz-prod-proj1-admin` | Administrators responsible for the whole `prod/proj1` project in Frankfurt |
| `grp-str-network-admins` | The team responsible for regional network administration |
| `grp-str-security-admins` | The team responsible for regional security administration |

The regional network group administers compartments tagged `lz-network-admin` under `cmp-landingzone`. In the standard design these include `cmp-lz-network`, `cmp-lz-prod-network` and `cmp-lz-preprod-network`. As in One-OE, the group can read notification topics and logs and use vaults in compartments tagged `lz-security-admin`. It can manage network security groups throughout `cmp-landingzone`. All of these grants apply only to requests in Frankfurt.

For requests in Frankfurt, the regional security group can read resources in `cmp-landingzone` and all its descendants. It can also use tag namespaces across the tenancy.

Within `cmp-landingzone`, the compartment role tag (`tagns-lz-role.tag-lz-role`) determines additional permissions for the group in Frankfurt. In compartments tagged `lz-security-admin`, the group can manage Operator Access Control, tag namespaces, tag defaults, repositories, vaults, keys and secrets. In compartments tagged `lz-network-admin`, it can read virtual network resources and keys, use subnets, network security groups and VNICs, and manage private IPs.

For another project, follow the naming pattern `grp-<region>-lz-<environment>-<project>-admin` and update its policy statements and target compartments.

Assign region-restricted users only to groups whose policies respect their regional scope. For example, a member of both `grp-str-lz-prod-proj1-admin` and the base group `grp-lz-prod-proj1-admin` also receives the base group's project permissions in other regions. Check both direct group assignments and assignments from your identity provider.

The Orchestrator creates the groups and policies in the tenancy’s [home region](https://docs.oracle.com/en-us/iaas/Content/Identity/Tasks/managingregions.htm#The). The policy condition `request.region = 'str'` selects Frankfurt for regional access even if the tenancy’s home region is elsewhere. To verify the project role, use an account assigned only to `grp-str-lz-prod-proj1-admin`. List Compute instances in `cmp-lz-prod-proj1` in `eu-frankfurt-2`. An authorized request can return an empty list. If the tenancy has another subscribed region, repeat the same request there and confirm that access is denied.

## 2. Policies

IAM groups are global. The policy identifies the group by domain and name, scopes the grant to the project compartment, and checks the region on each request. For example, this statement grants the regional group read access to its project in Germany Central.

```text
Allow group 'id_lz_common'/'grp-str-lz-prod-proj1-admin' to read all-resources in compartment cmp-lz-prod-proj1 where request.region = 'str'
```

**Optional OCI Bastion permission.** If your Studio or Blueprint Factory design enables [OCI Bastion](../oci-lz-blueprint-factory/blueprint-factory-configuration-reference.md#10-bastion), add the following statement to the `statements` list in `PCY-OE-SECURITY-ADMINISTRATION` when merging regional IAM. Use your design’s identity domain name. This grants the regional security administrators access to manage Bastion in the shared security compartment for requests in Frankfurt.

```text
allow group 'id_lz_common'/'grp-str-security-admins' to manage bastion-family in compartment cmp-landingzone:cmp-lz-security where request.region = 'str'
```

## 3. Quota Policies

The [regional quota statements](./examples/regional-quota-statements.json) are an optional OCI Quotas input. One-OE and the sovereign IAM fragment leave quota policies under the tenancy administrator’s control.

1. Review the five service families and their [available quotas](https://docs.oracle.com/en-us/iaas/Content/Quotas/Concepts/resourcequotas_topic-Available_Quotas_by_Service.htm). The example applies across the entire tenancy, including compartments outside `cmp-landingzone`. Check whether workloads or disaster recovery need capacity in another region.
2. Keep each pair of statements together in one policy, in the supplied order. The first sets the family’s quotas to zero across the tenancy. The second removes that restriction in Germany Central. Other applicable quotas and service limits still apply there. Quota conditions use the full region name, `eu-frankfurt-2`. See [OCI quota policy syntax](https://docs.oracle.com/en-us/iaas/Content/Quotas/Concepts/quota_policy_syntax.htm).
3. To activate the example, create a separate quota policy in the root compartment. In the OCI Console, open **Quota policies**, choose **Create quota**, and paste the statements as plain text, one per line. With the OCI CLI, pass the JSON file to the `--statements` option of `oci limits quota create`. See [Creating a quota](https://docs.oracle.com/en-us/iaas/Content/Quotas/Tasks/create-quota.htm).

For a multi-tenancy organization, [governance rules](https://docs.oracle.com/en-us/iaas/Content/General/Concepts/organization_management_overview.htm#governance_rules) can extend a quota policy to selected child tenancies.

## Security Layer

For a new deployment, use the One-OE security and observability files generated for your sovereign region and CIS level. The base stack manages Cloud Guard, host vulnerability scanning, the audit log connector and its bucket. At CIS 2 it also manages the vault and the encryption key used by that bucket.

## 4. Security Zones

The One-OE base stack owns **Recipe 01** and the Security Zone on `cmp-landingzone`. Keep that zone in the base stack when adding protection to an environment.

For stricter controls in a selected environment, use the [OCI Security Zones add-on](../oci-security-zones/README.md) to deploy **Recipe 02** in a separate stack. For example, targeting production applies the recipe to the production compartment and its children. The shared network, platform and security compartments continue to inherit Recipe 01.

For EU Sovereign Cloud, select the environments in Blueprint Factory with `security_targets` and generate the add-on configuration for `realm: 'oc19'` at the same CIS level as the base.

The published Recipe 02 examples use OC1 policy identifiers. For EU Sovereign Cloud, deploy the file generated by Blueprint Factory for your OC19 design.
