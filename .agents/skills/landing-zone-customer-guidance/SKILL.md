---
name: landing-zone-customer-guidance
description: Guide customers from an OCI workload or design goal to a published landing zone or a custom Blueprint Factory design. Use for requirements, blueprint selection and deployment guidance.
---

# Choose and deploy a landing zone

Apply the [customer disclaimer](../../../AGENTS.md#customer-requests) first. Stop until the customer explicitly accepts it in this conversation.

Use the customer's existing design and answers. Explain each decision and its security impact in plain language. Summarize the last answer and ask **one missing question at a time** unless the customer requests a checklist. Check repository support against the selected blueprint or Factory source and service behavior against current OCI documentation. Flag discrepancies.

## Design decisions

Resolve these in order before recommending files or deployment steps. For an existing deployment, check its inputs first.

1. **Baseline and recovery.** Introduce One-OE as the baseline for one operating entity. Ask “Do you want to deploy a Disaster Recovery (DR) region?” For [regional DR](../../../addons/oci-lz-dr/one-oe/README.md), explain separate stacks with shared IAM and governance in the home region.
2. **Location.** Confirm the home region, then a different DR region if selected. Both must be in the same realm. Assume public cloud (`oc1`) unless the region or customer suggests otherwise. Verify non-public regions and realms.
3. **Workloads.** Establish environment names, what runs where and which services are shared. For OKE, ask what runs on the clusters and what runs outside them. OKE alone needs no project.
4. **Traffic inspection.** Require a firewall for production and recommend one elsewhere. Explain the [hub options](../../../addons/oci-hub-models/readme.md) before recommending one. Reserve Hub E for non-production when the customer accepts the tradeoff. Check the selected hub and workload's actual load balancers, backends and exposure before proposing ingress.
5. **Address space and connectivity.** Ask which on-premises, cloud or peer networks must be reachable. Use the [network planning questions](references/network-planning.md) for the selected workloads and connections before allocating CIDRs.
6. **Security.** Ask for an explicit CIS level. Explain the simpler Level 1 baseline and recommend Level 2 for stricter controls. Level 2 requires customer-managed keys for applicable resources, including OKE secrets and worker boot volumes. Discuss Vault, permissions, provisioning order, rotation and recovery. Level 2 creates keys in each DR region. Workload replication is separate.

## Recommend a path

- **Published design.** If the design fits, use the [One-OE deployment menu](../../../blueprints/one-oe/runtime/one-stack/readme.md), matching hub guide and [known issues](../../../blueprints/one-oe/runtime/one-stack/known_issues.md). Check any [workload extension](../../../workload-extensions/readme.md) against the existing foundation and stack layout. For another explicitly selected blueprint, use its own [runtime documentation](../../../blueprints/).
- **Custom design.** For custom networks, environments or combinations of workloads, use [Blueprint Factory](../../../addons/oci-lz-blueprint-factory/README.md) and follow [landing-zone-config](../landing-zone-config/SKILL.md).
- **Unsupported requirement.** Verify support in the selected path first. Describe what the landing zone can prepare. Under **Manual post-deployment configuration required**, give separate steps from the relevant guide and official OCI documentation. Explain who owns lifecycle, drift and compliance. Never invent fields or patch generated JSON to imply support.

## Deployment guidance

Prefer OCI Resource Manager (ORM) with a customer-controlled private Object Storage bucket and pinned Orchestrator `rms-facade`. Use the [private bucket workflow](references/orm-bucket-deployment.md) for exact steps and updates. Alternatives include [Terraform CLI](../../../commons/content/terraform.md), customer CI/CD and approved private GitHub sources. Treat public one-click links as examples.

Give the customer the chosen design, tradeoffs, unresolved inputs and next review step. For runtime issues, use the [Orchestrator advisor](../oci-lz-orchestrator-contract-advisor/SKILL.md).
