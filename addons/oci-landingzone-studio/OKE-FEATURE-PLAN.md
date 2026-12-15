# OKE feature plan for Landing Zone Studio

Last updated: 2026-12-04

This is the working backlog for upcoming OKE improvements. Record the maintainer's requirements here as they are discussed, refine the design, and implement features gradually. The backlog tracks planned and implemented work.

## Agreed direction

- Keep the form focused; do not add a full node-pool editor or expose the upstream module's entire input schema.
- Follow the oke-rm approach: provide sample node-pool definitions in generated JSON, disabled by default, for users to customize outside the form.
- Retain the existing optional sample-node-pool switch. Determine the exact generated representation of disabled examples before implementation.
- Prioritize database and messaging connectivity integrations.
- Limit the planned add-on selection to cert-manager, metrics-server, and cluster-autoscaler.
- Add-ons may be configured only when the sample node pool is enabled.
- Defer Karpenter-specific implementation; the maintainer anticipates a managed Karpenter service.
- Preserve enhanced clusters, private API endpoints, IPv4-only networking, CIS requirements, and Landing Zone ownership of networking and IAM.
- Reuse the Landing Zone team's mandatory cost-tracking tags on OKE resources where supported; confirm the authoritative tag contract first.
- For CIS2, enable the OKE Cloud Guard integration and the required container-scanning components by default, subject to confirming the supported integration contract.
- Explore OKE integration with Full Stack Disaster Recovery (FSDR), coordinated with the Landing Zone team's work.
- Spoke NAT gateways are permitted only with Hub E. Hub A/B/C spoke internet traffic must follow the selected hub's firewall routing.

## Priority backlog

Statuses: Exploration, Awaiting requirements, Ready for implementation, In progress, Delivered, Deferred.

| ID | Priority | Feature | Status | Next step |
| --- | --- | --- | --- | --- |
| OKE-01 | P1 | Database connectivity | In progress | Review optional subnet and shared/dedicated client NSG support. |
| OKE-02 | P2 | Messaging connectivity | In progress | Review optional subnet and OCI Streaming NSG support. |
| OKE-03 | P3 | Limited add-ons | Awaiting requirements | Confirm module support and define configuration/defaults for the three selected add-ons. |
| OKE-04 | Cross-cutting | Disabled sample pools in generated JSON | Awaiting requirements | Agree examples and verify a disabled representation that provisions no pools. |
| OKE-05 | Cross-cutting | Validation, diagrams, documentation, and functional tests | Awaiting requirements | Add acceptance criteria to each feature before implementation. |
| OKE-06 | To prioritize | Landing Zone cost-tracking tags | Awaiting requirements | Confirm mandatory namespaces/keys, ownership, and propagation to OKE-created resources. |
| OKE-07 | To prioritize | CIS2 Cloud Guard and container scanning | Awaiting requirements | Confirm the exact OCI integration/scanners and implement default-on CIS2 behavior. |
| OKE-08 | To prioritize | Full Stack Disaster Recovery integration | Exploration | Align with Landing Zone FSDR work and establish supported OKE recovery scope. |

## OKE-01: Database connectivity

The generator and Studio support an optional private database subnet and per-service database NSGs for endpoints in the OKE VCN. Shared mode adds rules to the existing native pod or Flannel worker NSG. Separate mode creates dedicated client NSGs for explicit attachment. Studio shows both modes.

## OKE-02: Messaging connectivity

The generator and Studio support an optional private messaging subnet and OCI Streaming NSGs for private endpoints in the OKE VCN. Shared and separate client modes cover Kafka TCP 9092 and REST TCP 443. Studio shows both connections.

## OKE-03: Limited add-ons

Confirmed selection:

| Add-on | Planned scope | Details still to agree |
| --- | --- | --- |
| cert-manager | Optional enablement | Supported installation mechanism, defaults, configuration, and ownership. |
| metrics-server | Optional enablement | Supported installation mechanism, replica/resource defaults, and configuration. |
| cluster-autoscaler | Optional enablement and required prerequisites | Supported mechanism, IAM, target sample pool, scaling limits, and lifecycle behavior. |

