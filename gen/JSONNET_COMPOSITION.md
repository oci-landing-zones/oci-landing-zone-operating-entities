# Jsonnet composition guide

## Follow a generated artifact

The config-mode CLI and Landing Zone Studio evaluate `landing_zone_multi.jsonnet(config)`. A published entrypoint imports its local profile and selects one domain, a scoped file, or a family-specific projection. For example, the One-OE Hub A network selector calls `lz(profiles.hub_a.config).network`.

```mermaid
flowchart TD
    R["Raw config"] --> C["render_context.from_raw_config"]
    C --> A["assemble(ctx)"]
    C --> N["Network routing and local attachments"]
    N --> X["Extension resolution with routed destinations"]
    N --> M["Network assembly"]
    X --> M
    X --> A
    M --> A
    A --> D["Domain selector"]
    A --> S["stack_outputs(domains)"]
    A --> P["Family-specific projection"]
    S --> F["Stack-owned files"]
```

`landing_zone.libsonnet(raw_config)` prepares a context and calls `assemble.libsonnet(ctx)`. An adapter that already has that context can pass it directly to assembly. ExaCS multi-stack uses the same context for its selected extension entries and for the integrated network used by its hub publication.

## Inputs and topology

`config.libsonnet` owns input validation. Its public `normalize(raw)` returns the normalized config. The internal preparation path retains network membership and the source paths used in diagnostics. Omitting `project_network.network.subnets` generates the standard shared subnets. An empty map creates none, and a nonempty map supplies the shared subnets. Individual projects can also define dedicated subnets under `projects.<name>.subnets`.

`topology.libsonnet` assigns semantic environment order and supplies resource-name segments and compartment paths. `render_context.libsonnet` makes those entries, ordered spokes, platform scopes, local VCNs, hub model and example LB backends available to renderers. Networkless platforms still contribute to domains such as IAM.

## Network and extension assembly

1. `builders/network.libsonnet(ctx)` collects contributions from the RPC and hybrid builders. Local VCNs supply attachments and LB return rules. The combined local and remote destinations supply routes and the routing context for extensions.
2. `assemble.libsonnet` resolves the registered extensions against that context. `extensions.libsonnet` checks network requirements, renders each entry, aggregates contributions by extension type, and collects extra outputs.
3. The network builder's `assemble(extension_network)` merges the selected hub, hub integration and remote connectivity, extension networks, and local spoke and platform categories. It then applies the hub and integration routing overlays when applicable. Hub C can additionally produce a network document containing backend placeholders.
4. Domain assembly merges the IAM, governance, security and observability contributions. Policy limits apply to the assembled IAM document. Flow logs use the keys of VCNs and subnets in the final network.

The hub definitions supply ordered subnet defaults, option validation, DRG transit and spoke internet egress. Each hub renderer selects subnet access, firewall resources and route rules. `hub/hub_network.libsonnet` applies those choices to the shared VCN and DRG structure. RPC owns remote peering, and the hybrid builder owns VPN and FastConnect resources and their connection-level route-table assignments.

## Stack and publication ownership

`stack_outputs.libsonnet(domains)` selects filenames and produces deployable views according to CIS level and stack scope. Regional projection keeps local Vaults and keys and removes home-owned grant fields after extension security contributions merge. Regional base observability selects its buckets, alarms and topics before extensions merge. Selecting regional output leaves IAM and governance unevaluated.

The DR network entrypoints select the assembled network. DR security and observability entrypoints select scoped files. ExaCS and ExaCC multi-stack use `workload-extensions/exadb/publication.libsonnet` for flat IAM and observability. The ExaCS adapter owns its staged network outputs. Shared publication-only network transformations live in `lib/publication_network.libsonnet`.

## Where to edit

| Change | Owner |
|---|---|
| Input shape, subnet validation and overlap diagnostics | `config.libsonnet`, `lib/scope_inventory.libsonnet`, `lib/subnets.libsonnet` |
| Environment order, naming and placement | `topology.libsonnet`, `naming.libsonnet`, `platforms.libsonnet` |
| Hub policy and renderer registration | `hub/definitions.libsonnet`, `hub/models.libsonnet` |
| Shared hub VCN and DRG resources, model-specific routes | `hub/hub_network.libsonnet` and the corresponding `hub/hub_a.libsonnet` through `hub/hub_e.libsonnet` renderer |
| Private platform VCNs and shared spoke route rules | `builders/workload_network.libsonnet` |
| Network merge order, attachment and spoke rendering | `builders/network.libsonnet`, `builders/hub_integration.libsonnet`, `builders/network_spokes.libsonnet` |
| Domain merge order and extension registration | `assemble.libsonnet` |
| IAM, security, observability or governance resources | The corresponding module in `builders/`. IAM subdomains live in `builders/iam/` |
| Complete/regional filename selection and post-merge projection | `stack_outputs.libsonnet` |
| Published artifact shape | The family's entrypoint or output adapter |
