# OCI Sovereign Landing Zone Implementation <!-- omit from toc -->

## Table of contents <!-- omit from toc -->
- [Summary](#summary)
- [1. Requirements](#1-requirements)
- [2. IAM Layer](#2-iam-layer)
  - [2.1 Groups](#21-groups)
  - [2.2 Policies](#22-policies)
- [3. Quota Policies](#3-quota-policies)
- [4. Security Layer](#4-security-layer)
  - [4.1 Security Zones](#41-security-zones)

## Summary

Use this guide to configure IAM groups and policies for project, network, and security administrators in a One-OE landing zone. The example grants these groups access for requests in Germany Central (`eu-frankfurt-2`) in EU Sovereign Cloud.

You can also apply tenancy-wide quotas to limit provisioning outside Germany Central. For stricter controls in selected environments, the guide explains how to add Security Zone Recipe 02 alongside the landing zone’s existing Recipe 01.

For the design principles and workload data residency considerations, see the [Sovereign Landing Zone overview](./readme.md).

## 1. Requirements
This example uses the [One-OE blueprint](../../blueprints/one-oe/) in EU Sovereign Cloud. Include the `prod` environment and its `proj1` project in the base design. The regional IAM policies use their project, network and security compartments.

You can prepare the One-OE deployment in [OCI Landing Zone Studio](https://oci-landing-zones.github.io/oci-landing-zone-operating-entities/). In **Foundation**, set **Realm** to **OC19 - EU Sovereign**. For this example, select `eu-frankfurt-2` as the region and confirm the short name `str`. In **Review**, download the ZIP with the generated deployment JSON files. Add the regional IAM entries described below before deploying the configuration with OCI Resource Manager. See [Studio review and deployment](../oci-landingzone-studio/README.md#4-review-and-deployment).

Alternatively, generate the same One-OE base directly with [OCI LZ Blueprint Factory](../oci-lz-blueprint-factory/blueprint-factory-configuration-reference.md#1-region-stack-scope-and-security-settings) using `realm: 'oc19'`, `region: 'eu-frankfurt-2'` and `region_short_name: 'str'`.

## 2. IAM Layer

If you prepared your One-OE design in OCI Landing Zone Studio, open `iam.json` from the deployment ZIP you exported for Germany Central (`eu-frankfurt-2`). If you used Blueprint Factory directly, open the IAM file generated for the same OC19 design.

The [IAM fragment](./examples/regional-iam.json) uses keys defined by the [One-OE IAM blueprint](../../blueprints/one-oe/runtime/one-stack/oneoe_iam.json). Use it in the same stack configuration so the orchestrator can resolve `COMMON-DOMAIN` and the project compartment key, `CMP-LZ-PROD-PROJ1-KEY`.

Keep the One-OE service policy (`PCY-SERVICES-ADMIN-KEY`) in your IAM file. The policy generated for Frankfurt in OC19 already grants File Storage and Object Storage permission to use encryption keys.

**Custom identity domain.** If your design uses a domain name other than `id_lz_common`, update the regional IAM fragment before merging it:

- **Domain name in policies.** Replace `'id_lz_common'` with your domain name in every regional policy statement for the project, network, and security groups. For example, a domain named `workforce` uses `'workforce'/'grp-str-lz-prod-proj1-admin'` for the project group.
- **Domain reference for groups.** Keep `default_identity_domain_id` set to `COMMON-DOMAIN`. This is the key One-OE uses to reference the identity domain even when its name is customized.

In the One-OE IAM file you opened above, keep the existing entries and settings. Copy the following entries from the [regional IAM fragment](./examples/regional-iam.json) into the matching sections of that file:

1. Add the three groups to `identity_domain_groups_configuration.groups`.
2. Add the six policies to `policies_configuration.supplied_policies`.
3. If your design requires explicit FinOps tag values in `cmp-landingzone` and its descendants, copy `defined_tags` from the corresponding policy in your generated `iam.json` into each of the four regional policies in that scope. To find the source policy, remove `STR-` from the regional policy key. For example, copy the tags from `PCY-LZ-PROD-PROJ1-ADMIN-KEY` into `PCY-STR-LZ-PROD-PROJ1-ADMIN-KEY`.

Use the merged IAM file as the input for OCI Resource Manager. The orchestrator's `rms-facade` requires each top-level configuration key to appear only once across the input files. Supplying the fragment as a second input with the same keys causes a duplicate-key error.

Each time you export the design from Studio, add the regional groups and policies to the new `iam.json` before uploading it for use with OCI Resource Manager. Review the Terraform plan to confirm that the intended regional groups and policies are present.

### 2.1 Groups

The Frankfurt example defines three administrator groups in the landing zone identity domain (`id_lz_common` by default). One group is for the `prod/proj1` project. The other two are for the regional network and security teams.

| Group | Who should belong |
| --- | --- |
| `grp-str-lz-prod-proj1-admin` | Administrators responsible for the whole `prod/proj1` project in Frankfurt |
| `grp-str-network-admins` | The team responsible for regional network administration |
| `grp-str-security-admins` | The team responsible for regional security administration |

**Regional access.** To limit an administrator’s access to Frankfurt, assign the appropriate regional group and review their other group memberships, including those assigned through your identity provider. For example, a member of both `grp-str-lz-prod-proj1-admin` and the base One-OE group `grp-lz-prod-proj1-admin` can still manage project instances, keys, and databases in other subscribed regions. Check for overlapping permissions when assigning network and security administrators as well.

#### Project group (`prod/proj1`)

For each additional project that needs regional access, add one administrator group using the pattern `grp-<region>-lz-<environment>-<project>-admin`. Update the project policies to reference that group and the appropriate compartments.

#### Network group

For requests in Frankfurt (`eu-frankfurt-2`), the regional network group has the following permissions within `cmp-landingzone`:

- **In compartments tagged `lz-network-admin`**, it manages network resources such as virtual cloud networks, DNS, and load balancers. In the standard design, these compartments include `cmp-lz-network`, `cmp-lz-prod-network`, and `cmp-lz-preprod-network`.
- **In compartments tagged `lz-security-admin`**, it can read notification topics and logs and use vaults.
- **Across `cmp-landingzone` and all its descendants**, it can manage network security groups regardless of the compartment’s role tag.

#### Security group

For requests in Frankfurt (`eu-frankfurt-2`), the regional security group has the following permissions:

- **Across the tenancy**, it can manage Cloud Guard and Events rules, read audit events, and use tag namespaces.
- **Across `cmp-landingzone` and its descendants**, it can read resources regardless of the compartment’s role tag.
- **In compartments under `cmp-landingzone` tagged `lz-security-admin`**, it can manage security resources such as vaults, keys, secrets, and Security Zones. It can also manage Operator Access Control, tag namespaces, tag defaults, and repositories.
- **In compartments under `cmp-landingzone` tagged `lz-network-admin`**, it can read virtual network resources and keys, use subnets, network security groups, and VNICs, and manage private IPs.

#### Verify regional project access

The Orchestrator creates the groups and policies in the tenancy’s [home region](https://docs.oracle.com/en-us/iaas/Content/Identity/Tasks/managingregions.htm#The). The policy condition `request.region = 'str'` selects Frankfurt for regional access even if the tenancy’s home region is elsewhere.

Use a test account assigned only to `grp-str-lz-prod-proj1-admin`.

1. In Germany Central (`eu-frankfurt-2`), list Compute instances in `cmp-lz-prod-proj1`. The request should succeed, even if the compartment contains no instances.
2. If the tenancy has another subscribed region, repeat the request using the same account and compartment OCID. Change only the region. Expect an authorization error. If the request succeeds, even with an empty list, review the account's group memberships and policies for grants that allow access outside Frankfurt.

### 2.2 Policies

Each regional IAM policy specifies what a group can do and where it has access. The condition `request.region = 'str'` limits the grant to requests in Germany Central (`eu-frankfurt-2`). For example, the following statement lets the `prod/proj1` administrator group read resources in its project compartment when the request is made in Frankfurt.

```text
Allow group 'id_lz_common'/'grp-str-lz-prod-proj1-admin' to read all-resources in compartment cmp-lz-prod-proj1 where request.region = 'str'
```

**Optional OCI Bastion permission.** If your design enables [OCI Bastion](../oci-lz-blueprint-factory/blueprint-factory-configuration-reference.md#10-bastion) and your regional security administrators need to manage it, add the statement below to the `statements` list in `PCY-OE-SECURITY-ADMINISTRATION`. It grants `grp-str-security-admins` permission to manage Bastion in `cmp-lz-security` for requests in Frankfurt. If you use a custom identity domain, replace `id_lz_common` with your domain name.

```text
allow group 'id_lz_common'/'grp-str-security-admins' to manage bastion-family in compartment cmp-landingzone:cmp-lz-security where request.region = 'str'
```

## 3. Quota Policies

The tenancy administrator can apply the [regional quota statements](./examples/regional-quota-statements.cli.json) through OCI CLI or the Console. Exclude this CLI input file from the One-OE stack’s `oci_configuration_objects`. This optional policy sets quotas to zero outside Germany Central (`eu-frankfurt-2`) for five service families: Compute cores, Database, Virtual Cloud Network, File Storage, and Object Storage. It applies across the entire tenancy, including compartments outside `cmp-landingzone`.

1. Review the [available quotas for each service family](https://docs.oracle.com/en-us/iaas/Content/Quotas/Concepts/resourcequotas_topic-Available_Quotas_by_Service.htm) and check whether any workload or disaster recovery environment needs capacity outside Germany Central.
2. Keep each pair of statements in the same policy, with `zero` first and `unset` second. `zero` sets the service family’s quotas to zero across the tenancy. For requests in `eu-frankfurt-2`, the later `unset` statement lifts that restriction. Other applicable quotas and OCI service limits still apply in Frankfurt. See [OCI quota policy syntax](https://docs.oracle.com/en-us/iaas/Content/Quotas/Concepts/quota_policy_syntax.htm).
3. Create the quota policy in the root compartment from your tenancy’s home region. For example, if Madrid is your home region, create the policy in Madrid and keep `eu-frankfurt-2` in the statements so this policy allows provisioning in Frankfurt.

   - **OCI Console.** Select your tenancy’s home region. Open **Quota policies**, select **Create quota**, and choose the root compartment. Enter a name and description. In **Quota policy**, paste the ten statements in their original order, one per line. Omit the JSON brackets, commas, and surrounding double quotes. Keep the single quotes around `'eu-frankfurt-2'`, then select **Create**.
   - **OCI CLI.** Set `TENANCY_OCID` to your tenancy OCID and `TENANCY_HOME_REGION` to its home region identifier (for example, `eu-madrid-2` for Madrid in OC19). Run the following command from the `addons/oci-sovereign-landing-zone` directory.

     ```sh
     oci limits quota create \
       --region "$TENANCY_HOME_REGION" \
       --compartment-id "$TENANCY_OCID" \
       --name frankfurt-regional-quotas \
       --description "Limit provisioning outside Germany Central for five service families" \
       --statements file://examples/regional-quota-statements.cli.json
     ```

   For details on both methods, see [Creating a Quota](https://docs.oracle.com/en-us/iaas/Content/Quotas/Tasks/create-quota.htm).

**Optional for multi-tenancy organizations.** To apply the same quotas to selected child tenancies, create a **Quota policy** governance rule in the parent tenancy using the statements from the regional quota example. Attach the rule to the child tenancies that have joined organization governance and need these limits. See [Creating a Governance Rule and Attaching It to a Tenancy](https://docs.oracle.com/en-us/iaas/Content/General/organization/add-governance-createattachrule.htm).

## 4. Security Layer

For the complete One-OE deployment described in this guide, use the security and observability files generated for your OC19 region and selected CIS level.

- **Security.** At both CIS levels, the security file configures Cloud Guard and host vulnerability scanning. At CIS Level 2, it also creates a vault and a customer-managed encryption key in `cmp-lz-security`.
- **Observability.** At both CIS levels, the observability file configures a service connector that sends audit logs to an Object Storage bucket. At CIS Level 2, the bucket uses the key defined in the security file.

### 4.1 Security Zones

**Default protection — Recipe 01.** The complete One-OE stack creates a Security Zone on `cmp-landingzone` using Recipe 01 for your selected CIS level. Its child compartments inherit this protection. If you add an environment-specific zone later, keep the landing zone’s existing zone and recipe in the base stack.

**Optional environment protection — Recipe 02.** If an environment needs stricter controls, deploy the [OCI Security Zones add-on](../oci-security-zones/README.md) in a separate stack after the base landing zone is in place. For example, if you select only production, the add-on creates Recipe 02 in `cmp-lz-security` and applies it to a Security Zone covering `cmp-lz-prod` and its child compartments. Preproduction and the shared network, platform, and security compartments continue to inherit Recipe 01.

**Prepare Recipe 02 for OC19.** Use the same CIS level as the base landing zone. The [OC19 production example](./examples/oc19-security-zones-prod-cis2.json) shows the CIS Level 2 configuration for Frankfurt. The examples in the Security Zones add-on use OC1 policy identifiers. See the [recipe comparison](./recipes.md) for the controls at each CIS level.

- **OCI Landing Zone Studio.** In your OC19 design, enable **Security zone** for each environment that needs Recipe 02. For production only, select `prod` and clear the other environments’ Security Zone selections. In **Review**, download the deployment ZIP. It includes `security_zones_environment_cis1.json` or `security_zones_environment_cis2.json`, matching your selected CIS level.
- **OCI LZ Blueprint Factory.** In your complete One-OE configuration, set `realm: 'oc19'` and list the environments in `security_targets`. For production only, use `security_targets: ['prod']`. Generate the deployment files to obtain the environment Security Zones JSON.

**Deploy Recipe 02.** After the One-OE base stack has deployed Recipe 01, use the environment JSON from Studio or Blueprint Factory in a separate Security Zones stack. Supply `compartments_output.json` from the deployed base stack so the add-on can resolve the selected compartments.

# License <!-- omit from toc -->

Copyright (c) 2026 Oracle and/or its affiliates.

Licensed under the Universal Permissive License (UPL), Version 1.0.

See [LICENSE](/LICENSE.txt) for more details.