Confirmed form rule: show add-on configuration only when the sample node pool is enabled.

Proposed behavior, not yet agreed:

- Omit add-on provisioning from generated JSON when the sample pool is disabled.
- Preserve saved selections so re-enabling the sample pool can restore them.
- Keep a small set of explicit controls rather than exposing arbitrary add-on properties.

Before implementation:

- Verify the released CIS OKE module and Orchestrator contracts for each add-on. Extend the appropriate module first where support is missing; do not emit unsupported fields.
- Distinguish creating IAM prerequisites from actually installing an add-on/controller.
- Define disable/removal behavior and dependencies on schedulable worker capacity.
- Decide how cluster-autoscaler manages the sample pool without Terraform repeatedly resetting its desired size.

## OKE-04: Disabled sample pool examples

Confirmed scope: generated JSON examples, disabled by default; no node-pool form editor.

Open decisions:

- Which examples to include and how to name them.
- How to represent disabled examples in the accepted Terraform input contract. Do not assume that a `create: false` field is supported or honored.
- How examples relate to the existing sample-pool switch and the add-on gate.
- How to document customization and activation without accidental resource creation.

## OKE-05: Delivery and acceptance

For each feature:

1. Record and agree requirements and acceptance criteria in this file.
2. Confirm the downstream module contract and dependencies.
3. Implement generator behavior and the minimum necessary Studio controls together.
4. Cover defaults, disabled states, saved-design import/export, resource ownership, generated IAM/networking, and diagram/flow consistency.
5. Validate native and Flannel CNI, CIS1/CIS2, sample pool enabled/disabled, and relevant Hub A/B/C/E cases.
6. Functionally test in OCI where needed; passing configuration tests alone does not establish deployed connectivity or add-on health.
7. Record the implementation PR, validation evidence, and any remaining limitations below.

Suggested delivery order: database connectivity, messaging connectivity, then add-ons. Resolve sample-pool representation before implementing add-on gating. PR boundaries and release targets remain to be agreed.

## OKE-06: Landing Zone cost-tracking tags

Maintainer request: integrate the Landing Zone team's mandatory cost-tracking tags with OKE wherever supported. The exact mandatory tag policy has not yet been verified.

Discovery and implementation plan:

- Obtain the authoritative namespace/key list, required values, cost-tracking flags, and tag-default policies from the Landing Zone team. Do not invent a parallel OKE cost-tag standard.
- Identify which tags are inherited through compartment tag defaults and which require explicit Terraform inputs.
- Map support across the cluster, node pools, worker instances/boot volumes, persistent volumes, and Service-created load balancers. Record unsupported or separately managed resources explicitly.
- Preserve required Landing Zone/IAM tags, including the existing platform authorization tag; user overrides must not silently remove mandatory tags.
- Reuse common Landing Zone values rather than adding duplicate form fields per resource type.
- Verify tags on resources actually created by OKE/CSI/CCM; configuring cluster tags alone does not prove propagation or cost attribution.

Open decisions: authoritative tag contract, resource coverage, permitted overrides, treatment of existing resources, and who owns remediation when a required tag cannot propagate automatically.

## OKE-07: CIS2 Cloud Guard and container scanning

Confirmed behavior requested: enable the OKE Cloud Guard integration with container scanners by default for CIS2.

Discovery and implementation plan:

