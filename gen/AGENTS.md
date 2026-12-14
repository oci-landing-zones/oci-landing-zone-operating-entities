# OCI Landing Zone Jsonnet -- Architecture & Conventions

The `gen/` Jsonnet implementation powers the [Blueprint Factory](../addons/oci-lz-blueprint-factory/README.md). This contributor guide uses implementation terms such as generator, config mode, and Jsonnet where technical precision is required.

## 1. File Organization

```
gen/
├── landing_zone.libsonnet       # Raw config -> assembled domain documents
├── assemble.libsonnet           # Prepared context -> assembled domain documents
├── stack_outputs.libsonnet      # Domain documents -> files owned by this stack
├── landing_zone_multi.jsonnet   # --multi wrapper for config mode
├── config.libsonnet             # Deployment settings and cross-domain validation
├── config/workload_scopes.libsonnet # Environment, project and platform input normalization
├── render_context.libsonnet     # Shared normalized render context for orchestration/adapters
├── constants.libsonnet          # Realm-specific constants (service labels, etc.)
├── defaults.libsonnet           # Generic default configs per hub type (for default mode)
├── naming.libsonnet             # Single naming template for all resources
├── topology.libsonnet           # Environment ordering, labels and compartment placement
├── platforms.libsonnet          # Scoped inventory of shared and environment platforms
├── generate.sh                  # Entry point: default mode or --config mode
├── lib/
│   ├── scope_inventory.libsonnet    # Normalized project, subnet and platform membership
│   ├── routed_vcns.libsonnet         # Local VCN identities, priorities and workload route targets
│   ├── extension_components.libsonnet # Cross-entry extension component summary
│   ├── environment_names.libsonnet # Shared environment labels and compact identifiers
│   ├── network_scope_names.libsonnet # Compact identifiers for known network scopes
│   ├── policy_limits.libsonnet        # Generated IAM policy safety checks
│   └── publication_network.libsonnet  # Publication-only network projection helpers
│
├── hub/                         # Hub builders (one per hub type)
│   ├── definitions.libsonnet    # Subnet defaults, supported options and routing behavior
│   ├── models.libsonnet         # Hub definitions and renderers indexed by kind
│   ├── hub_network.libsonnet    # Shared hub VCN, DRG, inspection resources and overlays
│   ├── hub_common.libsonnet     # Route, gateway and security rule primitives
│   ├── hub_lb.libsonnet         # Load balancer components (SL, NSG, L7 LB)
│   ├── hub_nfw.libsonnet        # OCI Network Firewall policy builder
│   ├── hub_a.libsonnet          # Dual-firewall hub (DMZ + Internal NFW)
│   ├── hub_b.libsonnet          # Single-firewall hub (one NFW)
│   ├── hub_c.libsonnet          # Third-party firewall hub (NLB-fronted)
│   ├── hub_d.libsonnet          # Active/Passive firewall hub (floating private IPs)
│   └── hub_e.libsonnet          # No-firewall hub (DRG-only routing)
│
├── builders/                    # Domain and network-assembly builders
│   ├── network.libsonnet        # Integrated network routing and assembly
│   ├── workload_network.libsonnet # Spoke routing and generic private platform VCNs
│   ├── hub_integration.libsonnet
│   ├── network_spokes.libsonnet
│   ├── iam.libsonnet            # IAM facade; subdomains live under builders/iam/
│   ├── iam/
│   │   ├── compartments.libsonnet
│   │   ├── context.libsonnet
│   │   ├── identity_domains.libsonnet
│   │   ├── project_policies.libsonnet
│   │   └── tenancy_policies.libsonnet
│   ├── security.libsonnet
│   ├── observability.libsonnet  # Select scopes and compose the CIS variants
│   ├── observability/           # Alarms, events and topics, audit connectors, and flow logs
│   └── governance.libsonnet
│
├── workload-extensions/         # Pluggable extensions (extension-specific docs may have AGENTS.md)
│   ├── exadb/                   # Shared ExaDB helpers used by ExaDB extensions
│   ├── exacc/                   # ExaDB-C@C extension; see its local guide
│   ├── exacs/                   # ExaDB-D / ExaCS extension; see workload-extensions/exacs/AGENTS.md
│   ├── ocvs/                    # OCVS extension; see workload-extensions/ocvs/AGENTS.md
│   └── oke/simple/
│       ├── oke_builder.libsonnet # Shared OKE builder internals
│       ├── oke_simple.libsonnet # Generic extension wrapper
│       ├── single-stack/
│       │   ├── profiles.libsonnet
│       │   ├── output_builder.libsonnet
│       │   └── *.jsonnet
│       └── multi-stack/
│           ├── profiles.libsonnet
│           ├── output_builder.libsonnet # Profile-to-JSON publication output builder
│           └── *.jsonnet
│
├── addons/oci-hub-models/         # Published addon hub-model entrypoints
│   ├── profiles.libsonnet
│   ├── published.libsonnet
│   ├── hub_a/
│   ├── hub_b/
│   ├── hub_c/
│   └── hub_e/
│
└── blueprints/one-oe/runtime/one-stack/  # Entry-point .jsonnet files (default mode)
    ├── profiles.libsonnet
    └── *.jsonnet
```

