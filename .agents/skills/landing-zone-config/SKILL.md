---
name: landing-zone-config
description: Use when authoring, reviewing, or debugging Blueprint Factory input used by `gen/generate.sh --config`, especially when adding environments, shared platforms, environment platforms, hub changes, or extension-backed network layouts.
---

# Landing Zone Config

## Overview

Use this skill when work should go through the Blueprint Factory instead of editing generated JSON files directly.

Core principle: treat the landing zone config as the source of truth, then verify behavior against the Blueprint Factory normalization and orchestration code before changing schema assumptions.

`AGENTS.md` remains canonical for customer safety, discovery, artifact placement, unsupported resources, and deployment defaults. If the request starts as customer design or deployment guidance and the customer path is not yet chosen, use `landing-zone-customer-guidance` first. This skill starts after the conversation has reached the Blueprint Factory path or the user explicitly asks for Blueprint Factory config-mode details.

## When to Use

- Creating a new config file for `bash gen/generate.sh --config ...`
- Reviewing or fixing an Blueprint Factory topology change
- Adding or changing `environments`, `project_network`, `platforms`, or `shared_platforms`
- Wiring a platform extension such as `oke_simple`
- Debugging why Blueprint Factory config mode generated an unexpected JSON output or omitted a file

Do not use this skill for legacy checked-in JSON output edits unless the task is explicitly about the Blueprint Factory path.
Do not use this skill as the first response to an open-ended customer request such as "I want landing zone to run OKE" when the required customer discovery decisions are still unknown.

## Workflow

1. Start with the source-of-truth files:
   - `gen/AGENTS.md` for architecture, schema intent, and generator guardrails
   - `gen/config.libsonnet` for required fields and normalization rules
   - `gen/landing_zone.libsonnet` for orchestration and topology behavior
   - `gen/landing_zone_multi.jsonnet` for config-mode outputs
2. Before creating files, ask where the config source file should live and where the generated landing zone outputs should go. Use separate paths.
3. Build the config as a Jsonnet object, not raw JSON, so imports and composition stay available.
4. Ask for the target OCI region before authoring customer config. Default `realm` to `oc1` when it is not provided, and set `realm` explicitly for non-`oc1` deployments such as `oc19`.
5. Keep only the smallest top-level shape first: `hub`, plus region values when the customer has provided them and realm only when needed. Add `environments` only when the Landing Zone has named environments.
6. Add environments and platforms incrementally, then run Blueprint Factory config mode and inspect the generated outputs.
7. When behavior is unclear, prefer reading the normalization and extension code over guessing from checked-in JSON.
8. If the question is about Orchestrator runtime behavior, dependency files, output files, Resource Manager source settings, or duplicate top-level configuration collisions, use `oci-lz-orchestrator-contract-advisor` as a supporting verifier rather than expanding this skill into runtime troubleshooting.
9. For customer deployment handoff, read `../landing-zone-customer-guidance/references/orm-bucket-deployment.md` and provide the exact file list for each generated stack. For documented updates, reuse the same ORM stack and state. This is advisory guidance only: do not upload the files or invoke ORM Plan, Apply, Destroy, stack updates, or monitoring from this skill.

## Quick Rules

