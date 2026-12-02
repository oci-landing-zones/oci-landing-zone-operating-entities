# Landing Zone Config Schema And Behavior

## Source Of Truth

- `gen/config.libsonnet` validates the required config shape and normalizes omitted values.
- `gen/landing_zone.libsonnet` turns normalized config into hub, spoke, platform, IAM, governance, security, observability, and extension outputs.
- `gen/landing_zone_multi.jsonnet` decides which output files appear in Blueprint Factory config mode.
- `gen/AGENTS.md` explains the intended architecture, naming conventions, and publication guardrails.

## Minimal Config Shape

```jsonnet
{
  hub: {
    kind: 'hub_e',
    network: { vcn: '10.0.0.0/21' },
  },
  environments: {
    prod: {
      project_network: {
        network: { vcn: '10.0.64.0/21' },
      },
      projects: { proj1: {} },
    },
  },
}
```

Required by `gen/config.libsonnet`:

- `config.hub.kind`
- `config.hub.network.vcn`

Optional but important:

- `environments` defaults to `{}`. A hub-only design or a hub with shared platforms can omit it.
- `stack_scope`, defaulting to `complete`; supported values are `complete` and `regional`
- `identity_domains.common.display_name` defaults to `id_lz_common`. Use 1–100 ASCII letters, digits, hyphens, periods or underscores. Home creates this domain with the stable key `COMMON-DOMAIN`. Reuse its name in dependent workload and regional configurations. When changing a deployed name, review external policy references and OKE/OCVS group membership and ownership as described in the [Factory reference](../../../../addons/oci-lz-blueprint-factory/blueprint-factory-configuration-reference.md).
- `dr_region`, optional and distinct from `region`; adds the selected DR Object Storage principal to complete home IAM
- `region`, defaulting to `eu-frankfurt-1`
- `region_short_name`, defaulting to `fra`
- `realm`, defaulting to `oc1` (including when explicitly `null`); supported values are `oc1` and `oc19`
- `cis_level`, defaulting to `2`; Blueprint Factory config mode emits only the selected CIS level's security and observability files
- `hub.network.subnets`
- `environments.<env>.project_network`
- `environments.<env>.projects`
- `shared_platforms`
- `environments.<env>.platforms`

## Normalization Rules

`gen/config.libsonnet` applies these defaults and assertions:

- `hub.kind` must be one of `hub_a`, `hub_b`, `hub_c`, `hub_e`
- `region` and `region_short_name` must be provided together or omitted together
- `realm` must be one of the realms defined in `gen/constants.libsonnet`
- `cis_level` must be `1` or `2`; strings `'1'` and `'2'` are also normalized
- `stack_scope` must be `complete` or `regional`; each independently generated config declares its own ownership
- If `hub.network.subnets` is omitted, hub subnets are auto-generated from the hub VCN using the canonical order for that hub kind
- An explicit `hub.network.subnets` map may omit `mgmt`, `mon` and `dns` independently. All four hubs require `lb` and each firewall hub also requires its firewall subnets. OCI Bastion requires `mgmt`.
- If `project_network.network.subnets` is omitted, shared subnets auto-generate as `web`, `app`, `db`, and `infra`
- If `project_network.network.subnets` is `{}`, the project VCN has no shared subnets
- A non-empty shared-subnet map is exact: every supplied named CIDR is emitted and no `web`, `app`, `db`, or `infra` subnet is added implicitly
- `project_network.subnet_routing` defaults to `vcn`; `hub` is supported for firewalled Hub A, Hub B, and Hub C, while Hub E is rejected
- `projects.<project>.subnets` requires `project_network` and must contain at least one named CIDR
- Shared and dedicated subnet CIDRs must be canonical, contained by the project VCN, and mutually non-overlapping
- If a platform omits `network.subnets` and has an `extension`, subnet generation is delegated to that extension
- If a platform omits `network.subnets` and has no `extension`, normalization fails

## Spokes, Platforms, And Shared Platforms