## 2. Generation Mental Model

Two entry modes feed the same composition engine: default mode starts from many checked-in `.jsonnet` entrypoints, while config mode starts from one config object.

```mermaid
flowchart TD
    A["gen/generate.sh"] --> B{Mode}
    B -->|default| C["Scan checked-in .jsonnet entrypoints under gen/"]
    B -->|--config| D["Load user config with --tla-code-file"]

    C --> F["Select profile and publication view"]
    D --> H["landing_zone_multi.jsonnet"]
    F --> L["Prepare render context and assemble domains"]
    H --> L
    L --> G["Domain or family-specific publication"]
    L --> K["stack_outputs.libsonnet selects scoped files"]
    G --> Q["Jsonnet emits raw JSON"]
    K --> Q
    Q --> R["format_json.py"]
    R --> S["Default mode output<br/>mirrored checked-in JSON paths"]
    R --> T["Config mode output<br/>named files in chosen output directory"]
```

### How To Read The Flow

- Default mode starts from many checked-in entrypoints.
- Config mode starts from one user-supplied config object.
- Both modes can reuse domain assembly through `landing_zone.libsonnet(raw_config)` or `assemble.libsonnet(ctx)`. Family-specific publication can also select its own subset of prepared inputs.

### Core Patterns

- `generate.sh` handles mode selection, file discovery, Jsonnet invocation, and formatting orchestration (it invokes `format_json.py`).
- `config.libsonnet` handles normalization and auto-subnet calculation.
- `render_context.libsonnet` centralizes normalized config, topology, spoke ordering, VCN lists, shared-only config, and example LB backend derivation for render-time consumers.
- `landing_zone.libsonnet` prepares a raw config. `assemble.libsonnet` takes the prepared context, resolves extensions and merges domain contributions. `builders/network.libsonnet` owns the integrated network merge order.
- `gen/builders/iam.libsonnet` is a facade. IAM subdomain ownership lives under `gen/builders/iam/`: compartments, identity domain objects, project policies, and tenancy/shared policies.
- Builders that need environment identity, resource key segments, display segments, DNS segments, or compartment paths should use topology entries from `topology.libsonnet` instead of passing raw environment-name strings across builder boundaries.
- `gen/builders/network_spokes.libsonnet` renders project subnets and NSGs. Spokes, generic platforms, ExaCS and OCVS consume shared routes from `gen/builders/workload_network.libsonnet`. Each workload supplies its own subnet and security requirements.
- DRG and hub integration overlays are delegated to `gen/builders/hub_integration.libsonnet`.
- `extensions.libsonnet` owns extension metadata/render contract resolution. An extension builder may also expose `aggregate(results)` to contribute shared artifacts across all instances of its type; the composition core merges those contributions without importing extension-specific code. `gen/lib/extension_components.libsonnet` summarizes selections across entries. `gen/workload-extensions/component_defaults.libsonnet` defines the defaults for built-in families.
- `landing_zone_multi.jsonnet` is the config-mode entrypoint. `stack_outputs.libsonnet` projects its assembled result to stack-owned files.
- `format_json.py` is the final presentation formatting step invoked after Jsonnet evaluation.

### Maintenance Rule

Update this diagram when any of these change:

- the generator entry modes
- the responsibility split between normalization, orchestration, and output fan-out
- the output emission pattern

## Published Profiles