| Topic | Rule |
|---|---|
| Required fields | `hub.kind` and `hub.network.vcn` are mandatory. `environments` is optional and defaults to `{}` for a hub-only Landing Zone. |
| Region defaults | `region` and `region_short_name` must be provided together or omitted together; when omitted (or both explicitly set to `null`) they default to `eu-frankfurt-1` and `fra`. |
| Stack scope | `stack_scope` defaults to `complete`; `regional` supports platforms and registered extensions, including regional CIS2 Vaults/keys, while omitting home-owned IAM, governance, Cloud Guard, and Security Zones. |
| DR region | Set `dr_region` on the complete home config to include the selected DR Object Storage service in its key-use policy. The regional source has its own `region` and `region_short_name`. |
| Identity domain | The Home stack creates the common domain. Set a custom name with `identity_domains.common.display_name` and reuse that name for dependent workloads and DR. |
| Security controls | Home manages Cloud Guard by default. When managed externally, confirm it is already enabled and set `enable_cloud_guard: false`. Use `enable_vulnerability_scanning` for regional host scanning. |
| Security targets | The complete stack includes Recipe 01 by default (`enable_landing_zone_security_zone`). Set `security_targets` for optional Recipe 02 environment zones in a separate add-on stack. |
| Hub kinds | Only `hub_a`, `hub_b`, `hub_c`, and `hub_e` are valid. |
| Hub subnets | Omission auto-generates the canonical map. To remove monitoring, management or DNS in any supported hub, provide an explicit map that omits the corresponding `mon`, `mgmt` or `dns` key and retains all required subnets. Keep `mgmt` when OCI Bastion is enabled. |
| Shared project subnets | Omitted generates default `web`, `app`, `db`, `infra`; `{}` emits none; a non-empty map is exact and suppresses all implicit defaults. |
| Dedicated project subnets | Use `projects.<project>.subnets`; they require `project_network`, must not overlap any shared/dedicated subnet, and remain in the environment `NETWORK` compartment. |
| Shared vs dedicated | Recommend shared subnets by default for address efficiency. Dedicated subnets provide separate project CIDR allocation, not IAM isolation; access is governed at the environment network compartment. Same-subnet traffic is controlled by NSGs/security lists, not the hub firewall. |
| Project subnet routing | Omit `project_network.subnet_routing` for `vcn`; use `hub` with firewalled Hub A, B, or C. Hub C requires real firewall backend targets; Hub E is rejected. |
| Platform subnets | Platforms need explicit subnets unless they also declare an extension that provides subnet metadata. |
| Realm | `realm` is optional and defaults to `oc1`, including when explicitly set to `null`; supported config realms are `oc1` and `oc19`. |
| CIS level | `cis_level` is optional and technically defaults to `2`, but customer-use discovery must obtain an explicit CIS1/CIS2 choice. CIS2 is recommended and adds CMEK dependencies for applicable resources; set `1` for the less complex CIS1 output set. |
| Notifications | Map the customer's shared list to `notification_emails.default` or supply topic-specific lists. See [topic ownership and overrides](references/schema-and-behavior.md#observability-notifications). |
| Extensions | Extension `type` must be registered in `gen/landing_zone.libsonnet`. |
| Config-mode network outputs | `network.json` is the canonical network output for every hub. |
| RPC config | Model each Landing Zone in a separate source config and each requested connection under top-level `remote_peering_connections`; read `gen/addons/oci-x-rpc/AGENTS.md`, derive local VCNs dynamically, and collect per-connection role, peer region, reviewed remote CIDRs, requestor peer reference, cross-tenancy peer tenancy OCID, and the foreign requestor group OCID only for acceptors. |
| VPN/FastConnect | Use top-level `hybrid_connectivity` and read `gen/addons/oci-hybrid-connectivity/AGENTS.md`. The current contract supports inline keys, existing VPN Vault secret OCIDs and custom attachment tables. Use the same pinned Orchestrator `rms-facade` deployment as the rest of the landing zone. Existing secret references and physical connections must be ready before their connectivity apply; do not imply automatic Vault secret creation or external peer configuration. |
| Artifact placement | Ask for both the config file location and the output directory before creating customer artifacts; do not default them into `tests/`. |
| Unsupported resources | Do not add unsupported config keys or fake extension types. Generate only supported prerequisites, then document the unsupported resource as manual post-deployment configuration. |
| Networked extension CIDRs | Include CIDRs only for network scopes the selected config will emit; do not allocate for unchosen optional placement branches or networkless/infrastructure-only scopes. |
| Preferred deployment | ORM with a customer-controlled private Object Storage bucket through a pinned Orchestrator `rms-facade`; Terraform CLI and customer CI/CD remain alternatives. |
| ExaCS network | Network is required for ExaCS AVMC/VMC placement and forbidden for ExaCS infrastructure-only placement. |
| ExaCS project DB tiers | Use `project_db_compartments` only for Autonomous Database Dedicated project tiers; `project_network` is only needed when the environment also needs project network resources. |

## Authoring Guidance

- Prefer one small config file per scenario and compose from imports if reuse is needed.
- For regional DR, collect both regions explicitly, set `dr_region` on the complete home config, and author the acceptor there. Author the requester in a regional-scope DR config with its own region metadata, then generate each independently with `--config`. The complete home stack must provision matching compartment, governance, and extension IAM prerequisites. CIS2 regional output creates its own Vaults and keys; existing workload key and secret replication remains separate.
- For customer-use work, keep config sources and generated outputs in customer-chosen or explicitly approved working directories. Reserve `tests/gen/testdata/...` for repo-development fixtures and automated tests, not customer artifact placement.
- Use `project_network` only for environments that should produce spoke VCN outputs.
- Put environment-scoped platforms under `environments.<env>.platforms`.
- Put shared platforms under top-level `shared_platforms`.
- Treat the three shared-subnet states deliberately: omit the map for the four defaults, use `{}` for none, or provide the complete exact map. The factory never adds standard shared subnets around a supplied map.
- Before authoring project subnet maps, confirm shared versus dedicated placement. Explain that per-project subnet allocation can strand addresses in mostly empty ranges and is not an IAM boundary. Also explain that dedicated placement does not send same-subnet traffic through the hub firewall; NSGs and security lists remain mandatory for that traffic.
- Resolve network-producing extension scope and sizing before CIDR allocation; make any deliberate reserved space explicit in the customer-facing rationale.
- When selecting CIDRs, check whether the landing zone will connect to on-premises or other clouds; any routed OCI or Kubernetes ranges must avoid overlap with those external networks.
- When adding a new extension-backed platform, verify both the config schema and the extension contract.
- For OKE, read `gen/workload-extensions/oke/AGENTS.md` before giving exact CIDR splits or networking contract guidance.
- For RPC, read `gen/addons/oci-x-rpc/AGENTS.md`; create one config per Landing Zone, allow multiple named connections when the graph requires them, omit `peer_id` on each acceptor edge, require it on each requestor edge, and never hardcode environment names or counts.
- Keep RPC `remote_cidrs` separate from local topology. Include every reviewed peer VCN range that must be reachable, and reject overlaps with local hub, environment, and platform VCNs.
- For ExaCS, complete the placement decisions in `AGENTS.md`, then use `gen/workload-extensions/exacs/AGENTS.md` for the config mapping.
- For ExaDB-C@C, complete the placement decisions in `AGENTS.md`, then use the generator guide under `gen/workload-extensions/exacc/` for config and publication semantics.
- If a requested resource is unsupported by Blueprint Factory config mode, keep unsupported resources out of generated files and mark the separate work as "Manual post-deployment configuration required."

