# Jsonnet composition guide

## Follow a generated artifact

The config-mode CLI and Landing Zone Studio evaluate `landing_zone_multi.jsonnet(config)`. A published entrypoint imports its local profile and selects one domain, a scoped file, or a family-specific projection. For example, the One-OE Hub A network selector calls `lz(profiles.hub_a.config).network`.

```mermaid
flowchart TD
    R["Raw config"] --> C["config.prepare"]
    W["config/workload_scopes"] -->|validated workload records| C
    P["Add-on config contracts"] -->|normalized connectivity| C
    C --> T["render_context.from_raw_config"]
    T -->|ordered local VCNs| N["builders/network"]
    N -->|local and remote destinations| X["extensions.resolve"]
    T -->|platform entries| X
    X -->|extension networks| M["network.assemble"]
    N --> M
    M --> A["assemble: domain documents"]
    X -->|other contributions| A
    A --> D["Direct domain selector"]
    A --> S["stack_outputs: scoped files"]
```

`landing_zone.libsonnet(raw_config)` prepares a context and calls `assemble.libsonnet(ctx)`. An adapter that already has that context can pass it directly to assembly. ExaCS multi-stack uses the same context for its selected extension entries and for the integrated network used by its hub publication.

## Inputs and topology

`config.libsonnet` is the input entrypoint. It delegates workload and add-on validation, applies deployment defaults, and checks constraints across domains. For example, the RPC add-on owns valid connection names and peer references. Core config checks whether those connections can belong to a regional stack and whether their CIDRs overlap local or hybrid networks. Public `normalize(raw)` returns the normalized config. Internal `prepare(raw)` also returns the workload records needed by renderers.

`config/workload_scopes.libsonnet` normalizes environments, projects, and platforms. It uses `lib/scope_inventory.libsonnet` to record subnet membership, source paths, and stable indexes. The workload normalizer owns the distinction between an omitted shared subnet map, an empty map, and an explicit map. Generic CIDR and allocation functions live in `lib/cidrs.libsonnet` and `lib/subnets.libsonnet`.

`render_context.libsonnet` composes three views of those records. `topology.libsonnet` orders environments and assigns compartment paths. `platforms.libsonnet` collects platform entries with their scopes, including networkless platforms. `lib/routed_vcns.libsonnet` derives local VCN identities, attachment keys and priorities from the networked entries. It also projects destinations for workload renderers. `builders/workload_network.libsonnet` turns those destinations into route rules and renders private platform VCN resources.

## Network and extension assembly

1. `builders/network.libsonnet(ctx)` collects contributions from the RPC and hybrid builders. Local VCNs supply attachments and LB return rules. The combined local and remote destinations supply routes and the routing context for extensions.
2. `assemble.libsonnet` resolves the registered extensions against that context. `extensions.libsonnet` checks network requirements, renders each entry, aggregates contributions by extension type, and collects extra outputs. `lib/extension_components.libsonnet` computes per-entry and per-type component selections. Family-specific defaults live in `workload-extensions/component_defaults.libsonnet`.
3. The network builder's `assemble(extension_network)` merges the selected hub, hub integration and remote connectivity, extension networks, and local spoke and platform categories. It then applies the hub and integration routing overlays when applicable. Hub C can additionally produce a network document containing backend placeholders.
4. Domain assembly merges the IAM, governance, security and observability contributions. Policy limits apply to the assembled IAM document. Flow logs use the keys of VCNs and subnets in the final network.

The hub definitions supply ordered subnet defaults, option validation, DRG transit and spoke internet egress. Each hub renderer selects subnet access, firewall resources and route rules. `hub/hub_network.libsonnet` applies those choices to the shared VCN and DRG structure. RPC owns remote peering, and the hybrid builder owns VPN and FastConnect resources and their connection-level route-table assignments.

## Observability

`builders/observability.libsonnet` selects the shared and environment scopes and composes the CIS variants. In its `observability/` directory, `alarms.libsonnet` owns metric thresholds and monitored compartments, `notifications.libsonnet` pairs event rules with topics and recipients, and `audit.libsonnet` builds the audit bucket and service connector for the selected region scope and CIS level.

Flow logging has two steps. First, `builders/observability/flow_logs.libsonnet` builds log groups and declares which network compartments to monitor. The base builder supplies environment and shared scopes. For each networked platform, the ExaCS multi-stack publisher also supplies the category keys from that platform's rendered network. Then `lib/explicit_flow_logs.libsonnet` matches each declaration to VCNs and subnets in the final network. The category restriction gives each ExaCS platform its own logs even when several platforms share a network compartment.

## Stack and publication ownership

`stack_outputs.libsonnet(domains)` selects filenames and produces deployable views according to CIS level and stack scope. Regional projection keeps local Vaults and keys and removes home-owned grant fields after extension security contributions merge. Regional base observability selects its buckets, alarms and topics before extensions merge. Selecting regional output leaves IAM and governance unevaluated.

The DR network entrypoints select the assembled network. DR security and observability entrypoints select scoped files. ExaCS and ExaCC multi-stack use `workload-extensions/exadb/publication.libsonnet` for flat IAM and observability. In the shared `exadb/` directory, `project_db.libsonnet` resolves component and project placement, `compartments.libsonnet` renders nested or flat compartment resources, and `iam.libsonnet` builds groups and grants for the resulting scopes. The ExaCS adapter owns its staged network outputs. Shared publication-only network transformations live in `lib/publication_network.libsonnet`.

## Where to edit

| Change | Owner |
|---|---|
| Deployment settings and cross-domain constraints | `config.libsonnet` |
| Workload input shape and membership | `config/workload_scopes.libsonnet`, `lib/scope_inventory.libsonnet` |
| RPC connection fields and identity | `addons/oci-x-rpc/config.libsonnet` |
| Local VCN identity, route priority and peer selection | `lib/routed_vcns.libsonnet` |
| Environment order, naming and placement | `topology.libsonnet`, `naming.libsonnet`, `platforms.libsonnet` |
| Hub policy and renderer registration | `hub/definitions.libsonnet`, `hub/models.libsonnet` |
| Shared hub VCN and DRG resources, model-specific routes | `hub/hub_network.libsonnet` and the corresponding `hub/hub_a.libsonnet` through `hub/hub_e.libsonnet` renderer |
| Private platform VCNs and shared spoke route rules | `builders/workload_network.libsonnet` |
| Network merge order, attachment and spoke rendering | `builders/network.libsonnet`, `builders/hub_integration.libsonnet`, `builders/network_spokes.libsonnet` |
| Domain merge order and extension registration | `assemble.libsonnet` |
| IAM, security or governance resources | The corresponding module in `builders/`. IAM subdomains live in `builders/iam/` |
| Alarm thresholds, event rules and recipients, audit collection | `builders/observability/alarms.libsonnet`, `notifications.libsonnet` and `audit.libsonnet`, respectively |
| Flow log declarations and resolution against deployed networks | `builders/observability/flow_logs.libsonnet` and `lib/explicit_flow_logs.libsonnet` |
| Complete/regional filename selection and post-merge projection | `stack_outputs.libsonnet` |
| Published artifact shape | The family's entrypoint or output adapter |
