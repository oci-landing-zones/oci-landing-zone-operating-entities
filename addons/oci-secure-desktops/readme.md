# **[OCI Secure Desktop Guide](#)**
## **An OCI Open LZ Addon to onboard Secure Desktops in your LZ**
&nbsp; 

<img src="../../commons/images/icon_sd.jpg" height="80">


## Overview

Welcome to the **OCI Secure Desktops Guide**. 

This guide provides step-by-step instructions for integrating the Secure Desktops service into the Operating Entity Landing Zones blueprints.

Oracle Cloud Infrastructure Secure Desktops is ideal for organizations seeking controlled access to pre-configured desktop environments for their employees. OCI Secure Desktops is a cloud-native, managed service designed to ensure the security, reliability, and scalability of desktop environments. It enables organizations to provide their global workforce with secure, centrally controlled, customizable, and consistent desktop experiences, regardless of the device used.

With OCI Secure Desktops, administrators can create pools of virtual desktops in their tenancy using existing compute shapes and custom images. These desktops are identical in configuration, and users can securely access them to work with enterprise data.

The service enables administrators to manage both virtual desktops and OCI configurations, ensuring non-technical users can easily and securely access their virtual desktops for daily tasks.

The OCI Secure Desktops service provides:

* A way to create and maintain a large number of identical desktops.
* Controlled access to a virtual desktop for potentially non-technical users.
* Data security by storing data on Oracle Cloud Infrastructure resources and not on an individual client device.

A virtual desktop provides:

* Access to applications on a different operating system than your client device. For instance, you may have a Linux device, but need to access software that only runs on Windows.
* Access to more powerful resources, such as more CPUs and memory, storage, and so on.
* Increased data security in the event your client device is lost or crashes.
* Users can access their desktops over the internet in Scenario 1 or through their organization’s private network in Scenario 2.

