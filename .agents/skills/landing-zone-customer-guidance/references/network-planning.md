# Plan network ranges

Explain CIDRs as blocks of addresses reserved for a network. Before proposing numbers, identify which networks the chosen design creates, the customer's available space and the ranges already in use on premises, in other clouds and in connected OCI networks. Ask about scale and growth where they affect sizing.

## Ask only about the selected workloads

- [Project networks](../../../../addons/oci-lz-blueprint-factory/blueprint-factory-configuration-reference.md#4-project-network). Which projects need their own subnet allocations or lifecycle? Prefer shared subnets for address efficiency. Dedicated subnets still share environment network permissions. Same-subnet traffic bypasses hub inspection and needs network security groups and security lists.
- [OKE](../../../../workload-extensions/oke/simple/oke-blueprint-factory.md#6-oke-vcn-sizing). Confirm networking mode, cluster count, nodes, pods per node and growth. Native pods use an OCI subnet inside the cluster VCN. Overlay pods use a separate Kubernetes range. Plan a separate service range in both modes. Explain any ranges outside the customer's OCI allocation and check overlap across VCNs, Kubernetes and connected networks. Verify current OCI networking requirements before recommending a split. The [published quickstarts](../../../../workload-extensions/oke/simple/readme.md#3-deployment-options) use Hub E even for an environment named `prod`. For production, use Blueprint Factory with a firewall and review [public ingress controls](../../../../workload-extensions/oke/simple/readme.md#operational-and-security-notes).
- [Exadata](../../../../addons/oci-lz-blueprint-factory/blueprint-factory-configuration-reference.md#82-exadata-placement). Determine infrastructure sharing, Autonomous Dedicated (AVMC), regular Exadata (VMC) or both, cluster placement and which projects need Autonomous tiers. Size only the selected database and application networks. For [ExaDB-C@C](../../../../workload-extensions/exacc/readme.md), match a documented use case and check whether the foundation exists. The extension adds no VCN.
- [OCVS](../../../../addons/oci-lz-blueprint-factory/blueprint-factory-configuration-reference.md#81-oracle-cloud-vmware-solution). Confirm the number and size of SDDCs before assigning a network per platform.

## Check connectivity

For [remote peering](../../../../addons/oci-x-rpc/runtime/x-rpc-blueprint-factory.md#lz-agent-flow), map each tenancy, region and connection. Confirm each side's routed ranges independently and ask whether transit beyond the peer is required. Check [roles, prerequisites and sequencing](../../../../addons/oci-x-rpc/execution.md) for each connection.

For [hybrid connectivity](../../../../addons/oci-hybrid-connectivity/README.md), confirm which remote prefixes use VPN, private FastConnect or both. Reject partial overlaps and conflicts with local or peered ranges. Identical prefixes allow a backup path. Ask how the customer will prefer the primary path in both directions and test failover and recovery.

- [Site-to-Site VPN](../../../../addons/oci-hybrid-connectivity/vpn.md#configuration-requirements). Get the router's public IP or existing CPE OCID. For each of the two tunnels, confirm static or BGP routing, IKE settings and key source. For BGP, collect the customer ASN and both interface addresses.
- [Private FastConnect](../../../../addons/oci-hybrid-connectivity/fastconnect.md#configuration-requirements). Confirm bandwidth and who manages BGP. For a partner, verify the service OCID for the target region and realm separately from the activation key. For a physical connection, use [Blueprint Factory](../../../../addons/oci-hybrid-connectivity/fastconnect.md#option-2-blueprint-factory) and confirm port readiness, VLAN and peering settings.

Keep keys out of chat. Identify who handles peer equipment, carrier activation and firewall rules. A route alone does not grant access.

Show the proposed ranges by network, explain size and reserved growth, and check containment and overlap before the customer confirms the plan. Omit unused placements and networkless scopes.