- An environment becomes a spoke only when it defines `project_network`
- `environments.<env>.platforms` creates environment-scoped platform VCNs and IAM hierarchy
- `shared_platforms` creates shared platform VCNs and shared platform compartments
- Platform scope semantics, display labels, DNS short codes, and security-target eligibility come from `gen/topology.libsonnet`

Current topology behavior worth remembering:

- Preferred environment ordering is `prod`, `preprod`, `staging`, `uat`, `dev`, `test`, then any remaining names
- Sample load balancer backends are derived from the first ordered workload spoke whose normalized shared-subnet map contains `web` (including the omitted-map defaults); otherwise the public hub LB example uses non-working `0.0.0.0` backends. No workload is exposed by those placeholders, but the public listener and ingress NSG still require review before production use.
- `security_targets` selects which defined environments receive a separate Recipe 02 add-on configuration. Omit it or use `null` or `[]` to skip environment zones.
- `enable_landing_zone_security_zone`, `enable_cloud_guard` and `enable_vulnerability_scanning` default to `true`. Disable the first to omit Recipe 01 independently of environment zones. Disable the second when Cloud Guard is already managed externally. The third controls regional host scanning.

## Observability Notifications

Set `notification_emails.default` to a non-empty array of confirmed recipient addresses for the One-OE topics. A topic-specific array replaces the shared list for that topic. Complete scope uses `cloudguard`, `iam`, `network` and `security`. Disabling Factory-managed Cloud Guard also removes its topic and event rule. Regional DR uses `network` and `security`. The Network topic includes ExaCS network events and alarms when that workload is present.

A topic with neither an override nor a shared list retains the published example subscriber. Collect the customer's recipients before deployment. Budget alerts use the recipient settings under `cost_governance`, and workload-specific Exadata subscriptions use their extension parameters.

## Project Networks And Dedicated Subnets

`project_network` creates one environment project VCN. Shared subnets are
controlled under `project_network.network.subnets`: omission generates the four
defaults, `{}` means none, and a non-empty map is exact. A project may
additionally define dedicated subnets under
`projects.<project>.subnets`:

```jsonnet
prod: {
  project_network: {
    subnet_routing: 'vcn',
    network: {
      vcn: '10.0.64.0/21',
      subnets: { frontend: '10.0.64.0/24' },
    },
  },
  projects: {
    api: { subnets: { jobs: '10.0.68.0/26' } },
    data: {},
  },
}
```

- All shared and dedicated subnets stay in the environment `NETWORK` compartment.
- Shared subnets are the recommended design default because multiple projects can use the allocated ranges efficiently. Dedicated subnet ranges provide separate project CIDR allocation and lifecycle management, but can leave significant unused address capacity.
- Subnet access is governed at the environment `NETWORK` compartment. The factory does not generate per-subnet IAM conditions, so dedicated allocation is not an IAM boundary.
- `subnet_routing: 'vcn'` keeps OCI local routing. `hub` sends traffic between
  different subnets through the Hub A/B/C firewall path. Same-subnet traffic is
  always direct. Hub C follows its normal staged deployment and requires real
  firewall backend targets in place of generated placeholders. Hub E has no
  firewall and is blocked.

## Extension Contract

Extensions are registered in `gen/landing_zone.libsonnet` under `extension_registry`.

Current registered types:

- `oke_simple`
- `exacc`
- `exacs`
- `ocvs`

An extension-backed platform config looks like this:

```jsonnet
{
  network: { vcn: '10.0.80.0/21' },
  extension: {
    type: 'oke_simple',
    params: {
      kubernetes_version: 'v1.35.2',
      services_cidr: '10.96.0.0/16',
      api_endpoint_allowed_cidrs: ['10.0.1.0/24'],
    },
  },
}
```

`gen/workload-extensions/oke/simple/oke_simple.libsonnet` enforces:

- `config_params.kubernetes_version`
- `config_params.services_cidr`
- `config_params.api_endpoint_allowed_cidrs`
- `config_params.pods_cidr` only as an optional passthrough when you explicitly want to set it

For the current native OKE contract, pod IPs come from the generated or explicit pod subnet inside the OKE VCN. `services_cidr` remains the explicit Kubernetes-internal service range, and `pods_cidr` is not required for the standard native path even though the downstream `cis-oke` module can still accept it if you deliberately pass it through. In the emitted cluster payload, those values belong under `options.kubernetes_network_config`.
It also contributes default platform subnets when the platform omits explicit `network.subnets`.