- `config` means a canonical input object passed into `landing_zone.libsonnet`.
- `profile` means a repo-owned canonical published configuration for a committed JSON family.
- `defaults` are reusable baselines only. Published products must not be owned by `defaults`.
- Committed JSON files are approved generated snapshots. They are not hand-maintained source objects.
- `jsonnet --multi` is reserved for `bash gen/generate.sh --config ...`. It must not be used to generate the committed snapshot files under `blueprints/` or `workload-extensions/`.
- Each published family owns its local profiles file:
  - `gen/blueprints/one-oe/runtime/one-stack/profiles.libsonnet`
  - `gen/workload-extensions/oke/simple/single-stack/profiles.libsonnet`
  - `gen/workload-extensions/oke/simple/multi-stack/profiles.libsonnet`
  - `gen/workload-extensions/ocvs/profiles.libsonnet`
  - `gen/workload-extensions/exacc/single-stack/profiles.libsonnet`
  - `gen/workload-extensions/exacc/multi-stack/profiles.libsonnet`
  - `gen/workload-extensions/exacs/single-stack/profiles.libsonnet`
  - `gen/workload-extensions/exacs/multi-stack/profiles.libsonnet`
  - `gen/addons/oci-hub-models/profiles.libsonnet`
  - `gen/addons/oci-hybrid-connectivity/profiles.libsonnet`
  - `gen/addons/oci-x-rpc/profiles.libsonnet`
  - `gen/addons/oci-security-zones/profiles.libsonnet` (standalone security-only publication; see its local guide)
  - `gen/addons/oci-lz-dr/one-oe/profiles.libsonnet`
- Published entrypoints must stay thin:
  - import the local `profiles.libsonnet`
  - call `landing_zone.libsonnet`, import and call the canonical `landing_zone_multi.jsonnet` output map, or call a local `output_builder.libsonnet` or `published.libsonnet` adapter with one profile config
  - select exactly one result field or canonical output filename
- Published entrypoints must not rewrite outputs, compose checked-in JSONs together, import another published entrypoint as a wrapper, or push publication flags down into generic extension params.

### Profile Output Builder Pattern (`output_builder.libsonnet`)

A profile is the predefined Jsonnet config used to generate committed repository JSON artifacts. A profile lives in a local `profiles.libsonnet` file. An `output_builder.libsonnet` lives next to the profile and transforms that profile's rendered landing-zone result into the exact JSON surfaces committed for that published family.

Rules:

- Use a local `output_builder.libsonnet` when committed JSON output names or shapes need a stable publication projection over a profile config.
- Keep profile data and output shaping separate. Profiles own predefined parameters; output builders own projection and transformation.
- Output builders may pass through generic `landing_zone.libsonnet` outputs when the generated shape already matches the committed JSON contract.
- Output builders may reshape only the published output surface. Do not push publication flags into generic extension params.

Current output builders:

- `gen/workload-extensions/oke/simple/{single-stack,multi-stack}/output_builder.libsonnet` — own the profile-to-committed-JSON output surfaces for published OKE simple artifacts. The multi-stack builder owns the publication-only OKE network and identity projections.
- `gen/workload-extensions/ocvs/output_builder.libsonnet` — owns the profile-to-committed-JSON output surface for published OCVS artifacts.

### Published Adapter Pattern (`published.libsonnet`)

A `published.libsonnet` is a publication-only adapter that lives next to the published entrypoints it serves. It exists when a published JSON family needs a projection of the composition that the generic `landing_zone.libsonnet` does not (and should not) emit by itself.

Rules:

- A `published.libsonnet` is an internal adapter to one published family. It is not a public API; nothing outside the family that owns it should import it.
- It encapsulates publication-shaped projections so that generic extension contracts and `landing_zone.libsonnet` outputs remain unchanged by repo publication concerns.
- A new `published.libsonnet` is justified only when a published family genuinely needs a shape that the generic core does not produce. Prefer adding fields to `landing_zone.libsonnet` when the projection is useful to all consumers.
- Published entrypoints in the same family import this adapter directly (e.g., `local published = import './published.libsonnet';`) and call its renderer with one profile config.

Current adapters:

