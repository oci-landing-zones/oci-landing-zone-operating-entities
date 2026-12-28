 # **One-OE + Hub D: One-Stack Deployment**
 
 ### Overview
 This document provides a detailed overview of the One-OE Landing Zone with [**Hub D addon**](/addons/oci-hub-models/hub_d/readme.md), including its components and deployment guidance.

&nbsp; 

 ### Deployment diagram

The diagram provides a comprehensive visual representation of the key OCI resources - such as Identity Domains, groups, compartments, IP CIDR ranges, and route table configurations - including their exact naming conventions, as defined in the One-OE JSON configurations.

<img src="../../design/images/oneoe_hub_d_deployment_view.png" width="900" alt="One-OE Hub D deployment with active/passive firewalls and trust and untrust floating IPs">

&nbsp; 

> [!NOTE]
> - Third-party firewall appliances, HA configuration, floating-IP failover automation, and firewall policies must be supplied separately. The diagram does not imply that these components are deployed by the published JSON files.
>
> - The routes targeting the **Trust floating IP** and **Untrust floating IP** in the architecture diagram represent the intended final routing. They are omitted from the initial Landing Zone deployment because their target private-IP OCIDs become available only after the third-party firewalls and floating private IPs are deployed and configured. Add these routes as described in [Step 2: Active/Passive firewall integration](#step-2-activepassive-firewall-integration).
> 
> - In the JSON configurations, the default OCI region is set to Frankfurt, and this is reflected in the naming conventions (e.g., vcn-**fra**-lz-hub). For deployments in other regions, the JSON configurations must be updated accordingly to ensure that the resource names align with the target region.
> 
> - **Security Zones:** the current JSON files create only **Recipe 01** on `cmp-landingzone`, using the selected CIS level. Optional **Recipe 02** environment zones are managed separately through the [OCI Security Zones addon](../../../../addons/oci-security-zones/README.md).

&nbsp;

Two deployment options are available: One-Stack deployment with **CIS Level 1** and **CIS Level 2** security controls.

- **CIS Level 1** is recommended in scenarios where:
  - CIS Level 1 Security Controls meet your security requirements.
  - You are exploring or testing configurations and need to deploy and tear down environments quickly.
  - You are creating a proof-of-concept (PoC) environment.

- **CIS Level 2** is recommended in scenarios where:
  - Your security requirements mandate CIS Level 2 Security Controls (for example, deploying a Vault to manage your encryption keys and force the encryption of all your data with them, block storage, object storage, etc.).

&nbsp; 

For details on the Security Zone policies included in each deployment option, see [Security Zones - CIS Level 1](./sz_recipes_cis1.md) and [Security Zones - CIS Level 2](./sz_recipes_cis2.md).

&nbsp; 

---

 ### Input configurations for **CIS Level 1** 

| JSON configurations | Configuration-defined components | 
|:-|:-|
| **IAM configuration**</br> [oneoe_iam.json](oneoe_iam.json) | • Compartments</br> • Identity Domain</br> • IAM groups and policies |
| **Governance configuration**</br> [oneoe_governance.json](oneoe_governance.json)| • Tag namespace </br> • Tag key definition|
| **Network configuration** </br> [oneoe_network_hub_d.json](oneoe_network_hub_d.json) or </br> [oneoe_network_hub_d_fw.json](oneoe_network_hub_d_fw.json) | • [Hub D](/addons/oci-hub-models/hub_d/readme.md) VCN with associated subnets </br> •  Dedicated HA subnet </br> • Internet and Service Gateways</br> • Dynamic Routing Gateway (DRG)</br> • Route Tables with corresponding route rules</br> • Two Spoke VCNs (Prod and PreProd) with private-only subnets </br> • Service gateways in the Spoke VCNs</br> • Security Lists (SLs) and Network Security Groups (NSGs). For detailed configuration information, see [Security Lists and Network Security Groups](one_oe_hub_d_sl_nsg.md). </br> • Public Load Balancer ([free tier LBaaS](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm#loadbalancing)) with two example backend IP addresses from the production web tier: 10.0.64.10 and 10.0.64.20. The LBaaS and backend configurations are provided solely for example purposes and should be updated to reference actual workload instances |
| **Security configuration**</br> [oneoe_security_cis1.json](oneoe_security_cis1.json) | • Cloud Guard</br> • [Security Zone Recipe 01 (CIS Level 1)](./sz_recipes_cis1.md)</br> • Vulnerability Scanning |
| **Observability configuration**</br> [oneoe_observability_cis1.json](oneoe_observability_cis1.json) | • Events</br> • Alarms</br> • Logging, including network flow logs</br> • Notifications |

&nbsp;

### Deploy with OCI Resource Manager (ORM) - **CIS Level 1**

#### Step 1: 
Click &nbsp; [<img src="/commons/images/DeployToOCI.svg"  height="25" align="center">](https://cloud.oracle.com/resourcemanager/stacks/create?zipUrl=https://github.com/oci-landing-zones/terraform-oci-modules-orchestrator/archive/refs/tags/v2.4.2.zip&zipUrlVariables={"input_config_files_urls":"https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_iam.json,https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_network_hub_d.json,https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_observability_cis1.json,https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_security_cis1.json,https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_governance.json"})</br>

And follow these steps:
  1. Accept terms, wait for the configuration to load.
  2. Set the working directory to “rms-facade”.
  3. Set the stack name you prefer.
  4. Set the terraform version to 1.5.x. Click Next.
  5. Accept the default files. Click Next. Optionally, replace with your json/yaml config files.
  6. Un-check run apply. Click Create.
  
#### Step 2: Active/Passive firewall integration
After completing the initial Landing Zone deployment, follow these steps to deploy and integrate the third-party firewall pair. Keep the security and observability inputs from the initial deployment unchanged.
- **Deploy the firewall pair**: Configure vendor-supported HA using the dedicated HA subnet, firewall policies, and address translation. Enable Skip source/destination check on both appliances’ trust and untrust vNICs.
- **Configure IAM prerequisites**: Create a dynamic group matching only the two firewall instances. Grant the permissions required by the vendor’s OCI HA integration, scoped to the compartments containing the relevant vNICs and private IPs. Manage these IAM resources with the firewall deployment; they are not included in [oneoe_iam.json](oneoe_iam.json).
- **Configure floating IPs**: Configure the trust and untrust floating private IPs to move automatically to the newly active firewall during failover. Test failover before enabling the inspection routes.
- **Allow management access**: Ensure the Security Lists or NSGs protecting the firewall management interfaces allow the required management ports from the intended sources, such as on-premises networks.
- **Update routing**: Add the route rules shown in the diagram for the Hub ingress, Internet Gateway ingress, and relevant subnet route tables. Use the private-IP OCIDs of the corresponding trust or untrust floating IPs as route targets. The example [oneoe_network_hub_d_fw.json](oneoe_network_hub_d_fw.json) includes placeholders for these OCIDs. Replace the placeholders and apply the updated network configuration to the existing ORM stack.
- **Configuration ownership**: Keep any changes to resources managed by the Step 1 ORM stack, including Security Lists, NSGs, and route tables in that stack’s configuration to prevent drift or unintended reversal during subsequent applies. Manage separately created firewall resources, dynamic groups, and IAM policies with the firewall deployment. Review the ORM plan before applying updates.


&nbsp; 

Once all required updates are applied, rerun the ORM stack.

For optional additional Security Zones, use the [OCI Security Zones addon](../../../../addons/oci-security-zones/README.md).

&nbsp;

---

 ### Input configurations for **CIS Level 2** 

| JSON configurations | Configuration-defined components | 
|:-|:-|
| **IAM configuration**</br> [oneoe_iam.json](oneoe_iam.json) | • Compartments</br> • Identity Domain</br> • IAM groups and policies |
| **Governance configuration**</br> [oneoe_governance.json](oneoe_governance.json)| • Tag namespace </br> • Tag key definition|
| **Network configuration** </br> [oneoe_network_hub_d.json](oneoe_network_hub_d.json) or </br> [oneoe_network_hub_d_fw.json](oneoe_network_hub_d_fw.json) | • [Hub D](/addons/oci-hub-models/hub_d/readme.md) VCN with associated subnets </br> • Dedicated HA subnet </br> • Internet and Service Gateways</br> • Dynamic Routing Gateway (DRG)</br> • Route Tables with corresponding route rules</br> • Two Spoke VCNs (Prod and PreProd) with private-only subnets </br> • Service gateways in the Spoke VCNs</br> • Security Lists (SLs) and Network Security Groups (NSGs). For detailed configuration information, see [Security Lists and Network Security Groups](one_oe_hub_d_sl_nsg.md). </br> • Public Load Balancer ([free tier LBaaS](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm#loadbalancing)) with two example backend IP addresses from the production web tier: 10.0.64.10 and 10.0.64.20. The LBaaS and backend configurations are provided solely for example purposes and should be updated to reference actual workload instances |
| **Security configuration**</br> [oneoe_security_cis2.json](oneoe_security_cis2.json) | • Cloud Guard</br> • [Security Zone Recipe 01 (CIS Level 2)](./sz_recipes_cis2.md)</br> • Vulnerability Scanning</br> • Vault and Software Key |
| **Observability configuration**</br> [oneoe_observability_cis2.json](oneoe_observability_cis2.json) | • Events</br> • Alarms</br> • Logging, including network flow logs</br> • Notifications |

&nbsp;

### Deploy with OCI Resource Manager (ORM) - **CIS Level 2**

#### Step 1: 
Click &nbsp; [<img src="/commons/images/DeployToOCI.svg"  height="25" align="center">](https://cloud.oracle.com/resourcemanager/stacks/create?zipUrl=https://github.com/oci-landing-zones/terraform-oci-modules-orchestrator/archive/refs/tags/v2.4.2.zip&zipUrlVariables={"input_config_files_urls":"https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_iam.json,https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_network_hub_d.json,https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_observability_cis2.json,https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_security_cis2.json,https://raw.githubusercontent.com/oci-landing-zones/oci-landing-zone-operating-entities/master/blueprints/one-oe/runtime/one-stack/oneoe_governance.json"})</br>

And follow these steps:
  1. Accept terms, wait for the configuration to load.
  2. Set the working directory to “rms-facade”.
  3. Set the stack name you prefer.
  4. Set the terraform version to 1.5.x. Click Next.
  5. Accept the default files. Click Next. Optionally, replace with your json/yaml config files.
  6. Un-check run apply. Click Create.

#### Step 2: 
Follow the [Step 2: Active/Passive firewall integration](#step-2-activepassive-firewall-integration) and keep the CIS Level 2 security and observability inputs.


---

&nbsp;

# License

Copyright (c) 2026 Oracle and/or its affiliates.

Licensed under the Universal Permissive License (UPL), Version 1.0.

See [LICENSE](/LICENSE.txt) for more details.
