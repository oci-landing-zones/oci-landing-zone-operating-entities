# Jsonnet Composition Guide

Follow a Blueprint Factory input from normalization through the builders to the generated files. For generation commands, tests and [snapshot publication](README.md#publishing-snapshots), see the [generator guide](README.md).

## Read The System In This Order

1. `generate.sh`
2. a thin default-mode entrypoint in `blueprints/.../*.jsonnet` or `landing_zone_multi.jsonnet`
3. `landing_zone.libsonnet`
4. `config.libsonnet`, `topology.libsonnet`, `naming.libsonnet`, `constants.libsonnet`
5. `hub/*.libsonnet`, `builders/*.libsonnet`, `workload-extensions/*`

That order reflects composition ownership, not importance. Read the small selector files first so you know what they hand into `landing_zone.libsonnet`, then read the orchestrator, then read the helpers and contributors it depends on.

## Composition Graph

```mermaid
flowchart TD
    A["gen/generate.sh"] --> B{Mode}

    B -->|default| C["thin .jsonnet entrypoint"]
    B -->|--config| D["landing_zone_multi.jsonnet"]

    C --> E["import profile/config<br/>usually profiles.libsonnet"]
    E --> F["profile wraps defaults.libsonnet"]
    C --> G["import landing_zone.libsonnet"]
    F --> H["call lz(profile.config)"]
    G --> H

    D --> I["receive config via TLA"]
    I --> J["call lz(config)"]

    H --> K["landing_zone.libsonnet"]
    J --> K

    K --> L["normalize once<br/>config.normalize(raw_config)"]
    L --> M["build shared context<br/>naming, topology, constants"]
    M --> N["collect semantic entries<br/>spokes, platforms, VCNs"]
    N --> O["hub builders"]
    N --> P["domain builders"]
    N --> Q["registered extensions"]

    O --> R["partial network fragments"]
    P --> S["partial IAM / security / observability / governance fragments"]
    Q --> T["partial standard fragments<br/>network/IAM/security/observability<br/>+ optional extra fragments"]

    R --> U["assemble result object"]
    S --> U
    T --> U

    U --> V["default mode selects one field<br/>.network, .iam, ..."]
    U --> W["config mode maps fields to filenames"]

    V --> X["single JSON document"]
    W --> Y["multi-file output set"]

    X --> Z["format_json.py"]
    Y --> Z
```

Read the graph from the middle out, not just from top to bottom. The stable center is `landing_zone.libsonnet`; the entrypoints and wrappers around it are mostly ways to feed config in and choose outputs out.

## The Main Jsonnet Patterns In This Repo

### Thin Selector Entrypoints

Most entrypoints under `blueprints/` are intentionally tiny:

```jsonnet
local profiles = import './profiles.libsonnet';
local lz = import '../../../../landing_zone.libsonnet';
lz(profiles.hub_a.config).network
```

This file does not own hub logic, subnet logic, or output assembly. It picks a config object, calls the shared orchestrator, and projects one field from the result.

That is the first pattern to look for in this repository: many `.jsonnet` files are selectors, not the place where the real composition happens.

### Normalize Once, Then Compose

`landing_zone.libsonnet` uses [render_context.libsonnet](render_context.libsonnet) to normalize the input once.

```jsonnet
local ctx = render_context.from_raw_config(raw_config);
local config = ctx.config;
```

Validate customer inputs in [config.libsonnet](config.libsonnet) and extension parameters at their boundary. Reuse [shape checks](lib/validation.libsonnet) and keep [CIDR](lib/cidrs.libsonnet) and [subnet](lib/subnets.libsonnet) errors specific. Inside trusted helpers, rely on Jsonnet errors unless a clearer message protects a deployment or security requirement.

### Build Shared Semantic Context Once

Builders and publication adapters share `ctx.n` for [naming](naming.libsonnet), `ctx.topo` for [topology](topology.libsonnet) and `ctx.realm_constants` for realm-specific values. Pass topology entries to builders for environment names, DNS segments, projects and compartment paths. Tenancy-wide groups and policies omit the `LZ` segment. Landing zone groups and policies include it.

Use the context's ordered environments, platforms and routed VCNs when building network routes. Keep networkless platforms out of the route and attachment sets. The [peering](builders/remote_peering.libsonnet) and [hybrid connectivity](builders/hybrid_connectivity.libsonnet) builders extend the existing hub DRG and contribute to one network configuration.

IAM follows the same facade pattern at the domain-builder level:

```jsonnet
local iam_builder = import 'builders/iam.libsonnet';
iam_builder(config, n, realm, topo)
```

The facade owns the public IAM builder contract, while `builders/iam/` owns compartments, identity domain objects, project policies, and tenancy/shared policies. Keep policy statement text in the owning policy module rather than hiding it behind generic string builders unless that removes real duplication.

### Collect Semantic Entries Before Building Objects

`landing_zone.libsonnet` often builds arrays of semantic entries first, then turns them into objects later:

```jsonnet
local extension_entries = [
  pe for pe in all_platform_entries
  if std.objectHas(pe.platform_config, 'extension')
];
```

The same pattern shows up for spoke environments, VCN entries, route entries, and extension results. The file does not jump straight to one giant object literal. It first decides what the meaningful units are, then uses comprehensions, `std.mapWithIndex`, and `std.foldl` to turn those units into merged objects.

That is a useful reading rule for this codebase:

- first find the semantic lists
- then find the comprehensions or folds that turn them into output fragments

### Builders Return Fragments; The Orchestrator Decides The Merge Site

This repository relies heavily on object composition with `+` and `+:`.

For example, `network_base` is assembled from hub output, hub integration, extension network fragments, and generated spoke/platform categories:

```jsonnet
local network_base = hub.pre + hub_integration_pre + extension_network + {
  network_configuration+: {
    network_configuration_categories+: spoke_categories + network_only_categories,
  },
};
```

The canonical final `assembled_network` is then built by layering routing overlays when present. Hub `pre`/`post` and extension `contributions.network` are internal composition fragments:

```jsonnet
local assembled_network =
  if hub.post != null then network_base + hub.post + hub_integration_post
  else network_base;

{
  network: assembled_network,
}
```

The pattern is consistent:

- a builder contributes a partial structure (for example, `gen/builders/network_spokes.libsonnet` and `gen/builders/hub_integration.libsonnet`)
- `landing_zone.libsonnet` decides where that structure plugs into the final result

Read `landing_zone.libsonnet` as the merge owner.

### Standard Outputs And Extension `extra` Outputs Are Different Channels

Standard result fields have fixed names such as `network`, `iam`, `security_cis1`, `security_cis2`, `observability_cis1`, `observability_cis2`, and `governance`.
Config-mode filename fan-out still maps from those standard fields, but `landing_zone_multi.jsonnet` emits only the `security_cis*` and `observability_cis*` files selected by normalized `config.cis_level`.

Extensions can contribute standard fragments into those same domains. Extensions declare network behavior with `metadata.network_mode`:

- `required`: `platform.network` must exist; the resolver validates or auto-allocates extension subnets and requires a `network` contribution.
- `forbidden`: `platform.network` must be omitted; the extension skips network routing/subnet inputs while still contributing domains such as IAM or observability.
- `optional`: `platform.network` may exist or be omitted; when present it behaves like `required`, and when absent it behaves like `forbidden`.

Generic extension outputs that belong in config mode stay under `result.extra`, then `landing_zone_multi.jsonnet` turns them into files dynamically:

```jsonnet
+ (if std.objectHas(result, 'extra') then {
  [key + '.json']: result.extra[key]
  for key in std.objectFields(result.extra)
} else {})
```

Register extensions in [landing_zone.libsonnet](landing_zone.libsonnet). The [extension resolver](extensions.libsonnet) checks `metadata(params)` and `render(params)`. Use `aggregate(results)` for shared contributions across instances of one type. Document sizing inputs for any networked placement. Keep extra filenames clear of the resolver's reserved keys.

Keep transformations specific to a published family in its own `output_builder.libsonnet` or `published.libsonnet`. Do not pass publication flags to extensions or import another family's adapter.

When workload-extension publication adapters, such as OKE or Exa multi-stack artifacts, need to strip local NAT routes or reshape network categories, use `gen/lib/publication_network.libsonnet`. Do not put publication-only helpers in `gen/platforms.libsonnet`; that file owns platform entries, routed VCN metadata, and generic platform network categories.

## Traced Example: From Entrypoint To `network`

Start with `gen/blueprints/one-oe/runtime/one-stack/oneoe_network_hub_a.jsonnet`:

```jsonnet
local profiles = import './profiles.libsonnet';
local lz = import '../../../../landing_zone.libsonnet';
lz(profiles.hub_a.config).network
```

Read it in five moves:

1. `profiles.libsonnet` wraps `defaults.libsonnet`, so `profiles.hub_a.config` is one complete config object.
2. `lz(...)` hands that config to `landing_zone.libsonnet`.
3. `landing_zone.libsonnet` normalizes the config and creates shared helper context with naming, topology, and realm constants.
4. The orchestrator builds the selected hub, derives spoke/platform integration overlays, and merges builder and extension contributions into one result object.
5. The entrypoint projects only `.network`, so this file emits one view of the shared result object instead of assembling its own network JSON.

The key assembly lines inside `landing_zone.libsonnet` build the internal `network_base`, then `assembled_network`, then publish the canonical network output:

```jsonnet
local network_base = ...;
local assembled_network =
  if hub.post != null then network_base + hub.post + hub_integration_post
  else network_base;

{
  network: assembled_network,
}
```

That is the recurring pattern in this repository. Entry points do not build outputs directly; they select a field that the orchestrator already assembled from reusable fragments.

## Where To Edit

For Jsonnet changes, merge objects with `+`, use `null` for omitted optional arguments and pass them by name. Use `//` for function signatures and parameter notes.

If you know the kind of change you need, start here:

- Change config defaults, required fields, or auto-subnet behavior: `gen/config.libsonnet`
- Change naming templates, key formats, display names, or DNS-label composition: `gen/naming.libsonnet`
- Change environment labels, platform scope semantics, or security-target rules: `gen/topology.libsonnet`
- Change how fragments are collected and merged into final result fields: `gen/landing_zone.libsonnet`
- Change hub-specific network behavior: `gen/hub/*.libsonnet`
- Change IAM, security, observability, or governance outputs: `gen/builders/*.libsonnet`
- Change extension-specific generated outputs or platform contracts: `gen/workload-extensions/*`
- Change config-mode filename fan-out: `gen/landing_zone_multi.jsonnet`
- Change which field a default-mode entrypoint emits: `gen/blueprints/.../*.jsonnet`

If you are unsure, start with `landing_zone.libsonnet` and read outward. In this repository, it is usually easier to understand the contributors after you know where their fragments are merged.