- `gen/addons/oci-hub-models/published.libsonnet` — owns the hub-only addon network publication adapter used by the committed hub model JSON artifacts under `addons/oci-hub-models/`. It reuses `gen/render_context.libsonnet` for normalization/topology-derived inputs while preserving the hub-only network contract and shared-only IAM/governance projections.
- `gen/workload-extensions/exacc/{single-stack,multi-stack}/published.libsonnet` — own ExaDB-C@C stack-local publication projections.
- `gen/workload-extensions/exacs/multi-stack/published.libsonnet` — owns ExaDB-D / ExaCS multi-stack publication projections.

Extension-specific adapters are documented in the owning extension directory when an extension has its own `AGENTS.md`.
Add-on-specific adapters are documented in the owning add-on directory when an add-on has its own `AGENTS.md`.

## 3. Config Schema

A landing zone config is a Jsonnet object passed to `landing_zone.libsonnet`:

```jsonnet
{
  region: 'eu-frankfurt-1',            // optional, but must be paired with region_short_name when set
  region_short_name: 'fra',            // optional, but must be paired with region when set
  realm: 'oc1' | 'oc19',                // optional, defaults to 'oc1'
  cis_level: 1 | 2,                     // optional, defaults to 2; config-mode emits only this CIS level
  stack_scope: 'complete' | 'regional', // optional, defaults to complete
  dr_region: 'eu-amsterdam-1',         // optional: DR Object Storage principal in home IAM
  security_targets: ['prod'],          // optional, selects Recipe 02 environments in a separate stack
  hub: {
    kind: 'hub_a' | 'hub_b' | 'hub_c' | 'hub_d' | 'hub_e',
    network: {
      vcn: '10.0.0.0/21',
      subnets: { ... },                  // optional: defaults to /24s, except Hub D ha uses /28
    },
  },
  environments: {
    prod: {
      project_network: { network: { vcn: '10.0.64.0/21' } },
      projects: { proj1: {} },
      platforms: {                        // optional
        oke: {
          network: { vcn: '10.0.96.0/20' },
          extension: {
            type: 'oke_simple',
            params: {
              kubernetes_version: 'v1.35.2',
              services_cidr: '...',
              api_endpoint_allowed_cidrs: ['...'],
              cni_type: 'overlay',             // optional; omit for native, or set overlay for Flannel-compatible networking
            },
          },
        },
      },
    },
  },
}
```

Config normalization (`config.libsonnet`) treats `region` and `region_short_name` as a pair: either provide both or omit both. When both are omitted (or both are explicitly `null`), they default to `eu-frankfurt-1` and `fra`. `realm` defaults to `oc1` (including when explicitly set to `null`) and must be one of the realms in `constants.libsonnet`. `cis_level` defaults to `2` and must be `1` or `2`; config mode emits only the selected CIS security and observability files file. `stack_scope` defaults to `complete` and accepts `complete` or `regional`; it declares resource ownership in the source config. `security_targets` is optional and accepts environment names defined in the config. Omitted, null, and empty values select no environments. Hub and extension subnet defaults use `auto_subnets()`. For project-network shared subnets, omission auto-generates `web`, `app`, `db`, and `infra`; an explicit empty map emits none; a non-empty map is authoritative.

Plain platforms still require `platform.network`. Extension-backed platforms follow the registered extension's `metadata.network_mode`: `required` means `platform.network` must exist, `forbidden` means it must be omitted, and `optional` means the same extension can emit network when `platform.network` exists or non-network domains when it is absent.

When debugging how generated JSON is applied at deploy time, inspect the downstream deployer contract in `terraform-oci-modules-orchestrator` in addition to this repo. `gen/` defines what this repository emits; the orchestrator defines how those generated configs are consumed. For published OKE investigations, use the exact orchestrator tag referenced by the published OKE docs rather than `HEAD`.

## 4. Naming Convention

All resource names go through `naming.libsonnet`. It provides six functions:

| Function | Pattern | Example |
|---|---|---|
| `n.key(type, segments)` | `{TYPE}-{REGION}-LZ-{...}-KEY` | `VCN-FRA-LZ-HUB-KEY` |
| `n.key_global(type, segments)` | `{TYPE}-LZ-{...}-KEY` | `CMP-LZ-PROD-KEY` |
| `n.key_tenancy(type, segments)` | `{TYPE}-{...}-KEY` | `GRP-AUDITORS-ADMIN-KEY` |
| `n.display(type, segments)` | `{type}-{region}-lz-{...}` | `vcn-fra-lz-hub` |
| `n.display_global(type, segments)` | `{type}-lz-{...}` | `cmp-lz-prod` |
| `n.display_tenancy(type, segments)` | `{type}-{...}` | `grp-auditors-admin` |

