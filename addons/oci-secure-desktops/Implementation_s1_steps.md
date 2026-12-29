# Scenario 1 — Internet access <!-- omit from toc -->

Choose the scenario that matches how users will access their desktops. Use **Scenario 1** for access over the internet or **Scenario 2** for private access from your network through FastConnect or Site-to-Site VPN. Deploy only one of these examples per landing zone because both use the same IAM configuration and spoke VCN CIDR (`10.0.24.0/21`).

## Prerequisite — deploy the One-OE Landing Zone

Follow the [One-OE one-stack deployment guide](../../blueprints/one-oe/runtime/one-stack/readme.md) to deploy the foundation. Select **One-OE + Hub A**. For a different hub model, review the [One-OE hub options](./hub-options.md) before using these inputs.

## Deploy the Secure Desktops add-on

Set the [FinOps tag values](./readme.md#finops-tags) in your copies of the IAM and network files before creating the add-on stack.

| Resource Manager field | Files | Where to get them |
| --- | --- | --- |
| **Configuration Files** | [secure_desktops_iam.json](./secure_desktops_iam.json) and [secure_desktops_network_public.json](./secure_desktops_network_public.json) | Copy both files from this add-on to your OCI Object Storage bucket or GitHub repository. |
| **Dependency Files** | `compartments_output.json`, `identity_domains_output.json` and `network_output.json` | Save all three outputs from the same One-OE stack after its Apply job succeeds. |

Use the Terraform OCI Modules Orchestrator to deploy the add-on in a separate OCI Resource Manager stack. Select **Deploy to Oracle Cloud** below to open the stack creation form with the orchestrator already selected.

[<img src="../../commons/images/DeployToOCI.svg" alt="Deploy to Oracle Cloud" height="30">](https://cloud.oracle.com/resourcemanager/stacks/create?zipUrl=https://github.com/oci-landing-zones/terraform-oci-modules-orchestrator/archive/refs/tags/v2.4.2.zip)

1. Accept terms, wait for the configuration to load.
2. Set the working directory to “rms-facade”.
3. Set the stack name you prefer.
4. Set the terraform version to 1.5.x. Click Next.
5. Under **Configurations Source**, choose `ocibucket` and enter the bucket name, or choose `github` and enter the repository and branch where you saved the files. In **Configuration Files**, add these two entries:

   - [secure_desktops_iam.json](./secure_desktops_iam.json) creates the desktop compartment, groups and access policies shared by both scenarios.
   - [secure_desktops_network_public.json](./secure_desktops_network_public.json) creates the Secure Desktops spoke for internet access.

6. Under **Dependency Files**, select the three One-OE outputs listed above.
7. Un-check run apply. Click Create.
8. First, execute a plan job to review all the resources that Terraform will create. Once verified, proceed to run the apply job to initiate the deployment.
9. After the apply succeeds, follow the [Secure Desktops configuration guide](./secureDesktops_configuration.md) to restrict the dynamic group to the pool compartment, choose an image and create a desktop pool. Once the pool is active, connect to a desktop through the Secure Desktops portal.

## Resources created by the add-on

### IAM

* **cmp-lz-platform-sd**: Compartment for Secure Desktops.
* **grp-lzp-secure-desktop-admin**: IAM group for Secure Desktop administrators.
* **grp-lzp-secure-desktop-users**: IAM group for Secure Desktop users.
* **dg-lzp-sd**: Dynamic group required for Secure Desktop access.
* **pcy-secure-desktop-dg**: IAM policy for the dynamic group.
* **pcy-secure-desktop-admin-and-users**: IAM policy for both admin and user groups.

### Networking

* **vcn-fra-lzp-sd** Virtual Cloud Network for SD
* **sn-fra-sd-desktops** and **sn-fra-sd-infra**: SD and INFRA subnets
* **rt-01-lzp-sd-vcn-gen**: Route Table for the SD VCN
* **sl-lzp-sd-generic**:  Secure List
* **drgatt-fra-lzp-sd-vcn**: Dynamic Routing Gateway attachment for the SD VCN
* **sgw-fra-sd**: Service Gateway

# License <!-- omit from toc -->

Copyright (c) 2026 Oracle and/or its affiliates.

Licensed under the Universal Permissive License (UPL), Version 1.0.

See [LICENSE](/LICENSE.txt) for more details.
