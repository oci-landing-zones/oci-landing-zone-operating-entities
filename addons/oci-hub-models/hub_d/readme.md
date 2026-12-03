# OCI Open LZ - [Hub D](#)
## A Hub with 3rd Party FW - Active/Passive

&nbsp;

**Table of Contents**

- [OCI Open LZ - Hub D](#oci-open-lz---hub-d)
  - [A Hub with 3rd Party FW - Active/Passive](#a-hub-with-3rd-party-fw---activepassive)
    - [1. Overview](#1-overview)
    - [2. Components](#2-components)
    - [3. Specifications and Considerations](#3-specifications-and-considerations)
    - [4. Routing](#4-routing)
- [License](#license)

&nbsp;

### 1. Overview

**Hub D** uses a pair of third-party network firewalls in an Active/Passive configuration to inspect routed inbound/outbound (North-South) and East-West traffic. Route tables target trust and untrust floating private IPs associated with the active firewall. During failover, the vendor's OCI HA integration reassigns both floating IPs to the newly active firewall.

<img src="images/hub_d_design.png" width="250" alt="Hub D Active/Passive firewall architecture">

> [!NOTE]
> The Landing Zone provides the network infrastructure. Third-party firewall appliances, licenses, HA integration, floating IPs, and firewall policies must be supplied separately.

&nbsp;

### 2. Components

The One-OE Hub D network configuration includes:

- Hub VCN (Virtual Cloud Network).
- Two regional public subnets:
  1. Untrust subnet for the external firewall interfaces and untrust floating private IP.
  2. Load Balancer subnet for the public Load Balancer (LBaaS).
- Five regional private subnets:
  1. Trust subnet for the internal firewall interfaces and trust floating private IP.
  2. Dedicated HA subnet for vendor-supported firewall HA communication.
  3. Management subnet for management workloads and firewall management interfaces.
  4. Monitoring subnet for monitoring and logs.
  5. DNS subnet for OCI DNS resolver endpoints.
- Internet Gateway, Service Gateway, and Dynamic Routing Gateway (DRG).
- Route tables, Security Lists, and Network Security Groups (NSGs).
- Public Load Balancer with example workload backends.
- Two workload environments (Prod and PreProd), each with a Spoke VCN and Service Gateway.

The firewall deployment supplies the two appliances, their interfaces, floating private IPs, and HA configuration.

&nbsp;

### 3. Specifications and Considerations

- Active/Passive operation: One firewall forwards inspected traffic while the standby is available to take over. Size each appliance to handle the required traffic independently.
- Floating IPs: Configure one secondary private IP in the trust subnet and one in the untrust subnet. Both must follow the active firewall. Each IP moves between corresponding interfaces within its own subnet.
- HA integration: Use the firewall vendor's supported OCI integration for failover, state synchronization, and floating-IP reassignment. Configure the required HA ports and verify failover before enabling inspection routes.
- IAM prerequisites: The firewall deployment must provide a dynamic group matching only the two firewall instances and the permissions required by the vendor's OCI HA integration.
- Routing symmetry: Configure routing and address translation so that both directions of inspected traffic traverse the active firewall.
- NAT: The published Hub D network configuration does not include an OCI NAT Gateway. Configure the required address translation on the third-party firewalls.
- Licensing: Firewall licenses and vendor subscriptions are supplied separately; use BYOL where supported by the selected vendor.

&nbsp;

### 4. Routing

The following diagram presents a Hub & Spoke architecture diagram with corresponding routing tables and routing rules.

<img src="images/hub_d_routing.png" width="900" height="value">




&nbsp;

> [!NOTE]
> *The CIDR ranges shown in the architecture diagram are for illustrative purposes only and should be adjusted to align with each specific use case.*

&nbsp;

&nbsp;

# License

Copyright (c) 2026 Oracle and/or its affiliates.

Licensed under the Universal Permissive License (UPL), Version 1.0.

See [LICENSE](/LICENSE.txt) for more details.