DNS labels use `n.dns_label(parts)` (max 15 chars). Environment DNS short codes come from `topology.libsonnet`, not from `naming.libsonnet`.

Groups and policies follow a scope rule:

- Tenancy-scoped groups and policies that apply at tenancy scope and are not limited to Landing Zone compartments do not include `LZ`.
- Landing-zone-scoped groups and policies do include `LZ`.

Examples:

- tenancy-scoped: `GRP-AUDITORS-ADMIN-KEY`, `PCY-SECURITY-ADMIN-KEY`, `grp-auditors-admin`, `pcy-security-admin`
- landing-zone-scoped: `GRP-LZ-NETWORK-ADMIN-KEY`, `PCY-LZ-SECURITY-ADMIN-KEY`, `grp-lz-network-admin`, `pcy-lz-security-admin`

## 5. Hub Builder Pattern

Hub definitions own subnet defaults, option validation, DRG transit and spoke internet egress. The hub renderers use `hub/hub_network.libsonnet` to build their VCN, DRG and routing overlays. Each model selects the subnet access, firewall resources and route rules it needs. Integrated and hub-only publication select the same renderer with different VCN inputs.

Each hub builder in `hub/` is a function with this signature:

```
function(hub_ctx) -> {
  pre:                 object,      // base network composition fragment
  post:                object|null, // routing completion overlay (null if no firewall)
  spoke_route_tables:  [string],    // RT keys that need spoke CIDR routes via DRG
  post_route_tables:   [string],    // RT keys that need spoke CIDR routes via firewall target
  fw_nsg_key:          string|null, // NSG key for firewall ingress rules (null if no FW)
  spoke_ingress_nsg_keys: [string], // NSGs that receive generated ingress rules for every routed VCN
  lb_return_nsg_key:   string|null, // stateless LB NSG that receives generated backend return-flow rules
  has_spoke_natgw:     bool,        // whether spokes use local NAT gateways
  post_route_entity_id:   string,   // (if firewall) naming-derived NFW/NLB resource key
  post_route_entity_desc: string,   // human description of the routing target
}
```

- `hub_ctx.naming`: naming object from `naming(region_short_name)`
- `hub_ctx.hub_config`: `{ kind, network: { vcn, subnets } }`
- `hub_ctx.vcn_list`: `[{name, cidr}]` -- spoke/platform VCN CIDRs for NFW policies
- `hub_ctx.create_l7_load_balancer` controls creation of the example L7 load balancer and defaults to true.
- `hub_ctx.lb_backends`: `{ backend1_ip, backend2_ip }` -- example LB backend IPs supplied by the orchestrator
- `hub_ctx.lb_env_name`: first ordered workload spoke name used for example LB naming

The network assembler (`builders/network.libsonnet`) uses the hub model selected in the render context, delegates spoke category rendering to `gen/builders/network_spokes.libsonnet`, and delegates DRG and hub overlays to `gen/builders/hub_integration.libsonnet`. The integration builder uses `spoke_ingress_nsg_keys` and `lb_return_nsg_key` to generate stateless forward and return rules from normalized routed-VCN entries; hub builders must not hardcode environment names or spoke CIDRs.

LB example backend term definitions:

- Ordered environment/spoke order: environments are ordered as `prod`, `preprod`, `staging`, `uat`, `dev`, `test`, then any remaining environment names in their existing config order.
- Workload spoke: an environment entry that has `project_network` and therefore produces a spoke VCN category.
- First ordered web spoke: the first workload spoke in that ordered list whose normalized shared-subnet map contains `web`, whether supplied explicitly or generated from an omitted map.

LB example backends are derived centrally from the first ordered web spoke's `project_network.network.subnets.web` CIDR (`.10` and `.20` host IPs). If no normalized workload spoke contains `web`, the example uses deliberately non-working `0.0.0.0` backend placeholders. This does not expose a workload, but the public listener and ingress NSG still exist and must be replaced or removed before production use. The generator never infers a backend subnet from another shared or dedicated subnet.