`gen/workload-extensions/exacs/exacs_builder.libsonnet` enforces ExaCS placement semantics:

- Database placement means AVMC/VMC placement and requires `platform.network`; the extension auto-generates `db` and `backup` subnets when explicit subnets are omitted
- Infrastructure-only placement is inferred when an ExaCS platform has no `network`
- `project_db_compartments` is only for Autonomous Database Dedicated project tiers; `project_network` is only needed when that environment also needs project network resources
- Shared infrastructure plus shared AVMC/VMC uses `shared_platforms.exacs` with `network`
- Shared infrastructure plus environment AVMC/VMC uses `shared_platforms.exacs` without `network` and networked `environments.<env>.platforms.exacs`
- Dedicated infrastructure plus dedicated AVMC/VMC uses only networked `environments.<env>.platforms.exacs`

## Remote Peering Connections

RPC is a top-level network integration rather than an environment extension:

```jsonnet
{
  remote_peering_connections: {
    region_b: {
      remote_cidrs: ['10.1.0.0/21', '10.1.64.0/21'],
      peer_id: 'ocid1.remotepeeringconnection.oc1.eu-amsterdam-1.example',
      peer_region_name: 'eu-amsterdam-1',
    },
  },
}
```

- `remote_cidrs` is required and must not overlap local hub, environment, or platform VCNs.
- Omit `peer_id` for the acceptor. Set it to the acceptor RPC OCID or dependency key for the requestor.
- Omit both `peer_tenancy_ocid` and `requestor_group_ocid` for same-tenancy peering.
- For a cross-tenancy acceptor, set `peer_tenancy_ocid` to the requestor tenancy and `requestor_group_ocid` to the foreign requestor group; omit `peer_id`.
- For a cross-tenancy requestor, set `peer_tenancy_ocid` to the acceptor tenancy and set `peer_id`; omit `requestor_group_ocid` because requester IAM references the local identity-domain group by name.
- The map may contain multiple named connections. For an N-tenancy design, create one source config per Landing Zone and one entry for every RPC edge attached to that Landing Zone.
- Environment names and platform counts are dynamic. RPC routing consumes all network-producing local environments and platforms, including OKE VCNs.
- Blueprint Factory emits the normal complete One-OE output set. The add-on publication adapter retains compact RPC-only network and IAM projections for verification and also publishes the complete current One-OE governance, IAM, and network surfaces used by the runtime reference templates. X-RPC itself adds no governance resources.

See `gen/addons/oci-x-rpc/AGENTS.md` for role mapping, routing behavior, and deployment sequencing.

## Output Model

`gen/landing_zone_multi.jsonnet` always emits `network.json`. Complete scope also emits `iam.json` and `governance.json`. Regional scope supports platforms and registered extensions while relying on the complete home stack for matching compartments, governance, and IAM. Regional CIS2 security files create DR-local Vaults and keys and omit grant blocks that would create IAM policies. Cloud Guard, Security Zones, and home-region events remain home-owned.

The selected `cis_level` determines the security and observability files. Omitted `cis_level` defaults to level 2:

- `cis_level: 1`
  - `security_cis1.json`
  - `observability_cis1.json`
- `cis_level: 2` or omitted
  - `security_cis2.json`
  - `observability_cis2.json`

Conditional outputs:

- `security_zones_environment_cis1.json` or `security_zones_environment_cis2.json` for complete scope with selected environment zones. Deploy it separately with the base stack's compartment outputs.
- `network_backends.json` only when backends are present in the orchestrated result
- `<extra>.json` for each extension contribution returned in `result.extra`

## Operational Checklist

1. Start from the smallest valid config.
2. Add one environment or platform at a time.
3. Run `bash gen/generate.sh --config <config_file> [output_dir]`.
4. Validate `network.json` as the canonical network artifact.
5. When changing schema or extension assumptions, update tests or regression fixtures that cover Blueprint Factory config mode.
