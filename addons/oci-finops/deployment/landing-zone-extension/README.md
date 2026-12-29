# FinOps Infrastructure Deployment Instructions

## Overview

The FinOps add-on extends an existing One-OE Landing Zone through a separate stack. It provisions the FinOps infrastructure using dependency outputs from the One-OE stack, which retains ownership of shared resources.

## Deployment diagram

The diagram shows how the FinOps infrastructure integrates with the existing One-OE Landing Zone, including its private database, dedicated VCN and shared services.

<p align="center">
  <a href="../../images/OCI_FinOps_Arch.png">
    <img src="../../images/OCI_FinOps_Arch.png" width="900" alt="FinOps deployment architecture with private Autonomous Database, Oracle Analytics Cloud, dedicated networking and One-OE shared services">
  </a>
</p>

OAC and the optional customer-managed report bucket are shown for context and are configured separately.

## Deployment

### Prerequisites

Deploy One-OE in the OCI parent tenancy with `is_user_required` set to `true` on all six cost tag defaults for `cmp-landingzone`. Follow [installation step 1](../../README.md#installation) for the Blueprint Factory and published JSON options. See the [One-OE cost-governance guide](../../../../blueprints/one-oe/runtime/one-stack/cost-governance.md) for the supported Orchestrator version and tag values.

### Input configurations

The FinOps deployment uses the JSON files below. Before deployment, edit private copies of the selected files. Keep credentials out of Git and protect private inputs, saved plans and Terraform state. Retain the published resource keys unless adapting the configuration consistently. Omit `finops_bastion.json` when reusing an existing managed central Bastion.

| Configuration file | Resources | Fields to review or change |
| --- | --- | --- |
| [finops_iam.json](infrastructure-config/finops_iam.json) | FinOps compartment, administrator groups, ADB Dynamic Group and policies; see the [IAM policy reference](iam-policies.md). | Confirm `COMMON-DOMAIN`, domain/compartment names in policy strings and the FinOps CIDR condition. Follow the two-phase IAM sequence in [Deploy and verify](#deploy-and-verify). |
| [finops_network.json](infrastructure-config/finops_network.json) | FinOps VCN, private subnets, NSGs, service gateway and attachment to the existing hub DRG. | Review regional names/keys, non-overlapping VCN/subnet CIDRs, `hub_mgmt_*` source CIDRs and hub DRG/route-table references. Complete hub routing and attachment imports following the [One-OE integration reference](one-oe-integration.md). |
| [finops_database.json](infrastructure-config/finops_database.json) | Private Autonomous Database. | Replace `<ADB_ADMIN_PASSWORD>` in `admin_password` with a password that is **12–30 characters long** and meets the other [ADB password requirements](https://docs.oracle.com/en-us/iaas/tools/oci-cli/latest/oci_cli_docs/cmdref/db/autonomous-database/create.html#cmdoption-admin-password). Review sizing and networking. Follow the [credential preparation steps](../database-installation/README.md#step-1-prepare-database-credentials-and-secrets) after creation. |
| [finops_security.json](infrastructure-config/finops_security.json) | Vault and encryption key in `cmp-lz-security`. | Keep the Vault/key in `CMP-LZ-SECURITY-KEY` and the `vlt-lz-finops` name expected by Python discovery. Reuse existing managed resources through their owner. |
| [finops_observability.json](infrastructure-config/finops_observability.json) | Notifications topic and email subscriptions. | Replace `email.address@example.com` in `subscriptions[].values` with the operational recipients. |
| [finops_bastion.json](infrastructure-config/finops_bastion.json) | Central Bastion in `cmp-lz-security`. | Replace `<YOUR_IP>/32` in `cidr_block_allow_list` with approved source IPs/CIDRs. Confirm the existing hub management subnet. Keep `default_compartment_id=CMP-LZ-SECURITY-KEY`; the compartment is not a deployment choice. |

**Tags — all selected files:** Replace `tobedefined` and verify every tag value, including `shared`, `finops`, `security` and `notapplicable`, belongs to the organization's controlled lists. Update both defaults and any per-resource `defined_tags` overrides. In `finops_network.json`, keep the six `defined_tags` on the FinOps DRG attachment in sync with `network_configuration.default_defined_tags`. The attachment to the existing hub DRG reads its tags directly from the attachment configuration.

### One-OE dependency files

After a successful Apply, collect all three output files from the same One-OE stack that provides the landing zone for this add-on.

| One-OE output file | What FinOps uses it for |
| --- | --- |
| `compartments_output.json` | Locate the existing platform, network and security compartments. |
| `identity_domains_output.json` | Resolve `COMMON-DOMAIN`, the identity domain for the FinOps administrator groups and the ADB dynamic group. |
| `network_output.json` | Resolve the hub DRG and its spoke route table. When creating the central Bastion, also resolve the hub management subnet. |

### Deployment methods

The FinOps add-on supports two deployment methods:

- **OCI Resource Manager (ORM):** managed Terraform execution using configuration and dependency files stored in a private OCI Object Storage bucket.
- **Terraform CLI:** execution from an administration host or CI/CD runner using private configuration and dependency files.

Both methods use Orchestrator [**Release 2.4.1**](https://github.com/oci-landing-zones/terraform-oci-modules-orchestrator/releases/tag/v2.4.1) with **`rms-facade`** as the working directory. Prepare the reviewed FinOps configurations and the dependency outputs from the existing One-OE stack, then follow [Deploy and verify](#deploy-and-verify).

#### Option A: Deploy via OCI Resource Manager (ORM)

ORM is the recommended managed execution option. Keep configuration and dependency files in an organization-controlled **private OCI Object Storage bucket**.

1. **Stage the private files.** Upload the reviewed FinOps JSON copies and One-OE dependency files to the private bucket. Include `finops_bastion.json` only when creating the central Bastion. Ensure the execution identity can read the selected objects and provision the resources described by the configurations.

2. **Create the FinOps stack.** Use the [Orchestrator v2.4.1 source archive](https://github.com/oci-landing-zones/terraform-oci-modules-orchestrator/archive/refs/tags/v2.4.1.zip), set the working directory to `rms-facade`, and select the target tenancy and region. Keep automatic apply disabled until the plan has been reviewed.

3. **Configure the private sources.** Set `configuration_source` to `ocibucket` and `oci_configuration_bucket` to the private bucket name. Set `oci_configuration_objects` to the selected FinOps JSON object names. Set `oci_dependency_objects` to the object names of the three [One-OE dependency files](#one-oe-dependency-files) in the same bucket.

4. **Run the deployment sequence.** Follow [Deploy and verify](#deploy-and-verify) to complete both phases and the final checks in this ORM stack.

An approved private GitHub source is an alternative when the organization manages its deployment inputs there. Configure the corresponding repository, revision, configuration files and dependency files in the pinned Orchestrator; do not substitute public raw URLs for private deployment copies.

#### Option B: Deploy via Terraform CLI

Use this alternative for local Terraform or organization-controlled CI/CD, with OCI authentication configured for the target tenancy.

1. **Clone the Orchestrator repository.**

   ```bash
   git clone --branch v2.4.1 https://github.com/oci-landing-zones/terraform-oci-modules-orchestrator.git finops-orchestrator
   cd finops-orchestrator/rms-facade
   ```

2. **Prepare the configuration files.** Keep the reviewed FinOps JSONs and One-OE dependency outputs in a private workspace. In `rms-facade`, create a private `finops.auto.tfvars.json` with `tenancy_ocid`, `region`, `configuration_source: "file"`, `local_config_file_paths` and `local_dependency_file_paths`. Use `local_config_file_paths` for the FinOps JSON files and `local_dependency_file_paths` for the local paths to the three [One-OE dependency files](#one-oe-dependency-files). See the [Terraform guidance](../../../../commons/content/terraform.md) for environment setup.

3. **Initialize Terraform.** In `rms-facade`, run `terraform init`, then follow [Deploy and verify](#deploy-and-verify) for both phases.

### Deploy and verify

1. **Prepare the One-OE dependency files.** Obtain the dependency outputs from the existing One-OE stack and make them available through the selected deployment method.

2. **Phase 1 — deploy the initial FinOps configuration.** In your private `finops_iam.json`, temporarily remove the `identity_domain_dynamic_groups_configuration` block and the `PCY-LZ-FINOPS-ADB-RESOURCE-PRINCIPAL` entry in `supplied_policies`. Keep the remaining policies and all other selected configurations, including ADB.

   **ORM:** Upload the phase 1 JSON to the configured bucket, run Plan in the FinOps stack, review the changes, then run Apply.

   **Terraform CLI:** From `rms-facade`, validate the configuration and create the phase 1 plan.

   ```bash
   terraform validate
   terraform plan -out=finops-phase1.tfplan
   ```

   Review the plan output, then run `terraform apply finops-phase1.tfplan`.

3. **Complete hub routing.** After the initial FinOps apply, retrieve the DRG attachment OCID from the FinOps stack’s `network_output.json`. Follow the [FinOps attachment import](one-oe-integration.md#finops-attachment-import) instructions to review and apply the route import in the One-OE hub stack.

4. **Phase 2 — complete ADB Resource Principal IAM.** In the same private `finops_iam.json`, restore both entries from step 2. Replace `<FINOPS_COMPARTMENT_OCID>` and `<FINOPS_ADB_OCID>` with the OCIDs of the compartment and ADB created in phase 1.

   **ORM:** Upload the revised JSON to the same bucket object. Return to the **FinOps stack**, run a new Plan, review the IAM changes, then run Apply.

   **Terraform CLI:** Return to the **FinOps** `rms-facade` directory and state used for phase 1. Create a fresh plan.

   ```bash
   terraform validate
   terraform plan -out=finops-phase2.tfplan
   ```

   Review the IAM changes, then run `terraform apply finops-phase2.tfplan`.

5. **Verify readiness.** Confirm ADB and Vault availability, hub connectivity, Bastion access when used, and the intended IAM permissions. Check that Notifications subscriptions are `ACTIVE` and retain the topic OCID for the Core configuration.

## Troubleshooting

### Initial Terraform CLI plan fails in `autonomous-database/tde.tf`

If the first joint plan with Orchestrator `v2.4.1` reports `Invalid for_each argument` for `data.oci_kms_key.these`, Terraform may be unable to evaluate the ADB module's KMS lookup while the Vault and key are still pending creation.

1. From the same FinOps `rms-facade` directory, with the same variables and state, plan the Vault module and its dependencies.

   ```bash
   terraform plan -target=module.oci_lz_orchestrator.module.oci_lz_vaults -out=finops-vault.tfplan
   terraform show finops-vault.tfplan
   ```

2. Review the plan before applying it. In a fresh Frankfurt deployment, it creates the FinOps compartment, Vault and key.

   ```bash
   terraform apply finops-vault.tfplan
   ```

3. Resume phase 1 in [Deploy and verify](#deploy-and-verify). Keep ADB in the configuration and run the full phase 1 plan in the same FinOps directory and state.

## Next steps

Continue with the [FinOps configuration guide](../database-installation/README.md).

## License

Copyright (c) 2026 Oracle and/or its affiliates.

Licensed under the Universal Permissive License (UPL), Version 1.0.

See [LICENSE](/LICENSE.txt) for more details.
