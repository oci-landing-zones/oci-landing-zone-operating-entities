---
name: landing-zone-config
description: Create, review or debug OCI Blueprint Factory JSON or Jsonnet inputs and generated files. Use also for editable IAM or network diagrams from landing zone artifacts.
---

# Prepare a Blueprint Factory configuration

Apply the [customer disclaimer](../../../AGENTS.md#customer-requests) first. For customer, mixed or unclear requests, stop until the customer explicitly accepts it in this conversation.

For design changes, resolve missing [design decisions](../landing-zone-customer-guidance/SKILL.md#design-decisions) first. For a diagram from existing JSON, go straight to [diagram conventions](references/diagram-conventions.md).

## Author or review the source

Start with the customer's source or the closest [Factory example](../../../addons/oci-lz-blueprint-factory/examples/). Use JSON for simple inputs and Jsonnet for composition. Keep the customer's format when editing. Check only the relevant sections of the [configuration reference](../../../addons/oci-lz-blueprint-factory/blueprint-factory-configuration-reference.md).

- Set the confirmed `region`, `region_short_name`, non-public `realm` when needed, `cis_level` and hub. A hub-only design can omit environments. Add `project_network` only for a project VCN. Check [subnet defaults](../../../addons/oci-lz-blueprint-factory/blueprint-factory-configuration-reference.md#4-project-network) before replacing or emptying a subnet map.
- Place [workload extensions](../../../addons/oci-lz-blueprint-factory/blueprint-factory-configuration-reference.md#8-workload-extensions) under shared or environment platforms according to the design. Verify network requirements and extension parameters for each placement.
- For [DR](../../../addons/oci-lz-dr/one-oe/README.md#41-deploy-the-one-oe-dr-extension), use the [paired sources](../../../addons/oci-lz-blueprint-factory/examples/oneoe-dr/). Set `dr_region` on the complete home source. Give the regional source its own region metadata. Generate each separately.
- For [remote peering](../../../addons/oci-x-rpc/runtime/x-rpc-blueprint-factory.md), model one source per landing zone and one entry per connection. Check both endpoints, routes and any cross-tenancy policies.
- For [VPN or private FastConnect](../../../addons/oci-lz-blueprint-factory/blueprint-factory-configuration-reference.md#9-vpn-and-fastconnect), use `hybrid_connectivity`. Verify physical links and access to any referenced VPN Vault secrets before the phase that uses them. FastConnect BGP MD5 requires a literal key if enabled. Keep [exports containing keys](../../../addons/oci-landingzone-studio/README.md#5-security-and-data-handling) private. The Factory never copies keys to Vault.

## Generate and verify

Before creating files, ask the customer to confirm separate private locations for the source and each output set. Keep customer artifacts out of repository fixtures. **Use a new output directory.** The [generation script](../../../gen/generate.sh) deletes existing top-level JSON files there, including any source or unrelated JSON.

With Jsonnet and Python 3 available, set `config_file` and `output_dir` to the confirmed paths and run this command from the repository root.

```sh
mkdir -m 700 "${output_dir:?}" &&
  bash gen/generate.sh --config "${config_file:?}" "$output_dir"
```

Compare the files and their contents with the requested change. Check network ranges, routes, access, CIS level, extension outputs and placeholders. Flag unexpected removals or new exposure. Use only this run's outputs for the stack, without published snapshots or stale files.

For updates, compare firewall rules and the address lists they reference against the deployed configuration. Report newly allowed sources, destinations and services, even when only an address list changed.

For [hybrid routing](../../../addons/oci-lz-blueprint-factory/blueprint-factory-configuration-reference.md#97-routing-keys-and-deployment), verify in `network.json` that both VPN tunnels and each provisioned private circuit reference the same `hc` ingress table on the existing hub DRG via `drg_route_table_id`. Avoid duplicate attachments. Check the [routing builder](../../../gen/builders/hybrid_connectivity.libsonnet) before assuming transit between external networks.

| If the result is unexpected | Inspect |
| --- | --- |
| Rejected or defaulted input | [Normalization](../../../gen/config.libsonnet) and [topology](../../../gen/topology.libsonnet) |
| Missing resource or extension | [Composition and registry](../../../gen/landing_zone.libsonnet) and the [selected extension](../../../gen/workload-extensions/) |
| Missing or extra files | [Output selection by stack scope](../../../gen/landing_zone_multi.jsonnet) |
| Terraform or Resource Manager failure | [Orchestrator advisor](../oci-lz-orchestrator-contract-advisor/SKILL.md) |

Report the source and output paths, files per stack, checks performed and unresolved values. For deployment steps, follow [deployment guidance](../landing-zone-customer-guidance/SKILL.md#deployment-guidance).