Hub D accepts optional `hub.floating_ip_targets: { trust: '...', untrust: '...' }` private-IP OCIDs or dependency references. Omit it for the initial network; supplying both targets enables inspection routes in the canonical network output. Its default HA subnet is `/28`, following the six `/24` subnets. The published `hub_d_fw` profile owns the non-deployable example placeholders; the generic builder does not create firewall compute, floating IPs, or HA IAM.

## 6. Extension Contract

Extensions live in `workload-extensions/` and are registered in `assemble.libsonnet`'s `extension_registry`. Each extension exports an explicit contract object:

```
{
  metadata(params):: {
    network_mode: 'required'|'forbidden'|'optional', // optional, defaults to required
    default_subnets,              // required when network is used
    subnet_order,                 // optional when network is used
  }
  render(params):: {
    network,            // required when network is used
    iam,                // optional standard contribution
    security_cis1,      // optional standard contribution
    security_cis2,      // optional standard contribution
    observability_cis1, // optional standard contribution
    observability_cis2, // optional standard contribution
    extra_key,          // optional generic extra output
  }
}

params.config_params  -- extension-specific parameters (e.g. kubernetes_version)
params.bastion        -- normalized top-level Bastion object, or null when disabled
params.network        -- { vcn: 'cidr', subnets: { name: cidr } }, or null when network is not used
params.naming         -- naming object
params.topology       -- shared scope semantics from `topology.libsonnet`
params.scope_config   -- scope-local context, such as projects in the same environment
params.routing        -- routing context for extension route rules:
                        -- { hub: object|null, peers: object }, or null when network is not used
```

Contract phases:
- `metadata(params)`: returns extension requirements. Extensions declare `network_mode`:
  - `required`: platform must include `network`; the resolver validates or auto-allocates extension subnets and requires a `network` contribution.
  - `forbidden`: platform must omit `network`; the extension contributes non-network domains only.
  - `optional`: platform may include or omit `network`; when included, the resolver validates or auto-allocates subnets and requires `network`; when omitted, the extension can still emit IAM, observability, or other non-network contributions.
- `render(params)`: returns contributions keyed by domain:
  - `network`: merged into `network_configuration_categories` for networked extensions
  - `iam`: merged into IAM output
  - `security_cis1`, `security_cis2`: merged into the corresponding CIS security file, which includes the prerequisites for extension resources
  - `observability_cis1`, `observability_cis2`: merged into observability outputs
  - Any other generic key (e.g. `oke`): collected into `result.extra`

Network contributions require a networked platform; aggregate network contributions require at least one networked instance. Extra outputs cannot use core pre-file names or `network_backends`.

Generic extension contracts must not change emitted artifact sets based on repo publication mode. If a published family needs additional projections, create a dedicated adapter next to the published entrypoints and keep profile-local configs free of publication flags.

Publication-only network reshaping for workload-extension adapters, such as OKE or Exa multi-stack artifacts, belongs in `gen/lib/publication_network.libsonnet`, not in generic platform rendering helpers. `gen/platforms.libsonnet` owns platform collection, `gen/lib/routed_vcns.libsonnet` owns VCN identity and route targets, and `gen/builders/workload_network.libsonnet` renders generic platform network categories.

Extension guides for networked extensions: any extension with `network_mode: required` or `network_mode: optional` must document the sizing inputs and CIDR-relevant ranges that customer guidance needs before customer guidance proposes concrete CIDRs. Keep those extension-specific placement, scale, and address-range questions in the extension's local `AGENTS.md`; root `AGENTS.md` owns the customer discovery ordering.

Current extension ownership:

- `gen/workload-extensions/oke/simple/oke_builder.libsonnet` owns the reusable OKE rendering logic.
- `gen/workload-extensions/oke/simple/oke_simple.libsonnet` is the active generic extension wrapper for config mode and integrated landing-zone assembly.
- `gen/workload-extensions/oke/simple/{single-stack,multi-stack}/output_builder.libsonnet` owns the profile-to-committed-JSON OKE output surfaces used by repo entrypoints.
- `gen/workload-extensions/ocvs/AGENTS.md` owns OCVS extension-specific contracts and validation boundaries.
- `gen/workload-extensions/ocvs/ocvs_builder.libsonnet` owns reusable OCVS rendering logic.
- `gen/workload-extensions/ocvs/ocvs.libsonnet` is the active generic extension wrapper for config mode and integrated landing-zone assembly.
- `gen/workload-extensions/ocvs/output_builder.libsonnet` owns the profile-to-committed-JSON OCVS output surfaces used by repo entrypoints.
- The local ExaDB-C@C guide owns extension-specific contracts, notification email semantics, publication layout, and tests.
- `gen/workload-extensions/exacs/AGENTS.md` owns ExaDB-D / ExaCS placement mapping, component inference, network rules, and discovery addenda.

