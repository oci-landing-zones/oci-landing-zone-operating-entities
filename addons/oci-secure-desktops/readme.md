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
* Desktop mobility as the desktop is available wherever you can connect to the internet.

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

### **Scenario 1**. Connection through the Internet.

<img src="./content/one_oe_secure_Desktops_sc1.png" width="1000" height="auto">

**Prereqs**: ONE-OE

It includes the following resources:
* Dedicated OCI secure desktop groups.
* Required policies.
* Dedicated spoke VCN.
  
### **Scenario 2**. Connection through Private Access.

<img src="./content/one_oe_secure_Desktops_sc2.png" width="1000" height="auto">

**Prereqs**: ONE-OE + DNS add-on

It includes the following resources:
* Dedicated OCI secure desktop groups.
* Required policies.
* Dedicated spoke VCN.
* DNS configuration. Forwarder endpoint.
* NSG 
  

## One-OE hub options

Both diagrams and deployment buttons use Hub A. In the published Frankfurt blueprints, all five hub models expose the same DRG and spoke route table keys (`DRG-FRA-LZ-HUB-KEY` and `DRGRT-FRA-LZ-SPOKES-KEY`). Use the outputs from the hub you actually deployed. Hubs A through D send the spoke table's default route to the hub VCN attachment. Hub E imports routes through a DRG route distribution.

| One-OE model | Routing inside the hub | Management subnet | DNS subnet |
| --- | --- | --- | --- |
| [Hub A](../../blueprints/one-oe/runtime/one-stack/one_oe_hub_a.md) | Separate DMZ and internal OCI Network Firewalls | `10.0.3.0/24` | `10.0.5.0/24` |
| [Hub B](../../blueprints/one-oe/runtime/one-stack/one_oe_hub_b.md) | One OCI Network Firewall | `10.0.2.0/24` | `10.0.4.0/24` |
| [Hub C](../../blueprints/one-oe/runtime/one-stack/one_oe_hub_c.md) | Trust and untrust paths through two network load balancers. Configure the firewall backends | `10.0.3.0/24` | `10.0.5.0/24` |
| [Hub D](../../blueprints/one-oe/runtime/one-stack/one_oe_hub_d.md) | Trust and untrust paths through the floating IPs of an active/passive firewall pair. Complete the firewall and failover setup | `10.0.3.0/24` | `10.0.5.0/24` |
| [Hub E](../../blueprints/one-oe/runtime/one-stack/one_oe_hub_e.md) | DRG route import. Verify that the required client and return routes are available | `10.0.1.0/24` | `10.0.3.0/24` |

For either scenario, set the management SSH rule in the spoke's security list to the management subnet of your chosen hub. For private access, the [private DNS example](../oci-private-dns/Deployment.md) configures Hub A. With another model, configure its DNS listener and private views, then use the listener's actual IP in the spoke's forwarding rules and DNS network security group. A matching subnet CIDR alone does not establish a listener at `10.0.5.11`.

## Landing Zone Add-on: Implementation 

### Scenario 1 with ORM

* Step 1: Deploy the [One-OE foundation with Hub A](../../blueprints/one-oe/runtime/one-stack/one_oe_hub_a.md).

    [<img src="../../commons/images/DeployToOCI.svg" height="30" align="center">](https://cloud.oracle.com/resourcemanager/stacks/create?zipUrl=https://github.com/oci-landing-zones/terraform-oci-modules-orchestrator/archive/refs/tags/v2.4.2.zip&zipUrlVariables={"input_config_files_urls":"https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_iam.json,https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_network_hub_a.json,https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_observability_cis1.json,https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_security_cis1.json,https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_governance.json"})

   If you prefer to use a copy of the json files and store it in your own bucket or github repo , follow these [steps](../oke/multi-stack/1_oke_extension/ORM_ONE-OE_deployment_steps.md)

* Step 2: To run this landing zone addon, follow these [steps](./Implementation_s1_steps.md).

### Scenario 2 with ORM

* Step 1: Deploy the [One-OE foundation with Hub A](../../blueprints/one-oe/runtime/one-stack/one_oe_hub_a.md) using the [Hub A network configuration with private DNS](../oci-private-dns/oneoe_network_hub_a_private_dns.json). See the [private DNS deployment guide](../oci-private-dns/Deployment.md) for the resolver configuration.

    [<img src="../../commons/images/DeployToOCI.svg" height="30" align="center">](https://cloud.oracle.com/resourcemanager/stacks/create?zipUrl=https://github.com/oci-landing-zones/terraform-oci-modules-orchestrator/archive/refs/tags/v2.4.2.zip&zipUrlVariables={"input_config_files_urls":"https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_iam.json,https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/addons/oci-private-dns/oneoe_network_hub_a_private_dns.json,https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_observability_cis1.json,https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_security_cis1.json,https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_governance.json"})

    If you prefer to use a copy of the json files and store it in your own bucket or github repo , follow this [steps](ORM_ONE-OE_DNS_deployment_steps.md)


* Step 2: To run this landing zone addon, follow these [steps](./Implementation_s2_steps.md).

## OCI Secure Desktops Service configuration.

Your Landing Zone is now ready to enable and configure the **OCI Secure Desktops service**. To view the necessary steps, click [here](./secureDesktops_configuration.md).


Additional resources on Secure Desktops:

* [OCI Secure Desktops](https://docs.oracle.com/en-us/iaas/secure-desktops/home.htm)
* [OCI Secure Desktops YouTube series](https://www.youtube.com/playlist?list=PLKCk3OyNwIzv0axRP4vP7zpubJE555Wbb)
* [OCI Secure Desktops Latest Blog](https://blogs.oracle.com/cloud-infrastructure/post/next-gen-oci-secure-desktops-security-flexibility)
&nbsp; 

# License

Copyright (c) 2026 Oracle and/or its affiliates.

Licensed under the Universal Permissive License (UPL), Version 1.0.

See [LICENSE](/LICENSE.txt) for more details.