To learn more about OCI Secure Desktop Service, you can refer to the official Oracle documentation [here](https://docs.oracle.com/en-us/iaas/secure-desktops/overview-secure-desktops.htm).
&nbsp; 

## Benefits of this asset

By following the guidelines outlined here, you can reduce overall management complexity and benefit from the following:

* Reducing configuration complexity.
* Facilitating organic growth of your Landing Zone, with the addition of the OCI Secure Desktops service.
* Reducing the time for setting up Proof of Concepts (PoCs).

&nbsp; 

## LZ Addon Design

If you want to learn more about configuring OCI Secure Desktops, we recommend checking out this [solution](https://docs.oracle.com/en/solutions/oci-tenancy-secure-desktop-pool/index.html#GUID-4FDC6E79-517F-49C4-80F6-AED75B85F293) published in the Architecture Center.
&nbsp; 

<img src="./content/secure_desktops.png" width="600" height="auto">

This LZ Ext. goes beyond by configuring OCI secure desktops in a dedicated VCN connected to the HUB-and-Spoke architecture provided by the ONE-OE Landing Zone blueprint. We cover two different scenarios:

In both diagrams, the green outline around the desktop subnet (`10.0.24.0/24`) indicates a public subnet. In Scenario 2, the private endpoint belongs in the separate infrastructure subnet (`10.0.25.0/24`).

### **Scenario 1**. Connection through the Internet.

<img src="./content/one_oe_secure_Desktops_sc1.png" width="81%">

**Prereqs**: [One-OE](https://github.com/oci-landing-zones/oci-landing-zone-operating-entities/blob/master/blueprints/one-oe/runtime/one-stack/readme.md)

It includes the following resources:
* Dedicated OCI secure desktop groups.
* Required policies.
* Dedicated spoke VCN.
  
### **Scenario 2**. Connection through Private Access.

<img src="./content/one_oe_secure_Desktops_sc2.png" width="100%">

**Prereqs**: [One-OE](https://github.com/oci-landing-zones/oci-landing-zone-operating-entities/blob/master/blueprints/one-oe/runtime/one-stack/readme.md) + [DNS add-on](https://github.com/oci-landing-zones/oci-landing-zone-operating-entities/tree/master/addons/oci-private-dns)

It includes the following resources:
* Dedicated OCI secure desktop groups.
* Required policies.
* Dedicated spoke VCN.
* DNS configuration. Forwarder endpoint.
* NSG 
  

## Landing Zone Add-on: Implementation

Both scenarios use One-OE with Hub A. If you use another hub, check its routing and management subnet before deploying Secure Desktops. For Scenario 2, also verify the DNS listener address and forwarding rules. See [One-OE hub options for Secure Desktops](./hub-options.md).

### FinOps tags

Both scenarios use the six defined tags in the One-OE namespace `tagns-lz-cost-governance`. Before uploading your copies of the IAM and network JSON files, check that the namespace and keys exist. Use the same allocation values in both files, including the DRG attachment. Replace every `tobedefined` with an approved value for `tag-lz-business-unit`, `tag-lz-cost-center` and `tag-lz-owner`. The examples use `shared` for `tag-lz-environment`, `apps` for `tag-lz-platform` and `notapplicable` for `tag-lz-project`. Adjust these to match your deployment and the values allowed by your landing zone.

If you customized the namespace name, update both the tag keys and the namespace condition in the desktop administrator policy. For existing deployments, check the tags on both Secure Desktops groups (administrators and users) after applying the update. The IAM module preserves existing identity domain groups when external membership updates are ignored. Apply any missing tags to those groups directly.

In Scenario 2, the DNS resolver inherits the network tags. The pinned networking module does not expose a tag setting for its forwarding endpoint.

### Scenario 1 with ORM

1. **Deploy One-OE with Hub A.** The button deploys the standard CIS Level 1 configuration. Skip this step if Hub A is already deployed.

   [<img src="../../commons/images/DeployToOCI.svg" alt="Deploy One-OE with Hub A (CIS Level 1)" height="30" align="center">](https://cloud.oracle.com/resourcemanager/stacks/create?zipUrl=https://github.com/oci-landing-zones/terraform-oci-modules-orchestrator/archive/refs/tags/v2.4.2.zip&zipUrlVariables={"input_config_files_urls":"https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_iam.json,https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_network_hub_a.json,https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_observability_cis1.json,https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_security_cis1.json,https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_governance.json"})

   To use your own copies of the configuration files, select them from your Object Storage bucket or GitHub repository when configuring the stack. The [One-OE Hub A deployment guide](../../blueprints/one-oe/runtime/one-stack/one_oe_hub_a.md) lists the files for each CIS level.

2. **Deploy Secure Desktops in a separate stack** using the One-OE outputs. Follow the [Scenario 1 guide for internet access](./Implementation_s1_steps.md).

### Scenario 2 with ORM

1. **Deploy One-OE with Hub A.** Start with the standard CIS Level 1 configuration below. If Hub A is already deployed, continue to step 2.

   [<img src="../../commons/images/DeployToOCI.svg" alt="Deploy One-OE with Hub A (CIS Level 1)" height="30" align="center">](https://cloud.oracle.com/resourcemanager/stacks/create?zipUrl=https://github.com/oci-landing-zones/terraform-oci-modules-orchestrator/archive/refs/tags/v2.4.2.zip&zipUrlVariables={"input_config_files_urls":"https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_iam.json,https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_network_hub_a.json,https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_observability_cis1.json,https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_security_cis1.json,https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_governance.json"})

2. **Add private DNS to the existing One-OE stack.** Obtain the private view OCIDs for the hub, prod projects and preprod projects VCNs. In a copy of the [Hub A private DNS template](../oci-private-dns/oneoe_network_hub_a_private_dns.json), replace the three `existing_view_id` placeholders with their respective OCIDs. If you customized the network, merge the DNS blocks into your current network file. In the same stack, select the updated network file, keep the other configuration files, review the plan and run Apply. Follow the [private DNS deployment guide](../oci-private-dns/Deployment.md) for the detailed steps.

3. **Deploy Secure Desktops in a separate stack** using the updated One-OE outputs. Follow the [Scenario 2 guide for private access](./Implementation_s2_steps.md) to deploy the spoke and attach its private DNS view to the hub resolver.

## OCI Secure Desktops Service configuration.

Follow the [Secure Desktops configuration guide](./secureDesktops_configuration.md) to choose an image, create a desktop pool and connect to a desktop.

Additional resources on Secure Desktops:

* [OCI Secure Desktops](https://docs.oracle.com/en-us/iaas/secure-desktops/home.htm)
* [OCI Secure Desktops YouTube series](https://www.youtube.com/playlist?list=PLKCk3OyNwIzv0axRP4vP7zpubJE555Wbb)
* [OCI Secure Desktops Latest Blog](https://blogs.oracle.com/cloud-infrastructure/post/next-gen-oci-secure-desktops-security-flexibility)
&nbsp; 

# License

Copyright (c) 2026 Oracle and/or its affiliates.

Licensed under the Universal Permissive License (UPL), Version 1.0.

See [LICENSE](/LICENSE.txt) for more details.