## 7. How to Add a New Hub Type

1. Create `hub/hub_x.libsonnet` following the builder signature above.
2. Define the ordered subnet sizes, optional hub settings, DRG transit and spoke egress in `hub/definitions.libsonnet`.
3. Register the renderer in `hub/models.libsonnet`. Generic defaults use the registered hub kinds.
4. Add a local profile and entrypoints to each family that publishes the model.
5. Run `generate.sh` and compare the generated artifacts.

## 8. How to Add a New Extension

1. Create `workload-extensions/<name>/<name>.libsonnet` following the extension contract above.
2. Register in `assemble.libsonnet`'s `extension_registry`.
3. Set `metadata.network_mode` to `required`, `forbidden`, or `optional`. Define `metadata.default_subnets` for auto-subnet calculation when the extension can create a platform VCN.
4. Return `contributions` with the relevant domain keys.
5. Create entry-point `.jsonnet` files if needed for multi-stack mode.
6. Run `generate.sh` and diff output.

Keep `gen/defaults.libsonnet` limited to generic reusable hub defaults. If an extension needs published committed snapshots, keep those canonical published configs in local `profiles.libsonnet` files owned by the published family.

Keep extension-specific placement and parameter semantics in the extension's own local guide; for example, ExaDB-C@C lives under `gen/workload-extensions/exacc/` and ExaDB-D / ExaCS lives under `gen/workload-extensions/exacs/`.

## 9. Generation Modes

The core security outputs apply Recipe 01 to the landing-zone compartment and include Cloud Guard, scanning and CIS2 Vault resources. The Factory composes selected Recipe 02 environments through `gen/addons/oci-security-zones/combined.libsonnet` in a separate file.

**Default mode** (`bash gen/generate.sh`):
Walks the published `.jsonnet` entry points under `gen/`, evaluates each one, and writes formatted JSON to the corresponding repository path. Each entry point uses its local profile to select a domain from `landing_zone.libsonnet`, a scoped file from `landing_zone_multi.jsonnet`, or an output from a family-specific builder.

**Config mode** (`bash gen/generate.sh --config my_config.libsonnet [output_dir]`):
Evaluates `landing_zone_multi.jsonnet` with a user-supplied config file. Produces `network.json` and the selected CIS security and observability files file. Complete scope also emits `iam.json` and `governance.json`. `cis_level` defaults to `2`, so omitted `cis_level` emits `security_cis2.json` and `observability_cis2.json`; `cis_level: 1` emits the corresponding CIS1 files instead. A complete config with selected environment zones also emits one `security_zones_environment_cis1.json` or `security_zones_environment_cis2.json` for the add-on stack. Regional outputs omit the add-on. Hub C may also emit `network_backends.json`, and extensions may emit additional extra-derived outputs in either scope.

Regional DR uses ordinary config mode twice. The complete home source defines the X-RPC acceptor and `dr_region` for the DR Object Storage key-use grant. The regional DR source defines the requester and uses `stack_scope: 'regional'`. Generate each source independently into a different output directory and deploy it with a separate stack or state. Regional scope supports platforms and registered extensions and retains their extra outputs and regional security contributions. The CIS2 security file creates DR-local Vaults and keys; Vault grant blocks are removed because their downstream module creates home-region IAM policies. The complete home stack owns all matching compartment, governance, and extension IAM prerequisites. IAM, governance, Cloud Guard, Security Zones, home-region events, and cross-tenancy RPCs remain excluded from regional output.

The base observability builder composes regional alarms, topics, events and audit resources before assembly merges extension contributions. The corresponding resource modules live in `builders/observability/`. Both the base builder and the ExaCS multi-stack publisher supply their logging scopes to `flow_logs.libsonnet`. After contributions merge, `lib/explicit_flow_logs.libsonnet` resolves the declarations against each stack's final network. `stack_outputs.libsonnet`, called by `landing_zone_multi.jsonnet`, owns scope-aware file selection and removes home-owned security fields after extension security contributions merge.

