# Scenario 2 — Private access <!-- omit from toc -->

Choose one Secure Desktops access scenario per deployment. Both examples use the same IAM configuration and the same spoke VCN CIDR (`10.0.24.0/21`).

## Prerequisite — deploy the One-OE Landing Zone

Follow the [One-OE one-stack deployment guide](../../blueprints/one-oe/runtime/one-stack/readme.md) to deploy the foundation. Select **One-OE + Hub A** and use the [Hub A network configuration with private DNS](../oci-private-dns/Deployment.md). For a different hub model, review the [One-OE hub options](./readme.md#one-oe-hub-options) before using these inputs. Once the One-OE apply succeeds, save the stack outputs listed in step 6 below.

For the published Hub A example, configure the hub DNS listener at `10.0.5.11` to accept queries from the Secure Desktops forwarder (`10.0.25.10/32`) on TCP and UDP port 53.

In your copy of [secure_desktops_network_private.json](secure_desktops_network_private.json), replace the example source `192.0.2.0/24` in the `client_https` rule with the CIDR of the clients connecting through FastConnect or Site-to-Site VPN.

## Deploy the Secure Desktops add-on

Use the button below to open OCI Resource Manager and create a separate stack for the add-on with Orchestrator v2.4.2.

[![Deploy to Oracle Cloud](../../commons/images/DeployToOCI.svg)](https://cloud.oracle.com/resourcemanager/stacks/create?zipUrl=https://github.com/oci-landing-zones/terraform-oci-modules-orchestrator/archive/refs/tags/v2.4.2.zip)

1. Accept terms, wait for the configuration to load.
2. Set the working directory to “rms-facade”.
3. Set the stack name you prefer.
4. Set the terraform version to 1.5.x. Click Next.
5. Upload `secure_desktops_iam.json` and your customized `secure_desktops_network_private.json` to your OCI Object Storage bucket or GitHub repository. In Resource Manager, choose that source and select both files under **Configuration Files**.

[secure_desktops_iam.json](secure_desktops_iam.json)

The IAM JSON files define the creation of the following resources:
* **cmp-lz-platform-sd**: Compartment for Secure Desktops.
* **grp-lzp-secure-desktop-admin**: IAM group for Secure Desktop administrators.
* **grp-lzp-secure-desktop-users**: IAM group for Secure Desktop users.
* **dg-lzp-sd**: Dynamic group required for Secure Desktop access.
* **pcy-secure-desktop-dg**: IAM policy for the dynamic group.
* **pcy-secure-desktop-admin-and-users**: IAM policy for both admin and user groups.
  
[secure_desktops_network_private.json](secure_desktops_network_private.json)

The Network JSON files define the creation of the following resources:
* **sd_dns_forwarder**: DNS forwarding endpoint at `10.0.25.10` in `sn-fra-sd-infra`, attached to `nsg-lzp-sd-dns`. Its three forwarding rules send matching queries to the Hub A listener at `10.0.5.11`.
* **vcn-fra-lzp-sd** Virtual Cloud Network for SD
* **nsg-lzp-sd-dns**: Allows the spoke forwarder to query the hub DNS listener.
* **nsg-fra-lzp-hub-pe-sd**: Allows stateful TCP traffic to port 443 on the private desktop endpoint from the configured client CIDR.
* **sn-fra-sd-desktops** and **sn-fra-sd-infra**: SD and INFRA subnets
* **rt-01-lzp-sd-vcn-gen**: Route Table for the SD VCN
* **sl-lzp-sd-generic**:  Secure List
* **drgatt-fra-lzp-sd-vcn**: Dynamic Routing Gateway attachment for the SD VCN
* **sgw-fra-sd**: Service Gateway
  
6. Under **Dependency Files**, select `compartments_output.json`, `identity_domains_output.json`, and `network_output.json` from the same One-OE Hub A with private DNS stack. These outputs let the add-on locate the existing compartments, the `id_lz_common` identity domain (`COMMON-DOMAIN`), and the hub network.
7. Un-check run apply. Click Create.
8. First, execute a plan job to review all the resources that Terraform will create. Once verified, proceed to run the apply job to initiate the deployment.
9. After the add-on apply succeeds, attach the private DNS view of the new `vcn-fra-lzp-sd` VCN to the hub resolver.
10. Follow the [Secure Desktops configuration guide](./secureDesktops_configuration.md) to prepare the desktop image and create the desktop pool. Enable private access when you create the pool.


# License <!-- omit from toc -->

Copyright (c) 2026 Oracle and/or its affiliates.

Licensed under the Universal Permissive License (UPL), Version 1.0.

See [LICENSE](/LICENSE.txt) for more details.
