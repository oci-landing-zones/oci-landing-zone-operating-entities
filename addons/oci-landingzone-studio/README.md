# **[OCI Landing Zone Studio](#)**
## **An OCI Open LZ [Addon](#) for visual Landing Zone design**

**[Open OCI Landing Zone Studio](https://oci-landing-zones.github.io/oci-landing-zone-operating-entities/)** in your browser. No installation or server is required. All design data and generated files remain stored locally in your browser profile.

&nbsp;

**Table of Contents**

[1. Overview](#1-overview)<br>
[2. Design workflow](#2-design-workflow)<br>
[3. What Studio supports](#3-what-studio-supports)<br>
[4. Review and deployment](#4-review-and-deployment)<br>
[5. Security and data handling](#5-security-and-data-handling)<br>
[6. Complementary resources](#6-complementary-resources)<br>

&nbsp;

## 1. Overview

**OCI Landing Zone Studio** is a browser-based visual design tool for OCI Landing Zone Operating Entities. It guides an operator through a Landing Zone design, shows the resulting network as a live diagram, and creates a reviewable deployment package from the repository's Jsonnet generator.

<p align="center">
  <a href="https://www.youtube.com/watch?v=AG7Cjd04bKg">
    <img src="https://i.ytimg.com/vi/AG7Cjd04bKg/hqdefault.jpg" alt="Watch the OCI Landing Zone Studio video on YouTube">
  </a>
</p>

<p align="center">
  <a href="https://www.youtube.com/watch?v=AG7Cjd04bKg">▶ Watch the Studio demo on YouTube</a>
</p>

Studio is designed for teams that want a guided alternative to editing configuration files by hand while keeping the design, generated files, and deployment decision under their own control.

> [!IMPORTANT]
> Studio is provided as-is and used at your own risk. Review every design, generated file, placeholder, route, security setting, and compliance requirement before deployment. Studio does not deploy resources to OCI and is not an Oracle-managed deployment service.

Studio complements the [OCI LZ Blueprint Factory](../oci-lz-blueprint-factory/README.md). Blueprint Factory provides the config-driven generation path; Studio provides a guided visual interface for creating and reviewing a supported config-driven design.

&nbsp;

## 2. Design workflow

Studio keeps one canonical Landing Zone model while you work. The wizard, JSON configuration, live network diagram, packet-flow trace, downloadable Draw.io diagram, and generated deployment files all derive from that same model.

1. **Start a design**: choose a design name, OCI region and realm, and deployment type in Foundation.
1. **Configure IAM**: add, rename or remove environments. Existing prod and preprod environments are retained. Linked secondary designs show environment membership synchronized from their primary design.
1. **Configure Security**: new designs start at CIS Level 1. Choose the CIS baseline required by your organization, configure OCI Bastion, and enable Security Zones for individual environments. Cloud Guard is included by default; turn it off only when it is enabled and managed externally. Home downloads then require explicit confirmation because the baseline Security Zones depend on Cloud Guard. Exclusion omits its configuration, dedicated event rule and topic; the browser retains saved notification addresses. Imported exclusions require confirmation again. DR shows Home-managed Security Zones as read-only. Existing saved settings are retained.
1. **Configure Observability**: enter One-OE notification recipients. Configure Cloud Guard, IAM, Network, and Security separately, or select one email list for all applicable topics. Regional DR uses Network and Security topics. The Network recipient also covers ExaCS network notifications.
1. **Design the hub network**: select a Hub A, B, C, or E layout and review the VCN, subnets, gateways, DRG, and attachments.
   Subnet CIDRs must fit inside their VCN and must not overlap. Invalid subnet rows offer an available replacement CIDR; applying it changes that subnet only. Review blocks downloads until the network ranges are valid. The same editor is used for hub, environment and custom-platform networks.
1. **Configure projects and environment networks**: define environment networks and projects when needed. Environments are optional for hub and shared-services designs; an environment may also use platform networks without a Projects VCN.
1. **Add platforms**: use the separate Shared Platforms and Environment Platforms panels. Both type dropdowns include Custom, EXACC, and EXACS; OKE is also available for environment platforms. Shared Exadata infrastructure is fixed to shared placement; its VMC dropdown selects shared or dedicated-per-environment placement. Choosing dedicated VMCs automatically shows a linked card in Environment Platforms. The shared infrastructure card controls placement and shared notification recipients; VMC/AVMC services, environment selection, networks, project tiers, and per-environment recipients are configured in the linked environment card. Exadata added directly in Environment Platforms has infrastructure and VMC placement fixed to dedicated per environment, shown as plain text. A linked environment card names Shared Platforms as its infrastructure source. Use the trash icon in an Exadata card header to remove the platform, including its linked card. Settings are retained when re-added, and a type cannot be added twice. OKE validation also runs before generation in Review.
   **Exadata options**: EXACC and EXACS start disabled. Studio identifies the resulting UC1 shared, UC2 hybrid, or UC3 dedicated scenario from the platform panel and VMC placement. VMC and AVMC both start unchecked in each extension; select either or both to continue. Autonomous project tiers appear only when AVMC is selected. Configure separate infrastructure and DBA recipients for each topic in the selected use case. Autonomous project recipients appear only when a project tier is selected. Use one email for all notifications is selected by default for new Exadata platforms. In a hybrid design this option and the common email are managed in Shared Platforms; the linked environment card displays that email as text. Clear it to configure recipients by topic in the card that owns them. Existing saved choices are retained. Add CIDRs for ExaCS VMC/AVMC networks as needed. The diagram shows generated platform child compartments and selected Autonomous project DB compartments.
1. **Review and export**: download one ZIP containing `config.jsonnet` and deployment files regenerated from the current Blueprint Factory. Export the diagram as a `.drawio` file when you need to continue diagramming outside Studio. The Review export always includes the complete design and every routing table. It excludes example endpoint VMs, packet-flow paths and active-rule highlighting, independently of the layers selected while editing.

To continue a previously exported design, select **Import** next to **New Landing Zone** on the dashboard. The import window explains which file to choose: extract the ZIP downloaded in Review and select its **`config.jsonnet`** file (up to 1 MB). Studio validates it locally, shows a summary, and lets you name the new design before importing it. Existing saved designs are kept; generated deployment outputs must be regenerated in Review. Configurations without FinOps settings import with FinOps tags disabled, matching new designs. Previously saved browser designs without FinOps settings also reopen with tags disabled; existing selections and customer mappings are preserved. Current exports record `enable_tags` explicitly. For older exports with FinOps settings but no activation flag, choose **Keep FinOps tags** or **Disable FinOps tags** before importing; keeping them preserves the saved mappings and tag requirements.

Import supports standalone configuration files exported by Studio. Files with unsupported settings or external imports are rejected rather than silently dropping values. Exadata exports do not record the VMC/AVMC service selection: review those choices in Platforms after import. Autonomous project tiers restore the required AVMC selection; where no tiers establish a service choice, the service selection remains empty until you choose it.

**New Landing Zone** opens Foundation directly with **Only primary** selected and no Primary region preselected. The model includes prod and preprod environments and a proj1 project; manage environments in the second tab, **IAM**. **Deployment type** offers **Only primary** and **Primary + secondary**. Only primary hides Secondary region. Primary + secondary requires that region and shows **Configure secondary deployment**, which saves the primary and creates or opens its separate linked secondary design. **Create DR** on a primary design's saved card also creates a linked secondary design. Review and apply updated primary prerequisites before deploying the secondary. Linked CIS2 downloads are blocked if the secondary region no longer matches the primary authorization. A linked secondary keeps its source relationship locked. Cards show the type alongside region and environment metadata.

Foundation separates the tenancy's **Home region (input 1)**, **Primary region (input 2)**, and optional **Secondary region (input 3)**. Missing required regions show validation feedback. Home region is preserved in `tenancy_home_region` source metadata and may match Primary. Primary uses one deployment stack even when the tenancy Home region differs. The Orchestrator automatically detects the tenancy Home region and creates IAM and global tag resources there using that same stack and state. Secondary, when selected, is the second deployment stack; the design never requires a separate Home stack. The selected deployment region supplies its short name automatically. The reference icons beside Home and Primary region labels open a compact reference image in a new tab. Linked secondary designs inherit the tenancy Home and Primary regions, realm and environment membership; their Secondary region remains editable. IAM starts with **Identity domains**, showing the configured domain name (default `id_lz_common`) before Environments. A collapsed **Advanced** disclosure contains domain information, the editable **Identity domain name** and generated IAM group counts. The name is preserved on source export/import and used by domain-qualified policies and key grants; linked Secondary inherits it from Home/Primary. The OCI-assigned OCID is not editable. Linked Secondary configurations reuse the Home/Primary domain preview. In IAM, **Open primary deployment** opens the source configuration in a new tab. Imported standalone regional designs retain editable source-region and environment choices. The wizard order is Foundation, **IAM**, Security, Observability, Hub Network, Projects, Platforms, Governance and Review. Notification recipients and their validation are under Observability. Environments remain optional. Review retained platform settings and CIDRs before deploying in another region.

**Governance** starts with FinOps tags disabled for new designs. Select **Enable FinOps tags** to include all six tags with `is_user_required: true` and their tag-based budgets. Select it again to omit them. Owner starts empty when no saved value exists; enter one valid customer email before downloading a package with FinOps tags enabled. The example email is only a visual hint and is rejected as an Owner. Existing customer Owner values are preserved on import and reopening. IAM role tags and compartment-based budgets remain available. Governance shows the configuration form alongside the general landing zone diagram when FinOps tags are disabled. When tags are enabled, the diagram is replaced with the static FinOps tagging reference image. When FinOps tags are enabled, **Show tag configuration** appears beside **Enable FinOps tags** in the form to open the diagram with an editable tag sidebar. The existing eye icons highlight each tag’s scope; **Back to Governance** preserves edits and the selected highlight. Budgets remain in Governance. Linked DR designs inherit the Home selection, Owner and Cost Center-to-Business Unit mappings; their tag editor is read-only. Regional labels use the DR environments and projects. DR config includes this labeling metadata, while tag definitions, defaults and budgets remain Home-owned. Governance is deployed with a single `governance.json`; tag namespaces and definitions are not themselves labelled with FinOps tags, so no governance bootstrap file or second Home phase is required. This changes Studio-generated downloads; published One-OE JSON files are unchanged.

Separately published add-on inputs may still reference the FinOps namespace. Studio does not automatically adapt the published FinOps platform or Private DNS add-ons. Before using them with a design without FinOps tags, follow [FinOps tags and Studio compatibility](../readme.md#finops-tags-and-studio-compatibility) to prepare reviewed copies and configure the FinOps Terraform tag option where applicable. Published assets keep their tags and `is_user_required: false` Tag Defaults.

Deleting an environment or project updates Cost Center filters while preserving the remaining selections. If the last selected value disappears, Studio keeps that selection pending review rather than expanding the Cost Center to all resources. Governance shows **Selection needs review** and an inline message beside the affected Cost Center. Use **Edit** to choose a replacement, or explicitly select **All** / **Not apply** to remove the restriction. The design stays editable, including after reopening a saved design; generation and download remain blocked until invalid references are resolved.

Regional DR reuses the Primary stack's compartments, IAM and governance. In Foundation, choose Primary and Secondary regions in the same realm; linked secondary designs inherit their Primary region and realm from the source. IAM and global tag resources remain in the actual tenancy Home region but are managed by the Primary stack, even when Home, Primary and Secondary are three different regions. Review's deployment steps explain the prerequisites: select the DR region in the complete Primary design to grant DR Object Storage access to Primary encryption keys, deploy Primary first, then supply its dependency outputs to the separate Secondary stack/state. Regional downloads exclude IAM, governance and Cloud Guard and retain regional security and observability resources, including supported regional Security Zones. Saved regional designs are labelled **DR**. Diagram export is available only in **Review**.

For linked DR designs, the `.drawio` download contains separate **DR** and **Primary deployment** pages. Both pages use the full static routing view, independently of live diagram layer choices, with newly generated Home resources and routes. The Home design must still be available in browser storage. Standalone DR designs export only their DR diagram.

Review uses the shared regional deployment sequence, including Primary dependencies and applicable connectivity prerequisites. Linked DR designs link directly to primary deployment Review. Phase file lists use the current Blueprint Factory preview, including extension files, before a ZIP download; prior-model previews are not used. Hub C retains its backend network alternative for phase 2.

Configure **Remote peering connection (RPC)** in Hub Network. Each connection needs a unique name, peer region and reviewed remote VCN CIDRs. Requesters also need the acceptor RPC OCID or an Orchestrator network dependency key. Deploy acceptors first and review routes and firewall policies on both sides. Regional DR supports same-tenancy peering. Complete deployments also support cross-tenancy peering: acceptors require the foreign requester tenancy and network-administrator group OCIDs; requesters require the acceptor tenancy OCID.

Import restores regional scope and RPC connections when present in a supported standalone configuration. Choose the Home region after importing a regional design and follow Review's deployment steps. Older combined Home + DR designs open in the standard regional editor when their settings can be represented; the original combined source is retained when edits are saved. Designs with unrepresentable legacy settings are kept intact and display a review message.

Studio's initial One-OE address plan uses the following reservations. These are suggestions for new networks; operators can edit CIDRs and saved designs retain their existing values.

| Environment | Projects VCN | ExaCS reservation |
|---|---|---|
| Prod | `10.0.64.0/21` | `10.0.104.0/21` |
| Preprod | `10.0.128.0/21` | `10.0.168.0/21` |
| DR | `10.0.200.0/21` | `10.0.240.0/22` |
| Dev | `10.1.64.0/21` | `10.1.104.0/21` |
| UAT | `10.1.128.0/21` | `10.1.168.0/21` |

Names are matched without case sensitivity. Shared ExaCS starts at `10.0.24.0/21`. Optional shared Custom networks use free `/21` blocks from `10.0.32.0/19`. Custom environment networks use that environment's optional slots. The catalog also retains EBS, AI, and OKE reservations without creating those resources.

Other environment names share the `10.1.192.0/18` pool. Each new Projects, Custom, or environment ExaCS VCN consumes a separate free `/21` block from its eight available blocks. `10.1.0.0/18` remains unallocated by these defaults. An exhausted pool leaves the CIDR empty and requires a manual allocation before generation.

The first OKE platform starts at `10.0.80.0/20` for the `small` profile. Changing an OKE network profile checks every selected environment against configured VCNs and allocates free, aligned blocks within the same private address range when needed. Each allocation is saved per environment. If no block is available, its CIDR remains empty for correction instead of overlapping another network. Review the resulting address plan, including networks outside Studio; reservations alone do not guarantee a deployable combination.

Choose **All** or individual environments before adding OKE; Studio creates one cluster per selected environment. Sample node pools and spoke connectivity default to off; internet access defaults to on. Peering uses explicit CIDRs. A DRG internet default can still allow outbound spoke traffic when spoke connectivity is off. See the [OKE guide](../../workload-extensions/oke/simple/oke-blueprint-factory.md) for configuration and deployment details.

The diagram grows with the wizard. In diagram-only view, Studio can show route tables, example endpoints, and packet paths for supported traffic flows. This gives network and security reviewers a way to inspect the intended path before deployment.

The [diagram design rules](DIAGRAM-DESIGN.md) define composition, readable sizing, colors, resource ownership and routing consistency. Studio's test suite checks those rules across representative configurations and visible layers.

Events, vaults, vulnerability scanning recipes, notifications, VCN flow log groups and Security Zone recipes are listed inside their owning compartments. Their names and compartment references come from the selected final Blueprint Factory outputs, including CIS and DR filtering. Adding or renaming resources in those generated collections updates the diagram automatically. The website and Draw.io export use the same measured resource blocks, icons and line wrapping.

Route tables and their subnet, gateway, VCN-ingress and DRG-attachment associations come from the evaluated Blueprint Factory network configuration. DRG import distributions provide expected route advertisements; remote prefixes come from the supplied peer CIDRs. These are configuration previews, not live learned routes. Designs without Projects VCNs can use **Show routing tables** without selecting a packet flow.

VCN tables also show OCI's automatic local routes as shaded, italic **Implicit** rows. Routes use longest-prefix matching; a configured static route wins over an implicit local route with the same prefix. **(fully superseded)** means preferred routes cover the entire destination in the preview. A route with only partial coverage remains active for the remaining addresses. Traffic within the same subnet is forwarded directly and does not use these route lookups. See [VCN routing and precedence](https://docs.oracle.com/en-us/iaas/Content/Network/Tasks/managingroutetables.htm).

Packets follow the same connection geometry as the structural diagram, including repeated attachment visits. Each numbered hop uses one processing anchor on that path for its marker, packet pause and effective-rule highlight. Routing anchors come from the table's resource association; component entry and exit remain on the path. Manual stepping holds the same anchor, and reduced-motion mode uses static steps. Draw.io downloads retain the same table inventory, processing anchors and connection geometry as a static diagram, without an animation phase.

Hub E shows direct DRG routing without firewall inspection, local spoke NAT gateways for internet egress, and local service gateways for OCI Services. Its DRG preview derives dynamic routes from configured subnets, matching the default [VCN attachment route advertisement](https://docs.oracle.com/en-us/iaas/Content/Network/Tasks/drg-create-attachment.htm). When an OKE extension suppresses the example hub load balancer in the generator, Studio omits that load balancer and its ingress flow choices. Flow traces describe routing paths; they do not verify deployed backends or security policy reachability.

&nbsp;

## 3. What Studio supports

Studio currently provides a guided interface for the following repository-supported design choices:

| Area | Supported choices |
|---|---|
| Landing Zone baseline | One-OE config-driven generation |
| Hub network | Hub A, Hub B, Hub C, and Hub E |
| Environments | Environment networks, optional OCI Security Zones, and projects |
| Platforms | Environment OKE (`oke_simple`), Custom, EXACC, and EXACS platforms; shared Custom, EXACC, and EXACS platforms. Choose a type from each panel's dropdown. |
| Exadata fields | Shared, hybrid, and dedicated EXACC/EXACS selections map to UC1, UC2, and UC3; EXACC stays networkless, while EXACS creates networks where AVMC/VMCs are placed. |
| Hybrid connectivity | BGP/static VPNs with two tunnels, private provider FastConnect circuits, custom attachment routing, and inline VPN/BGP keys |
| Outputs | Generated deployment ZIP, `config.jsonnet`, live diagram, and Draw.io export |
| Deployment scope | Complete or regional DR using the standard wizard |
| Remote peering | Multiple RPC acceptor/requester connections; same tenancy for regional DR, same or cross tenancy for complete deployments |

Hub A, B, and C use the final `network.json`; managed firewall and NLB route targets resolve by resource key. Security includes a pre file only when additional zones require a second apply; observability is complete from the first apply. Hub C still requires real third-party firewall backend targets in place of the generated external placeholders; see the [Hub C backend contract](../oci-hub-models/hub_c/readme.md#backend-targets).

Studio intentionally does not replace the Landing Zone framework contract. A resource, topology, or behavior not supported by the generator must be handled as a separate manual post-deployment activity, with customer ownership for lifecycle, drift, and compliance review.

&nbsp;

## 4. Review and deployment

The Studio download is a deployment input, not an automatic deployment. The ZIP contains the design configuration, generated JSON artifacts and a `README.txt` with the matching deployment file lists. Review it in your normal architecture, network, security, and change-management processes. The design source `config.jsonnet`, README and diagram exports are not Terraform deployment inputs.

Before deployment:

- Confirm region, realm, environment names, CIDRs, connectivity assumptions, and workload placement.
- Confirm CIDRs do not overlap with OCI, on-premises, or other-cloud networks that require routed connectivity.
- Review IAM, compartment, security, governance, and observability outputs.
- Resolve every generated placeholder and follow the security and observability pre/final workflow.
- Store source configuration and generated artifacts in a private, organization-controlled location.

Use OCI Resource Manager with the generated files in a private Object Storage bucket controlled by your organization. Terraform CLI and customer-controlled CI/CD remain alternatives over the same deployment phases.

Review and the ZIP README follow the same execution order:

1. **Prepare the files.** Unzip, review placeholders and upload the generated JSON files to your private bucket. Complete any Home or RPC acceptor prerequisites first.
2. **Create and apply phase 1.** Studio's **Deploy to OCI** link opens Create Stack with Orchestrator **v2.4.1** and `configuration_source = "ocibucket"` prefilled. Select `rms-facade` as the working directory and enter `oci_configuration_bucket`. Set `oci_configuration_objects` to the listed phase 1 files: network and selected CIS security/observability `_pre` files, plus IAM and governance for Home. Set any applicable runtime dependency/output variables before creating the stack. Create without applying, then plan, review and apply.
3. **Update and apply phase 2, when shown.** A design with only Recipe 01 and no other staged controls or workloads uses final JSON files in one plan and apply. Additional Security Zones, governance tags, workload files or Hub C backends retain a second phase. After phase 1 succeeds, edit the same stack's variables. Replace `oci_configuration_objects` with the listed phase 2 files, which replace `_pre` controls with final controls and add generated workload files. For Hub C, prepare the third-party firewalls first and upload the edited `network_backends.json`; use it instead of `network.json` for phase 2 and subsequent updates. Save the variables, then plan, review and apply in the same stack/state.
4. **Complete external setup, when applicable.** Finish the selected router/provider or platform work described in the guide. Instructions appear only for options in that design.

For DR, complete Primary first with matching compartments and IAM, and set `save_output = true` on Primary. Copy **both** `compartments_output.json` and `network_output.json` from its successful deployment to the private DR bucket and list both in `oci_dependency_objects` on the separate DR stack. Keep these runtime dependencies separate from configuration inputs; they are not included in the Studio ZIP. For CIS2, select the DR region in Primary to prepare its Object Storage key grant.

The CLI alternative uses the same pinned `rms-facade`: set `configuration_source = "file"` and supply absolute paths in `local_config_file_paths`, with runtime dependencies in `local_dependency_file_paths` when required. Supply the tenancy and region, initialize, save and review a plan, then apply that plan. Retain the same state when moving to phase 2. Review and the ZIP README include this sequence for customer-controlled CI/CD as well.

For deployment details, use the [Terraform deployment guide](../../commons/content/terraform.md) or [OCI Resource Manager deployment guide](../../commons/content/orm.md).

&nbsp;

## 5. Security and data handling

Studio runs entirely in the browser. It does not request OCI credentials, deploy to OCI, or send Landing Zone models or generated files to a service. Designs and the latest generated ZIP snapshot are retained only in the active browser profile using local storage.

Use a browser profile controlled by the intended operator. Connectivity keys entered in masked inputs remain in memory for the current session; saved designs retain the authentication mode and require key re-entry after reload. Secret-bearing generated outputs are not cached in browser storage. Explicit downloads contain the keys in `config.jsonnet` and generated network files. Keep those files, Terraform state and raw outputs private. Studio does not automatically copy keys into the landing zone Vault.

Configure [VPN and FastConnect](../oci-lz-blueprint-factory/blueprint-factory-configuration-reference.md#9-vpn-and-fastconnect) in the separate optional sections under Hub Network. Field information buttons provide explanations, illustrative examples and relevant Oracle documentation. Help supports pointer and keyboard access and closes with Escape or a click outside. These connections use the same deployment workflow above. Provider service OCIDs and existing VPN secrets must be available before the connectivity apply; router configuration and carrier activation remain external work.

Studio displays a UPL license notice at the bottom of the dashboard. Your organization's architecture, security, compliance, and deployment approvals still apply.

&nbsp;

## 6. Complementary resources

| Resource | Purpose |
|---|---|
| [OCI LZ Blueprint Factory](../oci-lz-blueprint-factory/README.md) | Config-driven Landing Zone generation and examples. |
| [OCI LZ AI Agent](../oci-lz-ai-agent/README.md) | AI-assisted discovery and config drafting guidance. |
| [One-OE runtime documentation](../../blueprints/one-oe/runtime/one-stack/readme.md) | Published One-OE deployment reference. |
| [OCI Network Hubs](../oci-hub-models/readme.md) | Hub A, B, C, and E guidance. |
| [OCI Bastion access](../oci-bastion/README.md) | Enable optional Bastion access in Security, then follow the dynamic-session and macOS/Windows operator guides. |
| [Workload Extensions](../../workload-extensions/readme.md) | Published workload-extension entry point. |

#### License

Copyright (c) 2026 Oracle and/or its affiliates.

Licensed under the Universal Permissive License (UPL), Version 1.0.

See [LICENSE](../../LICENSE.txt) for more details.

### Custom hub subnets and Security Zones

Hub Network protects canonical subnet names and allows additional private subnets. Custom rows share the MGMT route table and security list, and show that association in the form, diagram, Draw.io export and review. Export uses `hub.network.custom_subnets`; import preserves this map. Review the inherited outbound, ICMP and Bastion SSH rules before deploying workloads.

Security shows Security Zones before Cloud Guard. Recipe 01 always follows the Security baseline CIS level. Its On/Off switch starts enabled; turning it off omits both the recipe and its landing-zone target from pre/final files using `enable_landing_zone_security_zone: false`. Older independent recipe-level overrides are removed from saved designs and normalized to the baseline on import, with an import warning when the level changes. Other recipes and encryption retain the baseline level. New configurations generate only Recipe 01 for `cmp-landingzone` and its subcompartments. **Advanced** reveals controls for Recipe 02 for each environment, disabled by default. New designs export `security_zone_environment_recipe_number: 2`; saved/imported designs without this setting retain Recipe 03 keys to preserve existing resource identities. Studio no longer offers a separate shared-network zone; shared compartments inherit Recipe 01. Saved or imported configurations that already own a shared-network zone retain it, with a legacy notice in Security and Review and an import warning. This prevents silently scheduling existing zone destruction; remove that legacy zone only through a reviewed lifecycle change in its owning stack. Diagram shields appear only on explicitly selected zone targets; the Recipe 01 shield appears on the landing-zone compartment only while its switch is on. Advanced starts collapsed, including when additional zones are enabled. Expanding or collapsing it preserves saved and imported selections. Source export uses `enable_shared_network_security_zone: false` for the new default; omitting it preserves the factory’s previous shared-network zone. Environment selections use `security_targets`. With Recipe 01 only, the download contains a single `security_cisX.json`. Selecting an additional environment zone emits `security_cisX_pre.json` and `security_cisX.json`: Review explains applying the pre file first, then replacing it with the final file in the same stack and state. Never select both security variants together.

### Primary and Secondary deployment packages

Each Studio configuration downloads one complete file set: `config.jsonnet`, the generated JSON files and a deployment README. Primary packages include IAM, governance and regional resources together, without `home_<code>/` or `primary_<code>/` subfolders. Secondary downloads also contain one flat regional file set. Older combined DR bundles retain their `Home/` and `DR/` wrapper folders for compatibility; `Home/` now contains the single complete Primary deployment.

In Review, **2. Create and apply** identifies the stack region explicitly. Set the stack and Orchestrator `region` to the Primary region. The Orchestrator discovers the actual tenancy Home region for IAM and global tag resources; Home and Primary need not match and share the same Primary stack/state. With Secondary selected, deploy Primary first and retain both `compartments_output.json` and `network_output.json` from that stack for the separate Secondary stack. There are at most two deployment stacks. Existing deployments with separate Home and Primary states require a reviewed migration; downloading a new package does not migrate resources or state.

Cloud Guard is managed through the Primary region provider in the pinned Orchestrator version. For an existing Cloud Guard installation, its reporting region must match Primary. If it is managed elsewhere, select externally managed Cloud Guard in Security and confirm that it is already enabled. Studio does not silently disable Cloud Guard or move its reporting region.

Foundation Diagram retains separate Home, Primary and Secondary region boxes when their locations differ. Home global resources belong to **Stack Primary · Global & Regional resources**, shown in blue; Secondary is violet. Home does not add another stack. Foundation has no navigation minimap; zoom controls remain available. Both panel titles share typography and the panels stretch to equal heights in desktop split view.

**Vulnerability Scanning (VSS)** appears below Cloud Guard in Security and is enabled by default, including when opening older designs. Its switch controls regional host scanning recipes and targets independently of Cloud Guard and CIS level. Turning it off exports `enable_vulnerability_scanning: false`, removes `scanning_configuration` from security files and removes the scanning icon from generated diagrams. Linked Secondary inherits the Primary VSS selection and displays it read-only. Standalone regional designs retain their own selection. Changing Primary synchronizes linked DR and marks any previously generated files as out of date when their source changes. Dashboard cards and Review prompt regeneration, a Terraform plan and reapplication of affected deployed stacks; these notices track configuration/file changes, not live OCI deployment status. Review shows whether VSS is included. For existing deployments, review the removal of the stack-managed scanning resources before applying the change; this option does not disable scanning managed by another stack.

Foundation resource icons are extracted from nonempty collections in the final generated JSON, using the selected CIS level and options. Generic placeholders such as Data and services are excluded. Home event rules and their notification topics stay Home-owned; regional controls use their own Primary or linked Secondary preview. Regions remain visible before generation succeeds, while absent or outdated JSON contributes no resource icons. The diagram follows current deployment output ownership; it does not independently assert cross-region policy coverage.
