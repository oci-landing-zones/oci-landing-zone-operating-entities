# OCI Sovereign Landing Zone <!-- omit from toc -->

## Table of contents <!-- omit from toc -->
  - [Summary](#summary)
  - [Principle 1. Location](#principle-1-location)
    - [Policies](#policies)
    - [Quota Policies](#quota-policies)
  - [Principle 2. Isolation](#principle-2-isolation)
  - [Principle 3. Access Management](#principle-3-access-management)
    - [IAM](#iam)
    - [Audit Service logs](#audit-service-logs)
    - [Cloud Guard and Security Zones](#cloud-guard-and-security-zones)
    - [Vulnerability scanning](#vulnerability-scanning)
  - [Principle 4. Encryption](#principle-4-encryption)
    - [Vaults and key management](#vaults-and-key-management)

## Summary

This guide introduces four principles for designing a sovereign landing zone on OCI: location, isolation, access management, and encryption. It explains how each principle applies to the One-OE blueprint in EU Sovereign Cloud.

The OCI Sovereign Landing Zone add-on extends One-OE with regional IAM policies and optional service quotas. The example uses Germany Central (`eu-frankfurt-2`) in EU Sovereign Cloud. Its IAM policies grant permissions for requests in Germany Central to three administrator groups: one for the `prod/proj1` project, one for networking, and one for security. If enabled, the quotas limit provisioning for five service families across the tenancy outside Germany Central.

Follow the [Sovereign implementation guide](./implementation.md) to configure administrator groups, grant regional access through IAM policies, and apply optional service quotas. The guide also explains how One-OE applies Security Zone Recipe 01 to the landing zone and how to use the Security Zones add-on to apply Recipe 02 to selected environments. For background on the four principles, see [Oracle Cloud Infrastructure Sovereign Cloud Principles](https://docs.oracle.com/en-us/iaas/Content/Resources/Assets/whitepapers/oracle-sovereign-cloud-principles.pdf).

## Principle 1. Location

[OCI realms](https://docs.oracle.com/en-us/iaas/Content/General/Concepts/regions.htm) are physical boundaries of a cloud offering, accompanied by potentially different operations teams and possibly part of different Oracle legal entities, depending on the offering. Realms consist of multiple regions, dedicated networking, and a control plane, resulting in complete isolation between realms. Regions within a realm are located in multiple physical locations. Each region has one or more availability domains (ADs). An AD is bound to a specific data center. When a customer subscribes to OCI Cloud, a new [tenancy](https://docs.oracle.com/en/cloud/foundation/cloud_architecture/governance/tenancy.html) is created in a contractually agreed realm. A tenant is a logical boundary, creating an isolated environment for each customer. By default, a tenant is subscribed only to the [Home Region](https://docs.oracle.com/en-us/iaas/Content/Identity/Tasks/managingregions.htm); however, with the required policies, the tenancy can subscribe to all available regions within the realm (subject to service limits).

Oracle Cloud has a set of different cloud deployment capabilities such as [Public Cloud](https://www.oracle.com/cloud/public-cloud-regions/), [Oracle Alloy](https://www.oracle.com/cloud/alloy/), [EU Sovereign Cloud](https://www.oracle.com/cloud/eu-sovereign-cloud/), [OCI Dedicated Region](https://www.oracle.com/cloud/cloud-at-customer/dedicated-region/). Each of these are located in their own realm.

A Tenancy consists of one or more [Compartments](https://docs.oracle.com/en/cloud/foundation/cloud_architecture/governance/compartments.html). Compartments are used for logical separation of resources within a tenancy. Compartments can be nested and hold resources and permission assignments. To control access rights [policies](https://docs.oracle.com/en-us/iaas/Content/Identity/Concepts/policygetstarted.htm) are used to bind permissions to a specific user group.

### Policies
The One-OE example uses one regional administrator group per existing project in the shared identity domain, `id_lz_common`. For the `proj1` project in `prod`, `grp-str-lz-prod-proj1-admin` administers project resources in Germany Central (`eu-frankfurt-2`, region key `STR`). The shared network and security teams use separate groups, `grp-str-network-admins` and `grp-str-security-admins`.

Each project policy statement specifies the permitted region. For example, the following statement grants read access in the project compartment for requests in Germany Central.

```text
Allow group 'id_lz_common'/'grp-str-lz-prod-proj1-admin' to read all-resources in compartment cmp-lz-prod-proj1 where request.region = 'str'
```

See the [implementation guide](./implementation.md#1-groups) for group membership and integration with the One-OE blueprint.

### Quota Policies
Regional IAM policies limit what a group can do. An optional OCI quota policy can also limit how much of a resource any user can provision across the tenancy. The example covers Compute cores, Database, VCN, File Storage and Object Storage outside Germany Central (`eu-frankfurt-2`). The One-OE deployment leaves this policy for the tenancy administrator to apply separately. See the [regional quota example and setup](./implementation.md#3-quota-policies).

Additionally, for a multi-tenancy setup, the [Governance Rules](https://docs.oracle.com/en-us/iaas/Content/General/Concepts/organization_management_overview.htm#governance_rules) in the Organizations service can be used to impose restrictions on child tenancies.

<p align="center" width="100%">
    <img src="./content/oci-realm.png">
</p>


## Principle 2. Isolation
Oracle Cloud offering is, at a high level segregated into two components: the Control Plane and the Data Plane. The Control Plane is managed by Oracle and is used for managing and orchestrating underlying infrastructure using Console or APIs. The Control Plane ensures logical separation between different customers. The Data Plane results from user configuration of services in the Control Plane and defines virtual resources like Networking, Databases, and Compute instances.

An organization should have the assurance that its data remains in the physical and logical environments that it has selected.

We can identify different levels of **isolation**: physical isolation, logical isolation, and network isolation.

* **Physical isolation** can be achieved using various dedicated cloud deployment options such as Dedicated Regions (DRCC), Isolated Regions (for mission-critical or classified workloads), and Alloy (for partners building their own cloud solutions). Physical isolation applies to both the Data and Control Planes. Additionally, within a region, customers can further isolate their resources from one another:
- One region is made up of 1 to 3 Availability Domains. Availability Domains are isolated from each other, fault-tolerant, and very unlikely to fail simultaneously. Because Availability Domains do not share infrastructure such as power, cooling, or the internal Availability Domain network, a failure in one Availability Domain within a region is unlikely to impact the availability of the others within the same region.
- Each Availability Domain consists of 3 Fault Domains. A Fault Domain is a grouping of hardware within an Availability Domain. Fault Domains provide anti-affinity: they let you distribute your instances so that the instances are not on the same physical hardware within a single Availability Domain. A hardware failure or compute hardware maintenance event that affects one Fault Domain does not affect instances in other Fault Domains.

* **Logical isolation** each customer gets their own dedicated Data Plane, which can be further separated using Compartments and Tenancies.

* **Network isolation** depends on the selected One-OE hub, its gateways and its routes. Review the [hub design](/addons/oci-hub-models) against the workload’s connectivity requirements.

For example, a workload in Germany Central may require private connectivity to an on-premises data center over FastConnect. For that design, check subnet routes and gateway configuration for internet access when reviewing the generated network files.

The following diagram illustrates different options for logical isolation, enabled through compartment structures or a multi-tenancy approach.

<img src="https://github.com/oci-landing-zones/terraform-oci-open-lz/blob/content/addons/sovereign-controls/Sovereign.gif" width="1000" />

An OCI tenancy belongs to one realm. Within that realm, workload placement depends on the subscribed regions, the permissions granted and the services available.

OCI provides this technical assurance by grouping regions and then separating these groups of regions through strict geographic segmentation and physical and logical network isolation. OCI has multiple realms, including a commercial public cloud realm, an EU Sovereign Cloud realm, and multiple government cloud realms for the US, UK, and Australia. Dedicated Region, Isolated Region, and Alloy deployment are also contained within their own separate realm.

## Principle 3. Access Management
Organizations can use the following core OCI services to implement a comprehensive approach to access management:
- **Identity and Access Management (IAM)** - provides centralized access control and identity management.
- **Audit service logs** - record supported OCI API activity.
- **Cloud Guard and Security Zones** - work together to define and enforce security policies and take corrective action when issues are detected.
- **Vulnerability scanning**.

One-OE applies Security Zone Recipe 01 at the selected CIS level. Assess the deployed tenancy and workloads against the applicable [CIS Oracle Cloud Infrastructure Foundations Benchmark](https://www.cisecurity.org/benchmark/oracle_cloud), including controls managed outside the blueprint.

### IAM
Identity and Access Management in OCI is controlled by:
- **Compartments** are logical separations of resources and can be nested.
- **Groups** are collections of users within the Identity Domain.
- **Policies** bind permissions to a group in a specific compartment.

<p align="center" width="100%">
    <img width="30%" src="./content/User-cmp-policies.png">
</p>

Review the identity domain’s sign-on policy for local administrators and the identity provider’s MFA policy for federated administrators.

In the Sovereign Landing Zone, we include concepts such as Segregation of Duties and Isolation of Resources. These [security controls](../../blueprints/one-oe/design/readme.md#12-vision) allow customers to start a cloud journey with a set of best practices that can be deployed within a few minutes.

### Audit Service logs
At both CIS levels, One-OE Observability creates a Service Connector that sends audit logs to an Object Storage bucket in `cmp-lz-security`. At CIS 2 the bucket uses a customer-managed encryption key. If you need a retention period, configure [Object Storage retention rules](https://docs.oracle.com/en-us/iaas/Content/Object/Tasks/usingretentionrules.htm) on the bucket.

For pricing information about Object Storage see [Object Storage Pricing](https://www.oracle.com/cloud/storage/pricing/).

### Cloud Guard and Security Zones
The One-OE base stack configures the tenancy’s root Cloud Guard target at both CIS levels. Security Zones enforce rules on resources in a compartment. By default, the [One-OE blueprint](../../blueprints/one-oe/runtime/one-stack/readme.md#security-baseline-and-optional-zones) applies **Recipe 01** to `cmp-landingzone` at the selected CIS level. Its child compartments inherit that protection.

For environments that need stricter controls, such as production, we recommend adding **Recipe 02** through the [OCI Security Zones add-on](../oci-security-zones/README.md). You choose which environments receive it.

### Vulnerability scanning
At both CIS levels, One-OE configures a host scan recipe and a Vulnerability Scanning Service (VSS) target for `cmp-landingzone`. The base stack manages the scanning configuration for the sovereign deployment.

## Principle 4. Encryption
In OCI, data encryption is applied at all stages of the data lifecycle - at rest, in transit, and in use.

**Data at rest**: Data encryption at rest in OCI is enabled by default across all storage services, including block, object, and file storage, as well as Oracle's platform services. This automatic process ensures data encryption without requiring user intervention. Then Oracle provides customers with complete freedom of choice for key management:
- for customers who don't want to deal with a key management process, Oracle completely manages the encryption keys, simplifying security for users.
- for enhanced control and to meet stricter regulatory requirements, customers can entirely manage keys and their lifecycle, and choose where keys are stored, you can refer to the next paragraph for the details.

**Data in transit**: All control plane data in transit is encrypted using Transport Layer Security (TLS) 1.2 or later, ensuring that data transmitted across the network is securely encrypted and never sent in plaintext. Additionally, all data transmitted between availability domains and regions within OCI is protected using MACsec.
Customers utilizing FastConnect for private connections between their on-premises data centers and OCI can also enable MACsec encryption to secure this traffic.
While Oracle manages in-transit encryption for control plane components, customers are responsible for implementing encryption for any in-transit data associated with their custom components or applications.

**Data in use**: OCI's confidential computing ensures that data remains encrypted during processing. It encrypts and isolates in-use data and the applications processing that data at the hardware level.
A confidential instance is a compute virtual machine (VM) or bare metal instance where both the data and the application processing the data are encrypted and isolated upon processing. It prevents unauthorized access or modification of either the data or the application, during processing.

&nbsp;

### Vaults and key management
In this section, we will explore encryption keys, focusing on who manages the encryption keys you use in the cloud and where these keys are stored.

Oracle Cloud Infrastructure (OCI) offers key management options in the following categories:

* **Oracle-Managed Encryption**: In this model, Oracle manages the encryption keys on your behalf, allowing you to focus on managing your applications.
* **Customer-Managed Encryption**: This approach gives you full control over managing encryption keys and the Hardware Security Modules (HSMs) that securely store these keys.

OCI Key Management Service (KMS) offers the following levels of key storage options:

**1. Internal Key Storage Options**:

**1.1 Virtual Vault**: Virtual Vault is a multi-tenant encryption service where your keys are stored in HSM partitions shared with other customers. It is the default encryption service in Vault.

**1.2 Virtual Private Vault**: Private Vault is a single-tenant encryption service that stores keys in a private HSM partition with isolated cores specifically for your tenancy.

Both Vault options (Virtual Vault and Virtual Private Vault) allow you to create encryption keys stored in one of the following ways:
  * **Software-Protected**: Cryptographic operations and key storage occur on a bare metal server, with keys secured at rest using a root key from the HSM.
  * **HSM-Protected**: All cryptographic operations and key storage are performed within the HSM.

**1.3 Dedicated KMS**: Dedicated KMS provides a single-tenant HSM partition as a service, offering a fully isolated environment for key storage and management. The main distinction from Private Vault is the level of control over the HSM partitions.

**2. External Key Storage Options**: OCI External KMS allows you to use your own third-party key management system to protect data in OCI services. You retain control over the keys and HSMs outside of OCI, managing their administration and security. Master Encryption Keys (MEKs) are always stored outside of OCI. EKMS provides a separation between key management and encrypted resources in OCI. For more information, visit: [Oracle Sovereign Cloud Solutions - OCI External KMS](https://blogs.oracle.com/cloud-infrastructure/post/oracle-sovereign-cloud-solutions-oci-external-kms)

For more information, please refer to the [OCI Vault FAQ](https://www.oracle.com/security/cloud-security/key-management/faq/) and [Key Management Pricelist](https://www.oracle.com/security/cloud-security/pricing/#key-management)

At CIS 1 the One-OE audit bucket uses the default Object Storage encryption. At CIS 2 the base stack creates a vault and a software-protected key in `cmp-lz-security`. Blueprint Factory grants the regional Object Storage service access to this key. For Germany Central, the service is `objectstorage-eu-frankfurt-2`. If your requirements call for HSM protection or external key storage, review those options separately.

&nbsp;

<p>
    <em>OCI's Key Management Offerings</em>
</p>
<p align="center" width="100%">
    <img src="./content/vault-options.png">
</p>

&nbsp;

**Confidential computing.** Compute quotas can limit the capacity available for selected shapes. To protect data in use, choose a supported shape and image and enable confidential computing when launching the instance. See [OCI Confidential Computing](https://docs.oracle.com/en-us/iaas/Content/Compute/References/confidential_compute.htm).

&nbsp;

# License <!-- omit from toc -->

Copyright (c) 2026 Oracle and/or its affiliates.

Licensed under the Universal Permissive License (UPL), Version 1.0.

See [LICENSE](/LICENSE.txt) for more details.