For customer-use artifact placement and deployment defaults, follow root `AGENTS.md`. This generator guide defines emitted files and generator behavior only.

Config mode validates required fields during normalization. `config.environments` is optional and defaults to an empty object for a shared-services and hub-only Landing Zone. When provided, it must be an object.

`config.bastion` is an optional top-level object; omitted or null disables it. Enabled configurations require `client_cidr_block_allow_list` with 1 to 20 canonical IPv4 CIDRs and no `/0`. `max_session_ttl_in_seconds` defaults to 3600 and must be an integer from 1800 to 10800 inclusive. Existing security outputs own the persistent hub Bastion; operator sessions are not generated. Existing administrator groups receive conditional shared-security session access, with no new group or role registry. Regional scope relies on complete Home IAM. Extension render params carry normalized `params.bastion`; standalone wrappers default it to null so standalone use does not enable Bastion. See the [public configuration contract](../addons/oci-lz-blueprint-factory/blueprint-factory-configuration-reference.md#10-bastion).

## 10. Network Artifacts And Internal Composition

- **Final network artifact** (`network` -> `network.json`): canonical deployable network configuration for every hub. Managed NFW/NLB route targets use naming-derived resource keys.
- **Internal composition**: OKE, OCVS, and networked ExaCS extensions contribute resources through `contributions.network`. These contributions and hub `pre`/`post` fragments are merged into final `network`.
- **Security and observability**: config mode emits one file for each. The observability file uses explicit `service_logs` targeting declared VCN and subnet keys.
- **Published ExaCS multi-stack exception**: its publication adapter still emits separate spoke-network pre/final files because the extension stack creates the VCN and the base stack creates its DRG attachment. See the [ExaCS multi-stack guide](../workload-extensions/exacs/multi-stack/readme.md).

## 11. Platform Topology Rules

Hybrid connectivity is a top-level add-on. Its contract lives in `gen/addons/oci-hybrid-connectivity/AGENTS.md`. The composition combines its route entries/overlays with RPC before hub, spoke and platform integration. The generator assigns the ingress table with `drg_route_table_id` on each VPN tunnel and provisioned private FastConnect circuit. Inline values pass through to network outputs and must stay out of logs.

- `topology.libsonnet` is the single source of truth for environment labels, DNS short codes, platform placement, and security-target eligibility.
- `topology.libsonnet` owns both raw environment metadata and semantic ordering helpers such as preferred environment precedence.
- `landing_zone.libsonnet` and builder modules may consume topology ordering helpers, but they must not define their own `preferred_env_names` list.
- Environment platform compartments live under `CMP-LZ-<ENV>-PLATFORM-KEY`, but their child keys omit the redundant parent segment: `CMP-LZ-<ENV>-<NAME>-KEY`.
- Shared platform compartments live under `CMP-LZ-PLATFORM-KEY`, but their child keys omit the redundant parent segment: `CMP-LZ-SHARED-<NAME>-KEY`.
- Shared platform OCI compartment names include the shared scope without repeating the parent platform segment. Example: a shared ExaCS platform uses `cmp-lz-shared-exacs` and `cmp-landingzone:cmp-lz-platform:cmp-lz-shared-exacs`. Individual workload extensions may reject shared placement; `oke_simple` is environment-only.
- Platform identity/resources use platform compartments, while platform network categories use the scope's network compartment references.
- Project-dedicated subnets are allocation constructs only. They remain in the environment network compartment, and the generator does not add subnet-specific IAM conditions.
- Integrated IAM owns platform child compartments for Blueprint Factory outputs.
- Standalone multi-stack OKE may overlay the same platform child compartment only to stay self-contained.
- Extensions receive scope semantics via `params.topology`; naming remains formatting-only.
- Security-target selection uses the configured environment names. Complete config mode renders selected environments in the Security Zones add-on using the same stable compartment keys as the base output.

## 12. Code Style Rules

- **Object merging**: Always use `+` operator. Never use `A { key: val }` -- write `A + { key: val }`.
- **Optional parameters**: Use `null` as default, not empty array/object. Test with `!= null`.
- **Named parameters**: Always use named parameters when calling functions with optional args.
- **Comments**: Use `//` style. Include function signature and parameter docs in header comment.