## FinOps tag configuration

Use the choices from step 11 of root `AGENTS.md`. Follow the [Blueprint Factory configuration reference](../../../addons/oci-lz-blueprint-factory/blueprint-factory-configuration-reference.md#cost-tags-and-budgets) for the supported fields, budget presets and examples.

- Record `cost_governance.tags_enabled` explicitly. Omitting the entire object disables FinOps tags and produces no budgets. Supplying the object enables tags unless `tags_enabled` is false. New Studio designs explicitly select the landing-zone compartment budget with tags off. To reproduce that selection in Factory config, select `BUDGET-LANDINGZONE-KEY` under `budgets`. IAM role tags remain available.
- For enabled designs use `default_owner_email`, `cost_center_assignments` and `cost_center_business_units`; use `tag_value_lists` for customer business values. Multiple values within one scope filter are alternatives; all active dimensions must match. A null, empty or omitted filter leaves that dimension unrestricted. Two matching centers on a resource without an explicit assignment fail generation. An unmatched resource can receive `tobedefined`; review generated labels and resolve missing assignments with the customer.
- Select each wanted budget under `budgets`; an empty map selects none. Supply confirmed common recipients in the array `default_budget_recipent_emails` or override with a budget's comma-separated `recipients`. Keep each active target unique. Preserve selected amounts, threshold percentages and any per-budget override.
- Check the complete output's `governance.json` for the six required Tag Defaults when enabled, the reviewed budgets and their alert recipients. Use the same tag settings in the regional source and verify the resulting labels on supported DR resources. Definitions and budgets belong to Home. Check workload-specific tag propagation limits in the [One-OE cost governance guide](../../../blueprints/one-oe/runtime/one-stack/cost-governance.md).

## Verification

- Run `bash gen/generate.sh --config <config_file> [output_dir]` for normal Blueprint Factory generation.
- When validating a customer config, point generation at a separate output directory such as a temp directory or customer-approved working directory rather than a repo test fixture path.
- If you need raw multi-output behavior without formatting, run `jsonnet --multi <output_dir>/ --tla-code-file config=<config_file> gen/landing_zone_multi.jsonnet`.
- Verify `network.json` and the selected final `security_cis*.json` and `observability_cis*.json` for both stack scopes. Verify `iam.json` and `governance.json` for complete scope only. Check for the separate `security_zones_environment_cis*.json` when the complete design selects environment zones. Hub backends and workload-extension files depend on the design. Use the config-mode files for the initial stack and the [deployment guide](../landing-zone-customer-guidance/references/orm-bucket-deployment.md) for conditional later steps.
- For RPC graphs, verify every acceptor edge omits `peer_id`/`peer_key`, every requestor edge contains the reviewed peer reference, all network outputs contain the expected per-edge RPC routes and DRG surfaces, and only cross-tenancy configs add RPC IAM policies.

## References

- For the customer-facing supported configuration shape, read `addons/oci-lz-blueprint-factory/blueprint-factory-configuration-reference.md`.
- For the schema and behavior map, read `references/schema-and-behavior.md`.
- For starter patterns and repo-native examples, read `references/examples.md`.
- For ORM + private Object Storage deployment and staged in-place updates, read `../landing-zone-customer-guidance/references/orm-bucket-deployment.md`.
- For Blueprint Factory OKE semantics and CIDR guardrails, read `gen/workload-extensions/oke/AGENTS.md`.
- For Blueprint Factory RPC roles, routing, IAM, CIDR guardrails, publication, and deployment order, read `gen/addons/oci-x-rpc/AGENTS.md`.
- For Blueprint Factory ExaCS placement and component semantics, read `gen/workload-extensions/exacs/AGENTS.md`.
