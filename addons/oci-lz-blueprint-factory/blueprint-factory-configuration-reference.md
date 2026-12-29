# Blueprint Factory Configuration Reference

This reference describes the configuration accepted by the OCI LZ Blueprint Factory. It is the source of truth for a generated Landing Zone file set.

The Blueprint Factory accepts JSON and Jsonnet input. Jsonnet is available for advanced reuse and composition; it does not change the supported Blueprint Factory configuration elements.

## Table of Contents

[1. Region, Stack Scope, and Security Settings](#1-region-stack-scope-and-security-settings)<br>
[2. Hub](#2-hub)<br>
[3. Environments](#3-environments)<br>
[4. Project Network](#4-project-network)<br>
[5. Projects](#5-projects)<br>
[6. Environment Platforms](#6-environment-platforms)<br>
[7. Shared Platforms](#7-shared-platforms)<br>
[8. Workload Extensions](#8-workload-extensions)<br>
[9. VPN and FastConnect](#9-vpn-and-fastconnect)<br>
[10. Bastion](#10-bastion)<br>

## Blueprint Factory Hierarchy

Projects and environment platforms are nested inside an environment. Hub, Bastion, and additional add-ons are sibling top-level Blueprint Factory configuration elements; they are not nested inside an `addons` object.

```text
Blueprint Factory configuration
├── Region, stack scope, and security settings
├── Hub
│   └── Network
├── Bastion
├── <additional add-on>
├── Environments
│   └── <environment>
│       ├── Project network
│       │   └── Shared subnets
│       ├── Projects
│       │   └── <project>
│       │       └── Dedicated subnets
│       └── Platforms
│           └── <platform>
│               ├── Network
│               └── Workload extension
└── Shared platforms
    └── <platform>
        ├── Network
        └── Workload extension
```

The corresponding configuration nesting is:

```jsonnet
{
  region: '<oci-region>',
  region_short_name: '<region-short-name>',
  realm: 'oc1',
  cis_level: 2,
  stack_scope: 'complete',

  hub: {
    kind: '<hub-kind>',
    network: {
      vcn: '<hub-vcn-cidr>',
    },
  },

  bastion: {
    client_cidr_block_allow_list: ['<approved-public-client-cidr>'],
    max_session_ttl_in_seconds: 3600,
  },

  environments: {
    '<environment>': {
      project_network: {
        network: {
          vcn: '<spoke-vcn-cidr>',
        },
      },

      projects: {
        '<project>': {},
      },

      platforms: {
        '<platform>': {
          network: {
            vcn: '<platform-vcn-cidr>',
          },
          extension: {
            type: '<registered-extension-type>',
            params: {},
          },
        },
      },
    },
  },

  shared_platforms: {
    '<platform>': {
      network: {
        vcn: '<shared-platform-vcn-cidr>',
      },
      extension: {
        type: '<registered-extension-type>',
        params: {},
      },
    },
  },
}
```

This is a nesting template, not a single deployable configuration. Omit optional blocks that do not apply, and follow the selected workload extension's network requirement.

Every Blueprint Factory configuration needs a hub. The `environments` object is optional and defaults to empty for a shared-services and hub-only Landing Zone. Region metadata is optional as a pair; if omitted, the factory defaults it to `eu-frankfurt-1` and `fra`. `stack_scope` defaults to `complete`; set it to `regional` only when the source config intentionally owns regional resources without the home-owned IAM and governance domains.

```jsonnet
{
  hub: {
    kind: 'hub_e',
    network: {
      vcn: '10.0.0.0/21',
    },
  },
  environments: {
    dev: {},
  },
}
```

This small shape creates the shared landing-zone domains plus the `dev` environment compartments. For a hub-only Landing Zone without environment compartments or spoke networks, omit `environments` as shown in the [no-environments example](./examples/00-no-environments.json). An explicit `environments: {}` has the same result. Add a project network only when an environment needs a spoke VCN, and add projects only when the target design needs project compartments.

## 1. Region, Stack Scope, and Security Settings

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `region` | string | No* | `eu-frankfurt-1` | OCI region used by generated configuration. |
| `region_short_name` | string | No* | `fra` | Short region label used by resource naming. |
| `dr_region` | string | No | Omitted | DR region whose Object Storage service must be authorized by complete home IAM. Must differ from `region`. |
| `realm` | string | No | `oc1` | OCI realm. Supported values are `oc1` and `oc19`. |
| `cis_level` | number or string | No | `2` | CIS level to emit: `1` or `2`. |
| `stack_scope` | `complete` or `regional` | No | `complete` | Declares which resource domains this source config owns. |
| `security_targets` | array of strings | No | Empty | Environment names selected for the separate Recipe 02 Security Zones add-on. |
| `cost_governance` | object | No | Omitted | Configures cost-tag definitions, Tag Defaults, budgets and resource labels. |
| `identity_domains.common.display_name` | string | No | `id_lz_common` | Display name of the managed common identity domain used in generated group and policy references. |
| `notification_emails` | object of email arrays | No | Published example address | One-OE Cloud Guard, IAM, Network, and Security topic recipients. |

*`region` and `region_short_name` must be supplied together or omitted together. Explicit `null` values are treated as omitted.

The complete stack applies Security Zone Recipe 01 to `cmp-landingzone`. To add stricter Recipe 02 zones, set `security_targets` to an array of names defined under `environments`, such as `['prod']`. An omitted, `null`, or empty selection keeps the Recipe 01 baseline. A non-empty selection emits one combined `security_zones_environment_cis1.json` or `security_zones_environment_cis2.json` file for a separate stack.

Deploy the environment zones after the complete stack. Give the add-on stack the complete stack's `compartments_output.json` dependency so that it can resolve the recipe and target compartment keys. Confirm Cloud Guard is enabled before deploying the add-on. Review existing zone ownership and protection before updating older stacks that contain nested zones. See the [Security Zones add-on deployment and upgrade guidance](../oci-security-zones/README.md#3-prerequisites).

`stack_scope: 'regional'` emits regional network, security, observability, and workload-extension files, including CIS2 Vaults and keys. Shared IAM, governance, and environment Security Zone selection belong to the complete configuration. See the [One-OE DR guide](../oci-lz-dr/one-oe/README.md) for deployment requirements.

To name the common domain, set `identity_domains: { common: { display_name: 'workforce' } }`. The name accepts 1–100 ASCII letters, digits, hyphens, periods or underscores. The Factory keeps the resource key `COMMON-DOMAIN` when you change the display name. Use the same name for dependent workload and regional configurations. Policies managed outside the Factory that refer to the old name need to be updated separately. When you choose a custom display name, the Factory creates the OKE administrator and RBAC groups and OCVS administrator groups in the common domain. The corresponding classic IAM groups have separate memberships. For an existing stack, review group memberships and state before applying. Import any matching common-domain groups that already exist outside the stack. Returning to `id_lz_common` can remove the managed workload groups from the common domain.

`notification_emails` accepts `default`, `cloudguard`, `iam`, `network`, and `security`. Each supplied value is a non-empty array of email addresses. A topic-specific list replaces `default` for that topic. If neither is supplied, that topic retains the published `email.address@example.com` example subscriber. The `network` topic also receives network events and alarms in ExaCS designs; ExaDB-C@C does not create a network topic.

```jsonnet
notification_emails: {
  default: ['ops@example.com'],
  network: ['network-ops@example.com'],
},
```

### Cost tags and budgets

Add `cost_governance` to a complete One-OE configuration to generate the six cost-tag definitions and their compartment Tag Defaults. List the monthly budgets you want in `cost_governance.budgets`. Omitting `cost_governance` preserves the existing role-tag configuration. The published One-OE blueprint sets `tags_enabled: true` and selects only the compartment budget (`BUDGET-LANDINGZONE-KEY`).

```jsonnet
cost_governance: {
  tags_enabled: true,
  default_owner_email: 'owner@example.com',
  cost_center_assignments: { CC12345: {} },
  cost_center_business_units: { CC12345: 'IT' },
  default_budget_recipent_emails: ['finops@example.com', 'cloud-ops@example.com'],
  budgets: {
    'BUDGET-LANDINGZONE-KEY': {
      amount: 12000,
      threshold_value: 90,
    },
  },
},
```

| Setting | Behavior |
|---|---|
| `tags_enabled` | Defaults to `true` when `cost_governance` is supplied. Generates the cost-tag namespace, Tag Defaults and any selected tag budgets, and applies cost tags to supported resources. All six Tag Defaults require callers to supply a value when creating taggable resources in scope. Set to `false` for compartment budgets only. IAM role tags continue to control access. |
| `default_owner_email`, `cost_center_assignments`, `cost_center_business_units` | Supply the default owner email, a rule per cost center and the business unit for each center. A rule can restrict `platform`, `environment` and `project` to arrays of names. An empty rule matches all scopes. Each resource may match at most one center. |
| `tag_value_lists` | Maps a tag name such as `tag-lz-business-unit` to its allowed values. The generator includes values needed for defaults and active budget targets. |
| `budgets` | Select preset budgets by key or define new ones. Each entry can set `name`, `amount`, `threshold_value`, `recipients` and `tag`. An omitted or empty map generates no budgets. |
| `default_budget_recipent_emails` | A non-empty array with one email address per entry. Budgets use these addresses unless the budget sets `recipients`. If both settings are omitted, the generated alert uses `email.address@example.com`. |

Use the same tag settings in the regional source to label DR resources. The complete stack owns the namespace, Tag Defaults and budgets. The [One-OE cost governance guide](../../blueprints/one-oe/runtime/one-stack/cost-governance.md) describes the monthly budget included in the published blueprint.

#### Define a budget for a tag value

A tag budget tracks actual spend across the tenancy for resources carrying one defined tag key and value. For example, separate budgets can track `tag-lz-environment=prod` and `tag-lz-environment=shared`. A resource with both an environment tag and a cost-center tag can contribute to budgets for both. Creating a budget does not assign its tag to resources.

1. Choose the value as it appears on the resources you want to track. In the budget's `tag` object, set `name` to one of `tag-lz-cost-center`, `tag-lz-business-unit`, `tag-lz-owner`, `tag-lz-platform`, `tag-lz-environment` or `tag-lz-project`. Set `value` to a single string. Factory supplies the `tagns-lz-cost-governance` namespace.
2. Select a preset key, such as `BUDGET-ENV-PROD-KEY`, under `cost_governance.budgets`. Use `{}` to accept all preset values or supply the fields you want to override. Omitting `tag` keeps the preset target. Providing `tag` changes it to that tag value. For a custom budget, use a `BUDGET-CUSTOM-<ID>-KEY` key and supply `name` and `amount`. A custom entry without `tag` targets the landing-zone compartment and its descendants. Factory allows one active budget per target. To remove a budget or use a different key for the same target, omit the original key from the map.
3. Set `amount` to a positive whole number in the tenancy's rate-card currency. The budget resets on the first of each month. The alert defaults to 80% of actual spending. Set `default_budget_recipent_emails` once for the teams that handle most alerts. A budget can set its own percentage with `threshold_value` and replace the default recipients with a comma-separated string in `recipients`.

#### Allocate costs across shared services and production projects

This example extends the [production and preproduction blueprint](examples/02-prod-preprod-projects.json). The infrastructure team pays for production networking and security across all projects. The analytics team pays for IAM resources belonging to its production `data` project. Shared resources such as the hub VCN have a separate cost center.

```jsonnet
cost_governance: {
  tags_enabled: true,
  default_owner_email: 'cloud-ops@example.com',
  cost_center_assignments: {
    CC12345: { platform: ['network', 'security'], environment: ['prod'], project: null },
    CC_DATA: { platform: ['iam'], environment: ['prod'], project: ['data'] },
    CC_SHARED: { environment: ['shared'] },
  },
  cost_center_business_units: { CC12345: 'IT', CC_DATA: 'Analytics', CC_SHARED: 'IT' },
  budgets: {
    'BUDGET-COST-CENTER-CC12345-KEY': {
      amount: 12000,
      threshold_value: 90,
      recipients: 'infrastructure@example.com',
    },
    'BUDGET-CUSTOM-DATA-KEY': {
      name: 'budget-analytics-iam',
      amount: 2000,
      tag: { name: 'tag-lz-cost-center', value: 'CC_DATA' },
      threshold_value: 75,
      recipients: 'analytics@example.com',
    },
  },
},
```

| Generated resource | Cost center | Business unit |
|---|---|---|
| Production project network's DRG attachment | `CC12345` | `IT` |
| Production `data` project administrators group | `CC_DATA` | `Analytics` |
| Shared hub VCN | `CC_SHARED` | `IT` |
| Preproduction project network's DRG attachment | `tobedefined` | `tobedefined` |

A resource must match every dimension in a rule. Within a dimension, any listed value matches. For `CC12345`, `project: null` allows every project. Omitting a dimension or supplying `[]` has the same effect. The preproduction attachment matches none of the three rules, so its cost center and business unit keep their defaults. Adding an empty catch-all rule would cause overlapping matches and generation would fail.

The `CC12345` preset budget alerts the infrastructure team at 90% of 12,000 in monthly actual spend. The custom `CC_DATA` budget alerts analytics at 75% of 2,000. These are the two budgets generated, and each targets the corresponding cost-center tag value.

## 2. Hub

The hub is the landing zone's central network. Its `kind` selects the supported routing and firewall pattern.

| Hub kind | Description | Required subnet keys when explicitly supplied |
|---|---|---|
| `hub_a` | Dual-firewall hub. | `fw-dmz`, `lb`, `fw-int`, `mgmt`, `mon`, `dns` |
| `hub_b` | Single OCI Network Firewall hub. | `lb`, `fw`, `mgmt`, `mon`, `dns` |
| `hub_c` | Third-party firewall hub. | `untrust`, `trust`, `lb`, `mgmt`, `mon`, `dns` |
| `hub_d` | Active/Passive third-party firewall hub with floating private-IP route targets. | `untrust`, `trust`, `lb`, `mgmt`, `mon`, `dns`, `ha` |
| `hub_e` | No-firewall, DRG-based hub. | `lb`, `mgmt`, `mon`, `dns` |

```jsonnet
hub: {
  kind: 'hub_b',
  network: {
    vcn: '10.0.0.0/21',
    // Omit subnets to let the factory allocate the canonical set.
  },
},
```

`network.vcn` is always required and must be a valid CIDR. When `hub.network.subnets` is omitted, the factory allocates the canonical `/24` subnet layout, except for Hub D’s `/28` HA subnet. If it is supplied, it must contain the complete key set for the selected hub, use valid non-overlapping CIDRs, and remain inside the hub VCN.

Hub D allocates six `/24` subnets and a dedicated `/28` HA subnet by default. Omit `hub.floating_ip_targets` for the initial network. To enable inspection routes, provide both `trust` and `untrust` as non-empty private-IP OCIDs or dependency references in `hub.floating_ip_targets`. This option is supported only with Hub D. Deploy and configure the firewall pair and HA IAM separately; test failover and replace the network input in the existing stack.

## 3. Environments

`environments` is optional. When present, environment names are object keys and each environment can contain projects, a project network, and platforms. Omitting the field or using an empty object emits no environment-scoped compartments, policies, networks, security-zone targets, or observability resources.

```jsonnet
environments: {
  preprod: {},
  prod: {},
},
```

## 4. Project Network

Use `project_network` when an environment needs a spoke VCN. Its network may contain subnets shared by all projects as well as subnets allocated separately to individual projects.

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `project_network.network` | object | Yes | — | Project VCN configuration. |
| `project_network.network.vcn` | CIDR string | Yes | — | CIDR of the environment project VCN. |
| `project_network.network.subnets` | object | No | Standard shared set | Exact map of shared subnet names to CIDRs. Omit it for `web`, `app`, `db`, and `infra`; use `{}` for no shared subnets. |
| `project_network.subnet_routing` | `vcn` or `hub` | No | `vcn` | Routing between subnets in the project VCN. |

```jsonnet
environments: {
  prod: {
    project_network: {
      network: {
        vcn: '10.0.64.0/21',
      },
    },
  },
},
```

A non-empty shared-subnet map is authoritative: the factory emits exactly those entries and does not add standard subnets around them. Every subnet CIDR must be canonical, contained by the project VCN, and non-overlapping.

`subnet_routing: 'vcn'` retains OCI local routing. `hub` routes traffic between different subnets through the generated firewall path and is supported with Hub A, Hub B, Hub C, and Hub D. Hub E rejects `hub` because it has no firewall. Hub C requires real firewall targets in place of the generated non-working backend placeholders. NLB backends support VM primary and qualified secondary-interface keys in NLB backend `target_id`; see the [Hub C backend contract](/addons/oci-hub-models/hub_c/readme.md#backend-targets).

## 5. Projects

Use `projects` to create project scopes in an environment. The project name is the object key. A project can optionally request one or more separately allocated subnets inside its environment's `project_network` VCN.

```jsonnet
environments: {
  prod: {
    project_network: {
      network: {
        vcn: '10.0.64.0/21',
        subnets: {
          frontend: '10.0.64.0/24',
        },
      },
    },
    projects: {
      api: {
        subnets: {
          jobs: '10.0.68.0/26',
        },
      },
      data: {},
    },
  },
},
```

`projects.<project>.subnets` must be a non-empty map and requires `project_network`. Project-dedicated subnet CIDRs follow the same canonical, containment, and non-overlap rules as shared subnets.

## 6. Environment Platforms

Use `platforms` for a platform that belongs to one environment. Each platform can be a plain networked platform or a workload-extension platform.

```jsonnet
environments: {
  prod: {
    platforms: {
      app_platform: {
        network: {
          vcn: '10.0.96.0/22',
          subnets: {
            app: '10.0.96.0/24',
            db: '10.0.97.0/24',
          },
        },
      },
    },
  },
},
```

For a plain platform without an extension, specify both its VCN and explicit subnets. For an extension-backed platform, the extension decides whether a network is required, forbidden, or optional. All hub, spoke, and platform VCN CIDRs must be non-overlapping.

## 7. Shared Platforms

Use `shared_platforms` for a platform shared across environments. Its shape is the same as an environment platform, but it is defined at the top level.

```jsonnet
shared_platforms: {
  shared_service: {
    network: {
      vcn: '10.0.24.0/21',
      subnets: {
        app: '10.0.24.0/24',
        db: '10.0.25.0/24',
      },
    },
  },
},
```

## 8. Workload Extensions

Extensions are nested below a platform. The platform name is a configuration key; the `type` selects the implementation.

```jsonnet
platforms: {
  oke: {
    network: { vcn: '10.0.96.0/20' },
    extension: {
      type: 'oke_simple',
      params: {
        kubernetes_version: 'v1.35.2',
        services_cidr: '10.96.0.0/16',
        api_endpoint_allowed_cidrs: ['10.0.1.0/24'],
      },
    },
  },
},
```

| Type | Network behavior | Reference |
|---|---|---|
| `oke_simple` | Required | [OKE Blueprint Factory guide](/workload-extensions/oke/simple/oke-blueprint-factory.md) |
| `ocvs` | Required | [OCVS network sizing](#81-oracle-cloud-vmware-solution) |
| `exacs` | Depends on placement | [Exadata placement](#82-exadata-placement) |
| `exacc` | Omit `network` | [Exadata placement](#82-exadata-placement) |

`params` is required whenever `extension` is present. Extension-specific validation applies after the general configuration is normalized. Do not add unregistered extension types or use a network where the extension contract forbids one.

The Factory emits `network.json`, the security files and one complete observability file for the selected CIS level. Complete stacks also include `iam.json` and `governance.json`. The configuration determines whether the Factory emits `network_backends.json` and workload-extension files.

### 8.1 Oracle Cloud VMware Solution

Define one `ocvs` platform per SDDC management cluster. Set `platform.network.vcn` to the SDDC network CIDR with a `/21`, `/22`, `/23`, or `/24` prefix. With automatic subnet allocation, the Factory uses the first block of the VCN for the provisioning subnet, adding four bits to the prefix. For example, a `/24` VCN gets its first `/28` as the provisioning subnet. The downstream module allocates VLANs from the same SDDC network. See the [OCVS deployment guide](../../workload-extensions/ocvs/README.md).

### 8.2 Exadata placement

For `exacs`, decide whether infrastructure and database VM clusters are shared or dedicated to each environment before allocating CIDRs. Use AVMCs for Autonomous Database Dedicated and VMCs for Exadata Database Service.

| Placement | Platform configuration |
|---|---|
| Shared infrastructure and shared AVMC/VMC | Define the extension under `shared_platforms` with `network`. |
| Shared infrastructure and environment-specific AVMC/VMCs | Define the infrastructure under `shared_platforms` without `network`. Add a platform with `network` under each environment that hosts an AVMC/VMC. |
| Environment-specific infrastructure and AVMC/VMCs | Define a platform with `network` under each participating environment. |

Supply a platform VCN for each ExaCS AVMC/VMC placement. The Factory creates `db` and `backup` subnets there. Omit the VCN for infrastructure-only scopes.

Use `extension.params.project_db_compartments` only for Autonomous Database Dedicated project tiers. List project names for an environment platform or map environment names to project lists for a shared platform. ExaCS requires a networked AVMC platform for these tiers. The selected projects can omit `project_network`. See the [shared ExaCS example](examples/04-shared-exacs-autonomous.json) and the [ExaDB-D deployment guide](../../workload-extensions/exacs/readme.md).

For `exacc`, omit `platform.network`. The extension adds IAM and observability for the chosen placement. See the [ExaDB-C@C deployment guide](../../workload-extensions/exacc/readme.md) for the published use cases and stack options.

### 8.3 Exadata notifications

Both Exadata extensions require `extension.params.notification_emails.default`, a non-empty list of recipient strings. Use `db_workloads`, `infra_workloads`, or `projects` to override the corresponding topic recipients. Use `projects_by_environment` to override `projects` in selected environments. Set `split_environment_topics: true` to separate infrastructure and database topics per environment, and use `environment_infra` and `environment_db` for their recipient overrides. Each environment map uses environment names as keys and non-empty recipient lists as values.

## 9. VPN and FastConnect

Use `hybrid_connectivity` at the top level alongside `hub` and `environments`. It is optional; omitting it leaves existing landing zone generation unchanged. All four resource maps default to `{}`. Configure either service independently, or both for redundant private connectivity.

VPN tunnel and private FastConnect attachments share the generated `hc` (Hybrid Connectivity) DRG ingress table. Its local routes preserve the hub's inspection policy, providing the same ingress routing on either connection.

### 9.1 Resource maps and names

| Field under `hybrid_connectivity` | Type | Purpose |
|---|---|---|
| `customer_premises_equipments` | object of named CPE objects | Create OCI metadata for customer VPN equipment. |
| `ipsecs` | object of named VPN objects | Create connections, manage both tunnels and prepare private routing. |
| `fast_connect_virtual_circuits` | object of named circuit objects | Create private FastConnect circuits. |
| `cross_connect_groups` | object of named physical group objects | Prepare groups and physical ports before creating final circuits. |

Configuration names contain 1–40 lowercase letters, digits, hyphens or underscores. Underscores become hyphens in generated names: `branch_a` and `branch-a` therefore cannot coexist in the same map. Studio additionally requires a name to start with a letter or digit. The same naming rules apply to circuit mappings and physical ports.

### 9.2 Customer equipment

Each `customer_premises_equipments.<name>` accepts:

| Field | Type | Required / default | Meaning and example |
|---|---|---|---|
| `ip_address` | IPv4 string | Required | Outside address used to reach the equipment, for example `203.0.113.10` (illustrative). |

Blueprint Factory creates CPE records with the **Other** device type. A CPE object describes customer equipment; it does not configure the physical router. See [OCI VPN setup](https://docs.oracle.com/en-us/iaas/Content/Network/Tasks/settingupIPsec.htm).

### 9.3 VPN connections

Each `ipsecs.<name>` accepts:

| Field | Type | Required / default | Meaning and example |
|---|---|---|---|
| `cpe_key` | string | Exactly one of `cpe_key` / `cpe_id` | Name in `customer_premises_equipments`, for example `office`. |
| `cpe_id` | string | Alternative to `cpe_key` | Existing OCI CPE OCID beginning `ocid1.cpe.`. |
| `remote_cidrs` | non-empty array of IPv4 CIDRs | Required | Expected remote networks, for example `['172.20.0.0/16']`. Also supplies the connection's static routes. |
| `cpe_local_identifier` | string | Required when the router sends a different IKE identity | Omission uses the CPE object's public IP. Enter the actual router identity when it differs, for example a private IP or hostname behind NAT. NAT alone does not require an override. |
| `cpe_local_identifier_type` | string | `IP_ADDRESS` when omitted | `IP_ADDRESS` or `HOSTNAME`; match the identity sent by the router. `HOSTNAME` requires a nonblank identifier. |
| `tunnels_management` | object | Required | Both `tunnel_1` and `tunnel_2`, each using the fields below. |

Both managed tunnel objects accept:

| Field | Type | Required / default | Meaning and example |
|---|---|---|---|
| `routing` | string | Required | `STATIC` or `BGP`. Policy-based tunnels are outside this add-on's input contract. |
| `ike_version` | string | `V2` | `V1` or `V2`; match the peer. |
| `shared_secret` | string | Omitted | Literal key, or an existing `ocid1.vaultsecret...` reference. Omission lets OCI generate a key for a new tunnel. |
| `bgp_session_info` | object | Required for BGP | Customer ASN and the inside-tunnel addresses below. Static tunnels may supply the address pair for monitoring, without an ASN. |
| `phase_one_details` | object | Optional | IKE phase 1 overrides described below. |
| `phase_two_details` | object | Optional | IPSec phase 2 overrides described below. |

Each `bgp_session_info` accepts:

| Field | Type | Requirement | Example |
|---|---|---|---|
| `customer_bgp_asn` | number or decimal string | Required for `BGP`; omit for `STATIC`. Range 1–4294967294, excluding OCI-reserved 65534. | `'65001'` |
| `customer_interface_ip` | IPv4 address/prefix string | Required for BGP; supply together with Oracle address. | `'169.254.20.1/30'` |
| `oracle_interface_ip` | IPv4 address/prefix string | Different host in the same `/30` or `/31` subnet. | `'169.254.20.2/30'` |

Use a distinct address pair for each tunnel. OCI reserves `169.254.10.0–169.254.19.255`, `169.254.100.0–169.254.109.255`, and `169.254.192.0–169.254.201.255` for other purposes; the factory rejects these inside-tunnel addresses. Review [OCI's setup prerequisites](https://docs.oracle.com/en-us/iaas/Content/Network/Tasks/settingupIPsec.htm) when assigning addresses.

### 9.4 Custom IKE and IPSec settings

All fields below are optional. Omission retains downstream module/OCI behavior. Enable custom proposals only after agreeing settings with the customer router administrator. Use the exact API values listed below; listing a value does not recommend overriding OCI defaults.

Without custom proposals, OCI offers multiple proposals and the router negotiates a compatible selection. Studio displays the published commercial-cloud proposal lists; it cannot know the negotiated algorithm before connection. The published standard PFS setting is enabled with `GROUP5`; an omitted PFS flag does not mean disabled. Check the applicable region/realm settings against [Oracle's supported IPSec parameters](https://docs.oracle.com/en-us/iaas/Content/Network/Reference/supportedIPsecparams.htm).

| Object | Field | Type | Meaning / example |
|---|---|---|---|
| `phase_one_details` | `is_custom_phase_one_config` | boolean | Enable custom IKE phase 1 proposals, for example `true`. |
| `phase_one_details` | `custom_authentication_algorithm` | string | Allowed: `SHA2_384`, `SHA2_256`, `SHA1_96`. |
| `phase_one_details` | `custom_encryption_algorithm` | string | Allowed: `AES_256_CBC`, `AES_192_CBC`, `AES_128_CBC`. |
| `phase_one_details` | `custom_dh_group` | string | Allowed: `GROUP2`, `GROUP5`, `GROUP14`, `GROUP19`, `GROUP20`, `GROUP24`. |
| `phase_one_details` | `lifetime` | positive number | Lifetime in seconds; OCI default is 28800. |
| `phase_two_details` | `is_custom_phase_two_config` | boolean | Enable custom IPSec phase 2 proposals. |
| `phase_two_details` | `custom_authentication_algorithm` | string | Allowed: `HMAC_SHA2_256_128`, `HMAC_SHA1_128`. |
| `phase_two_details` | `custom_encryption_algorithm` | string | Allowed: `AES_256_GCM`, `AES_192_GCM`, `AES_128_GCM`, `AES_256_CBC`, `AES_192_CBC`, `AES_128_CBC`. GCM includes authentication. |
| `phase_two_details` | `dh_group` | string | Allowed: `GROUP2`, `GROUP5`, `GROUP14`, `GROUP19`, `GROUP20`, `GROUP24`. Applies when PFS is enabled. |
| `phase_two_details` | `is_pfs_enabled` | boolean | Enable or disable perfect forward secrecy; coordinate with the peer. |
| `phase_two_details` | `lifetime` | positive number | Lifetime in seconds; OCI default is 3600. |

The factory checks each supplied non-null algorithm and DH group against its field's allowed values, including when custom proposals are disabled. Omitted or null optional values retain existing behavior. Studio and the factory share the [same option lists](../../gen/addons/oci-hybrid-connectivity/ipsec-options.json), based on Oracle's [phase 1 API contract](https://github.com/oracle/oci-go-sdk/blob/master/core/phase_one_config_details.go) and [phase 2 API contract](https://github.com/oracle/oci-go-sdk/blob/master/core/phase_two_config_details.go). The phase 1 API includes `GROUP24`, although the supported-parameters guide omits it from its phase 1 list.

The factory also checks types and positive lifetimes. OCI and the peer must accept the selected combination; accepted individual values do not establish compatibility between proposals. Consult [supported IPSec parameters](https://docs.oracle.com/en-us/iaas/Content/Network/Reference/supportedIPsecparams.htm) and the [VPN setup guide](https://docs.oracle.com/en-us/iaas/Content/Network/Tasks/settingupIPsec.htm). Changing routing, addresses or keys can interrupt a tunnel.

### 9.5 FastConnect virtual circuits

Only private FastConnect circuits are supported. `type: 'PUBLIC'`, `public_prefixes` and `routing_policy` are rejected; existing public-circuit configurations are not converted automatically.

Each `fast_connect_virtual_circuits.<name>` accepts:

| Field | Type | Required / default | Meaning and example |
|---|---|---|---|
| `type` | string | Required | Must be `PRIVATE` for landing zone networks. Public circuits are unsupported. |
| `remote_cidrs` | non-empty array of IPv4 CIDRs | Required | Expected private reachability, for example `['172.20.0.0/16']`. |
| `provider_service_id` | string | For provider connections; a physical mapping is the alternative | OCI FastConnect provider service-offering OCID for the target realm and region. |
| `provider_service_key_name` | string | Optional | OCID or service key supplied by the partner. If it supplies neither, leave this empty and give the deployed virtual circuit OCID to the partner. The initiating side and setup order depend on the provider. |
| `bandwidth_shape_name` | string | Optional in input; select the required shape for your service | A positive integer followed by one space and `Gbps`, for example `1 Gbps`, `20 Gbps` or `400 Gbps`. Leading zeros, fractions and other units are rejected. Available shapes depend on the provider and region; valid format does not confirm availability. |
| `customer_asn` | number or decimal string | When your router peers with Oracle | Customer ASN, excluding 65534. |
| `cross_connect_mappings` | object of named mappings | `{}` | Physical/BGP mapping settings described below. Requirements depend on the provider or direct connection. |
| `bgp_admin_state` | string | OCI default `ENABLED` | `ENABLED` or `DISABLED`; disabling the session interrupts its routes. |
| `ip_mtu` | number | Optional | Layer 3 MTU in bytes, for example `1500`; maximum 9000. |
| `is_bfd_enabled` | boolean | OCI default `false` | Enable BFD for IPv4 BGP peers when supported on both ends. |
| `provision_fc_virtual_circuit` | boolean | `true` | `false` suppresses circuit creation and its generated private routes. Required input fields still apply; omit circuits entirely during physical preparation. |

Use `provider_service_id` from the service available in your target realm and region. Name-based `provider_service` input is not accepted. `provider_service_key_name` is a separate provider activation reference. See the [Oracle partner connection guide](https://docs.oracle.com/en-us/iaas/Content/Network/Concepts/fastconnectprovider.htm).

Each `cross_connect_mappings.<name>` accepts:

| Field | Type | Required / default | Meaning and example |
|---|---|---|---|
| `cross_connect_or_cross_connect_group_id` | string | Existing physical connection path | Real cross-connect/group OCID. Symbolic configuration keys are unsupported here. |
| `customer_bgp_peering_ip` | IPv4 address/prefix string | Private peering, according to connection model | Customer/provider end, for example `192.168.254.1/30`. |
| `oracle_bgp_peering_ip` | IPv4 address/prefix string | Supply together with customer address | Oracle end, for example `192.168.254.2/30`. Different hosts in the same `/28` through `/31` subnet. |
| `vlan` | number or decimal string | According to physical/provider service | Direct VLAN 100–4094, for example `100`. |
| `bgp_md5auth_key` | string | Optional | Literal BGP MD5 key agreed with the peer. Existing Vault secret OCIDs are not resolved for this field. |

The customer/provider supplies the agreed private BGP address pair. See [FastConnect requirements](https://docs.oracle.com/en-us/iaas/Content/Network/Concepts/fastconnectrequirements.htm) and the [Oracle partner connection guide](https://docs.oracle.com/en-us/iaas/Content/Network/Concepts/fastconnectprovider.htm).

### 9.6 Physical groups and ports

Each `cross_connect_groups.<name>` accepts:

| Field | Type | Required / default | Meaning |
|---|---|---|---|
| `customer_reference_name` | string | Optional | Customer/provider reference for the physical group. |
| `cross_connects` | object of named ports | `{}` | Port definitions below. Add the ports needed for the physical design. |

Each `cross_connects.<name>` accepts:

| Field | Type | Required / default | Meaning |
|---|---|---|---|
| `location_name` | string | Required | Exact FastConnect location name available in the region. |
| `port_speed_shape_name` | string | Required | Available physical port shape, for example `10 Gbps`. |
| `customer_reference_name` | string | Optional | Reference identifying the cable/port. |
| `near_cross_connect_or_cross_connect_group_id` | string | Optional | Existing connection/group OCID requesting same-router proximity. |
| `far_cross_connect_or_cross_connect_group_id` | string | Optional | Existing connection/group OCID requesting router separation. |

Create the physical group/ports first, complete cabling and activation, then add circuits using real OCIDs. The add-on does not order carrier services, cable ports or configure customer routers. See [OCI colocation setup](https://docs.oracle.com/en-us/iaas/Content/Network/Concepts/fastconnectcolocate.htm).

### 9.7 Routing, keys and deployment

- Remote networks must not overlap local hub, spoke, platform or remote-peering ranges. Identical VPN/private FastConnect prefixes can be reused for backup; partial overlaps are rejected.
- Both VPN tunnel attachments and private circuit attachments use the shared `hc` ingress table. Hubs A/B/C retain the existing firewall path; Hub E routes directly to local VCNs.
- The factory assigns tables to managed attachments. It does not change DRG-wide defaults for future attachments outside this configuration. ECMP is disabled; actual BGP advertisements and OCI route selection decide the active path.
- VPN `shared_secret` accepts a literal key or existing secret OCID. Literal VPN keys use letters, digits and spaces. BGP MD5 keys are literal values only. There is no separate secrets file or automatic copy into the LZ Vault.
- In Studio, entered keys are session-only and masked in previews; exports contain the actual values. Saved designs require key re-entry, and secret-bearing outputs are not cached.
- Use Orchestrator v2.4.2 through `rms-facade` for hybrid connectivity. Resource Manager with a private configuration source is the default. The Terraform CLI can use the facade's local file source. Existing secret references and physical connections must be ready before their connectivity apply. [Studio deployment workflow](../oci-landingzone-studio/README.md#4-review-and-deployment)

**Manual post-deployment configuration required:** configure peer equipment and advertisements, complete carrier work, and permit approved traffic in firewall policy, NSGs and security lists. The customer owns those resources' lifecycle, drift management and compliance review.

Configure connections in [Landing Zone Studio](../oci-landingzone-studio/README.md) or add the fields above to your private Blueprint Factory source configuration. Review the generated file set and complete the peer and provider work before testing connectivity.

## 10. Bastion

The optional top-level `bastion` block provisions one standard OCI Bastion in shared security, attached to the selected Hub A/B/C/E management subnet. FQDN/SOCKS5 support is enabled for **dynamic port forwarding sessions**. Omit `bastion` or set it to `null` to disable it. Unknown fields are rejected.

```jsonnet
bastion: {
  client_cidr_block_allow_list: ['203.0.113.10/32'],
  max_session_ttl_in_seconds: 3600,
},
```

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `client_cidr_block_allow_list` | array of strings | Yes | None | 1 to 20 canonical IPv4 CIDRs for approved public workstation or corporate/VPN egress addresses. `/0` is rejected. |
| `max_session_ttl_in_seconds` | integer | No | `3600` | Maximum session lifetime, inclusive range `1800` to `10800`. Omitted or `null` uses the default. |

Replace the TEST-NET example with reviewed client CIDRs. Network prefixes must have zero host bits, for example `203.0.113.0/24`. The allowlist controls access to the Bastion; target ports still need separate network rules.

The resource appears under `bastions_configuration` in the selected CIS security output. The Factory uses existing administrator groups for conditional Bastion/session grants and creates no new group. The normal Landing Zone deployment principal creates/deletes the Bastion using its existing IAM and network permissions; the service grants do not supply all network provisioning permissions. Operators create short-lived sessions after deployment; keys, sessions and target credentials are not source-configuration fields. Regional scope emits the regional resource but relies on complete Home IAM with Bastion enabled and matching compartments/groups.

Review the [Bastion setup](../oci-bastion/README.md#setup), [Bastion example](./examples/07-bastion.json), and [macOS](../oci-bastion/macos.md) or [Windows](../oci-bastion/windows.md) operator guide. **Manual post-deployment configuration required:** use the actual Bastion private endpoint address for target rules, then validate routing, inspection and private DNS. Oracle documents a single-VCN boundary; the observed hub-to-spoke dynamic pattern requires topology validation beyond that documented boundary. Follow the [access validation steps](../oci-bastion/README.md#validate-access) before use.

## References

- [Blueprint Factory README](./README.md)
- [Blueprint Factory examples](./examples)
- [Generator README](/gen/README.md)
- [Jsonnet composition guide](/gen/JSONNET_COMPOSITION.md) for contributors who need advanced input reuse
- [Jsonnet language reference](https://jsonnet.org/ref/language.html)
- [Jsonnet standard library](https://jsonnet.org/ref/stdlib.html)

#### License

Copyright (c) 2026 Oracle and/or its affiliates.

Licensed under the Universal Permissive License (UPL), Version 1.0.

See [LICENSE](../../LICENSE.txt) for more details.
