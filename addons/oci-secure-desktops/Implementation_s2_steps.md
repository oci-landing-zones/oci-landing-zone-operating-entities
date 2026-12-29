# Scenario 2 — Private access <!-- omit from toc -->

Choose the scenario that matches how users will access their desktops. Use **Scenario 1** for access over the internet or **Scenario 2** for private access from your network through FastConnect or Site-to-Site VPN. Deploy only one of these examples per landing zone because both use the same IAM configuration and spoke VCN CIDR (`10.0.24.0/21`).

## Prerequisite — deploy the One-OE Landing Zone

Complete the [One-OE and private DNS steps for Scenario 2](./readme.md#scenario-2-with-orm) first. If you use another hub model, check the [One-OE hub options](./hub-options.md) for its routing and DNS settings.

For the published Hub A example, configure the hub DNS listener at `10.0.5.11` to accept queries from the Secure Desktops forwarder (`10.0.25.10/32`) on TCP and UDP port 53.

## Deploy the Secure Desktops add-on

Set the [FinOps tag values](./readme.md#finops-tags) in your copies of the IAM and network files before creating the add-on stack.

| Resource Manager field | Files | Where to get them |
| --- | --- | --- |
| **Configuration Files** | [secure_desktops_iam.json](./secure_desktops_iam.json) and [secure_desktops_network_private.json](./secure_desktops_network_private.json) | In your copy of the network file, replace `192.0.2.0/24` in the `client_https` rule with the CIDR of the clients connecting through FastConnect or Site-to-Site VPN. Upload both files to your OCI Object Storage bucket or GitHub repository. |
| **Dependency Files** | `compartments_output.json`, `identity_domains_output.json` and `network_output.json` | Save all three outputs from the same One-OE stack after the private DNS update has been applied successfully. |

Use the Terraform OCI Modules Orchestrator to deploy the add-on in a separate OCI Resource Manager stack. Select **Deploy to Oracle Cloud** below to open the stack creation form with the orchestrator already selected.

[<img src="../../commons/images/DeployToOCI.svg" alt="Deploy to Oracle Cloud" height="30">](https://cloud.oracle.com/resourcemanager/stacks/create?zipUrl=https://github.com/oci-landing-zones/terraform-oci-modules-orchestrator/archive/refs/tags/v2.4.2.zip)

1. Accept terms, wait for the configuration to load.
2. Set the working directory to “rms-facade”.
3. Set the stack name you prefer.
4. Set the terraform version to 1.5.x. Click Next.
5. Under **Configurations Source**, choose `ocibucket` and enter the bucket name, or choose `github` and enter the repository and branch where you saved the files. In **Configuration Files**, add these two entries:

   - [secure_desktops_iam.json](./secure_desktops_iam.json) creates the desktop compartment, groups and access policies shared by both scenarios.
   - [secure_desktops_network_private.json](./secure_desktops_network_private.json) creates the spoke and configures DNS forwarding and network security groups for private access. Use the copy you updated with your client CIDR.

6. Under **Dependency Files**, select the three One-OE outputs listed above.
7. Un-check run apply. Click Create.
8. First, execute a plan job to review all the resources that Terraform will create. Once verified, proceed to run the apply job to initiate the deployment.
9. After the add-on apply succeeds, attach the Secure Desktops spoke's private DNS view to the hub resolver:

   - In OCI DNS Management, open **Private views** and copy the OCID of the default private view for `vcn-fra-lzp-sd`.
   - In the network JSON used by the **existing One-OE stack**, find the hub VCN's `dns_resolver.attached_views`. Keep the existing hub, prod and preprod entries. Add a fourth entry named `DNS-SECURE-DESKTOPS` and set its `existing_view_id` to the OCID you copied.
   - Run **Plan** on the One-OE stack with the updated file. Verify that the hub resolver gains the spoke view and retains its existing views, then run **Apply**.

10. Follow the [Secure Desktops configuration guide](./secureDesktops_configuration.md) to restrict the dynamic group to the pool compartment, choose an image and create a desktop pool with private access enabled. Select the subnets in `vcn-fra-lzp-sd` as follows:

    - Under **Networking**, select `sn-fra-sd-desktops` and leave **Use network security groups to control traffic** off.
    - Under **Private access network**, enable **Private endpoint access only** and select `sn-fra-sd-infra` for the endpoint. Turn on **Use network security groups to control traffic** and select `nsg-fra-lzp-hub-pe-sd`.

    Once the pool is active, connect to a desktop from the configured private network.

## Resources created by the add-on

### IAM

* **cmp-lz-platform-sd**: Compartment for Secure Desktops.
* **grp-lzp-secure-desktop-admin**: IAM group for Secure Desktop administrators.
* **grp-lzp-secure-desktop-users**: IAM group for Secure Desktop users.
* **dg-lzp-sd**: Dynamic group required for Secure Desktop access.
* **pcy-secure-desktop-dg**: IAM policy for the dynamic group.
* **pcy-secure-desktop-admin-and-users**: IAM policy for both admin and user groups.

### Networking

* **sd_dns_forwarder**: DNS forwarding endpoint at `10.0.25.10` in `sn-fra-sd-infra`, attached to `nsg-lzp-sd-dns`. Its three forwarding rules send matching queries to the Hub A listener at `10.0.5.11`.
* **vcn-fra-lzp-sd** Virtual Cloud Network for SD
* **nsg-lzp-sd-dns**: Allows the spoke forwarder to query the hub DNS listener.
* **nsg-fra-lzp-hub-pe-sd**: Allows stateful TCP traffic to port 443 on the private desktop endpoint from the configured client CIDR.
* **sn-fra-sd-desktops** and **sn-fra-sd-infra**: SD and INFRA subnets
* **rt-01-lzp-sd-vcn-gen**: Route Table for the SD VCN
* **sl-lzp-sd-generic**:  Secure List
* **drgatt-fra-lzp-sd-vcn**: Dynamic Routing Gateway attachment for the SD VCN
* **sgw-fra-sd**: Service Gateway

# License <!-- omit from toc -->

Copyright (c) 2026 Oracle and/or its affiliates.

Licensed under the Universal Permissive License (UPL), Version 1.0.

See [LICENSE](/LICENSE.txt) for more details.