- Verify the exact OCI feature names and components meant by container scanners. Distinguish the OKE Cloud Guard integration from existing Landing Zone Cloud Guard targets and Vulnerability Scanning configuration; do not assume they are interchangeable.
- Identify the required cluster settings, agents/add-ons if any, detector recipes/targets, IAM, regional resources, and service prerequisites.
- Reuse Landing Zone-owned Cloud Guard configuration and security compartments; avoid duplicate targets, recipes, or conflicting ownership.
- Check support in the released OCI provider, official OKE module, CIS OKE wrapper, and Orchestrator. Add missing contract support before exposing or generating inputs.
- Apply default-on behavior when CIS level is 2. Define CIS1 behavior, whether CIS2 opt-out is permitted, and its governance implications before implementation.
- Define what happens with no sample pool or with externally managed workers. The existing sample-pool gate for the three optional add-ons must not silently suppress a required CIS2 security integration. If scanning needs worker capacity, represent that prerequisite and deployment status accurately.
- Functionally verify integration enablement, scanner deployment/coverage, and reporting in Cloud Guard. Do not label the integration active solely because an input flag is set.

Open decisions: scanner scope and mechanism, default versus mandatory enforcement, no-worker behavior, unsupported-region handling, existing-cluster rollout, and security-team ownership.

## OKE-08: Full Stack Disaster Recovery (FSDR)

Maintainer request: explore OKE FSDR support and the Landing Zone team's related integration. This is discovery work, not an agreed implementation or recovery guarantee.

Discovery plan:

- Review current OCI OKE/FSDR capabilities and the Landing Zone team's design, release plans, and resource ownership.
- Assess how this fits Studio's existing Home/DR designs, regional dependencies, compartments, and IAM.
- Establish the supported recovery unit: cluster infrastructure, Kubernetes application resources, persistent data, external databases, and network/DNS dependencies. Identify which parts require separate recovery mechanisms.
- Determine supported Terraform/provider/module resources and distinguish generated configuration from DR-plan execution and operational runbooks.
- Agree protection-group membership, primary/standby relationships, readiness checks, recovery ordering, and any customer-supplied actions or dependencies.
- Define switchover, failover, failback, and test procedures with explicit acceptance criteria and customer-agreed recovery objectives; do not promise RPO/RTO before validating the complete design.

Deliverable before implementation: a feasibility assessment, dependency/ownership map, supported and unsupported scenarios, proposed Studio inputs, and a functional DR test plan.

Priority note: the original database, messaging, and limited-add-on order remains unchanged. Schedule OKE-06/07/08 explicitly after discovery; their relative delivery priority is not yet agreed.

## Deferred work

- Full node-pool configuration in the form.
- Karpenter-specific controls, policies, and installation.
- Add-ons beyond the three selected above.
- Other earlier roadmap items, including OIDC, GVA, and broader worker customization, unless explicitly reprioritized.

## Decisions and delivery log

| Date | Decision or delivery | Reference |
| --- | --- | --- |
| 2026-11-10 | Keep node-pool configuration outside the form; provide disabled examples in generated JSON. | Maintainer direction |
| 2026-11-10 | Prioritize database/messaging integrations and limit add-ons to cert-manager, metrics-server, and cluster-autoscaler. | Maintainer direction |
| 2026-11-10 | Gate add-on configuration on the sample-node-pool switch; defer Karpenter work. | Maintainer direction |
| 2026-11-10 | Add Landing Zone cost-tag integration to the backlog; verify the mandatory tag contract before implementation. | Maintainer direction |
| 2026-11-10 | Plan default-on OKE Cloud Guard integration with container scanners for CIS2; verify components and prerequisites. | Maintainer direction |
| 2026-11-10 | Explore OKE Full Stack Disaster Recovery integration alongside the Landing Zone team's work. | Maintainer direction |

| 2026-12-04 | Implemented optional database and messaging subnets, database client NSG modes, and OCI Streaming client NSG modes. Verified private Kafka and REST connectivity and isolation in both Streaming modes on an Amsterdam VCN Native cluster. | [OKE Blueprint Factory guide](../../workload-extensions/oke/simple/oke-blueprint-factory.md) |

## References

- [oke-rm source and Resource Manager schemas](https://github.com/oracle-devrel/technology-engineering/tree/main/oci-and-db/cloud-native/devops-and-containers/oke/oke-rm)
- [Studio documentation](README.md)
- [OKE Blueprint Factory guide](../../workload-extensions/oke/simple/oke-blueprint-factory.md)
