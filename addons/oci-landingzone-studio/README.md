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

Studio keeps one canonical Landing Zone model while you work. The wizard, JSON configuration, live network diagram, packet-flow trace, downloadable Draw.io diagram, and generated deployment files all derive from that same model. The wizard shows **Primary deployment** or **Secondary deployment** beside the design name. To rename the design, select its title above the wizard and press **Enter** to save or **Escape** to cancel. Renaming a Primary also renames each linked Secondary to the new Primary name followed by ` DR`.

1. **Foundations.** Open **Foundation**. Under **General**, enter the configuration name, choose the realm and select the **CIS benchmark level**. Manage environments under **Environments**. Primary configurations include all six Foundations sections. Linked and standalone Secondary configurations show **Foundation**, **Observability** and **Deployment**. Configure IAM, Security and Governance in Primary.
   - Expand **IAM** to review the identity domain, groups and policies. Under **Identity domains → Advanced**, you can edit the common domain name and see its generated groups.
   - Expand **Security** to configure optional environment Security Zones.
   - Expand **Governance** to configure FinOps tags and budgets.
   - Expand **Observability** to enter the email recipients for One-OE events and alarms. Use one shared list or separate lists for the applicable Cloud Guard, IAM, Network and Security topics. Regional DR uses Network and Security. The Network topic also receives ExaCS network events and alarms.
   - Open **Deployment** to choose **Only Primary** or **Primary + Secondary** and set the tenancy Home and Primary regions independently.
1. **Design the hub network**: select a Hub A, B, C, or E layout and review the VCN, subnets, gateways, DRG, and attachments.
   In **Hub Network → OCI Bastion**, you can enable private access and set the approved client CIDRs and maximum session duration. Hubs A, B, C and E include the monitoring (`mon`), management (`mgmt`) and DNS (`dns`) subnets by default. You can remove or restore each one in **Hub Network**. Disable OCI Bastion before removing its management subnet.
   Subnet CIDRs must fit inside their VCN and must not overlap. Invalid subnet rows offer an available replacement CIDR; applying it changes that subnet only. Review blocks downloads until the network ranges are valid. The same editor is used for hub, environment and custom-platform networks.
1. **Configure projects and environment networks.** Add projects and set up networks for the environments selected in Foundations. Environments are optional for hub and shared-services designs; an environment may also use platform networks without a Projects VCN.
1. **Add platforms**: use the separate Shared Platforms and Environment Platforms panels. Both type dropdowns include Custom, EXACC, and EXACS; OKE is also available for environment platforms. Shared Exadata infrastructure is fixed to shared placement; its VMC dropdown selects shared or dedicated-per-environment placement. Choosing dedicated VMCs automatically shows a linked card in Environment Platforms. The shared infrastructure card controls placement and shared notification recipients; VMC/AVMC services, environment selection, networks, project tiers, and per-environment recipients are configured in the linked environment card. Exadata added directly in Environment Platforms has infrastructure and VMC placement fixed to dedicated per environment, shown as plain text. A linked environment card names Shared Platforms as its infrastructure source. Use the trash icon in an Exadata card header to remove the platform, including its linked card. Settings are retained when re-added, and a type cannot be added twice. OKE validation also runs before generation in Review.
   **Exadata options**: EXACC and EXACS start disabled. Studio identifies the resulting UC1 shared, UC2 hybrid, or UC3 dedicated scenario from the platform panel and VMC placement. VMC and AVMC both start unchecked in each extension; select either or both to continue. Autonomous project tiers appear only when AVMC is selected. Configure separate infrastructure and DBA recipients for each topic in the selected use case. Autonomous project recipients appear only when a project tier is selected. Use one email for all notifications is selected by default for new Exadata platforms. In a hybrid design this option and the common email are managed in Shared Platforms; the linked environment card displays that email as text. Clear it to configure recipients by topic in the card that owns them. Existing saved choices are retained. Add CIDRs for ExaCS VMC/AVMC networks as needed. The diagram shows generated platform child compartments and selected Autonomous project DB compartments.
1. **Review and export**: download one ZIP containing `config.jsonnet` and deployment files regenerated from the current Blueprint Factory. Export the diagram as a `.drawio` file when you need to continue diagramming outside Studio. The Review export always includes the complete design and every routing table. It excludes example endpoint VMs, packet-flow paths and active-rule highlighting, independently of the layers selected while editing.

**Your Landing Zones** shows each saved design’s deployment role beside its name. Each group uses the Primary design name as its heading, for example **Customer LZ deployments**. Primary cards appear on the left and Secondary cards on the right. On narrow screens, each Primary appears above its linked Secondary cards. Standalone designs have their own cards. If a linked Primary is missing, its Secondary card displays **Linked Primary unavailable** and you can still open it.

To continue a previously exported design, select **Import configuration** next to **New Landing Zone** on the dashboard. The import window explains which file to choose: extract the ZIP downloaded in Review and select its **`config.jsonnet`** file (up to 1 MB). Studio validates it locally, shows a summary, and lets you name the new design before importing it. Existing saved designs are kept; generated deployment outputs must be regenerated in Review. Importing a configuration that omits `cost_governance` keeps FinOps tags disabled and budgets empty. A new Studio design starts with the landing-zone compartment budget selected. Previously saved browser designs without FinOps settings also reopen with tags disabled; existing selections and customer mappings are preserved. Current Studio exports record `tags_enabled` explicitly. In the current Blueprint Factory format, a supplied `cost_governance` object defaults to enabled. For older Studio exports with ambiguous FinOps settings, choose **Keep FinOps tags** or **Disable FinOps tags** before importing; keeping them preserves the saved mappings and tag requirements.

Import supports standalone configuration files exported by Studio. Files with unsupported settings or external imports are rejected rather than silently dropping values. Exadata exports do not record the VMC/AVMC service selection: review those choices in Platforms after import. Autonomous project tiers restore the required AVMC selection; where no tiers establish a service choice, the service selection remains empty until you choose it.

**New Landing Zone** opens Foundations directly with the default Frankfurt region, prod and preprod environments, and proj1 project. Environments are optional: remove them all for a hub and shared-services design. The tenancy **Home region** is where OCI manages global resources. The **Primary region** is where you deploy the Primary stack. These can be the same region. **Only Primary** uses one Studio configuration and one deployment stack. For disaster recovery, choose **Primary + Secondary**, select a Secondary region different from Primary, then select **DR deployment** in the **Stack 2 · Secondary** row to create or reopen its linked configuration. **Current deployment** marks the configuration you are editing. The table under the deployment count shows where each ORM stack runs and which resources it manages. Deploy the Primary stack first and the Secondary stack in its selected region. Each region shows its short name underneath. Home uses the OCI region code. You can edit the Primary or Secondary prefix in its own configuration, up to three characters. In **Your Landing Zones**, select **Add Secondary** on the Primary card to create a recovery configuration. Select **Open** on its Secondary card to edit it. Its environment names and membership sync automatically from Home and are read-only in DR; regional networks remain editable. **Open Primary configuration** opens the source design in a new tab. The link applies to designs saved in this browser; imported or newly created standalone DR designs keep editable environments. Both deployment types use the same five steps: Foundations, Hub Network, Projects, Platforms and Review. Review retained platform settings and CIDRs for the target region.

In **Foundations → IAM → Identity domains → Advanced**, **Identity domain name** sets the common domain managed by the Home deployment. It defaults to `id_lz_common`. A linked Secondary inherits the domain name and Vulnerability Scanning setting from Primary. In a standalone Secondary, open **Foundations → Foundation → Secondary settings** to enter the **Existing identity domain name** and turn regional **Vulnerability Scanning (VSS)** on or off. Both types of Secondary let you edit regional notification recipients under **Observability**. Studio writes `identity_domains.common.display_name` for a custom name and accepts the earlier `identity_domain_name` field on import.

Recipe 01 uses the CIS benchmark level selected under **Foundations → Foundation → General**. The **Security** summary shows the status of Cloud Guard and Vulnerability Scanning (VSS), followed by Security Zones and, for CIS Level 2, OCI Vault. Configure Security Zones under **Foundations → Security**. The blueprint uses the Primary region (`config.region`) as the reporting region for Cloud Guard and Security Zones, even when the tenancy Home region is elsewhere. For designs that use externally managed Cloud Guard, confirm under **Security Zones** that it is already enabled. Under **Security Zones → Advanced**, select environments for Recipe 02. Review lists their separate stack after the Primary deployment. New designs start with environment zones off.

**Foundations → Governance** starts with FinOps tags disabled for new designs. Select **Enable FinOps tags** to include all six tags with `is_user_required: true` and their tag-based budgets. Select it again to omit them. Owner starts empty when no saved value exists; enter one valid customer email before downloading a package with FinOps tags enabled. The example email is only a visual hint and is rejected as an Owner. Existing customer Owner values are preserved on import and reopening. IAM role tags and compartment-based budgets remain available. The Governance diagram shows the scope of FinOps tags and budgets. With FinOps tags enabled, **View FinOps tagging example** opens the tagging reference image separately. When FinOps tags are enabled, **Show tag configuration** appears beside **Enable FinOps tags** in the form to open the diagram with an editable tag sidebar. The existing eye icons highlight each tag’s scope; **Back to Governance** preserves edits and the selected highlight. Budgets remain in Governance. Linked Secondary configurations inherit the FinOps tag selection, Owner and Cost Center-to-Business Unit mappings from Primary. Edit those settings in Primary. Regional labels use the DR environments and projects. DR config includes this labeling metadata, while tag definitions, defaults and budgets remain Home-owned. This changes Studio-generated downloads; published One-OE JSON files are unchanged.

See the [Blueprint Factory cost governance reference](../oci-lz-blueprint-factory/blueprint-factory-configuration-reference.md#cost-tags-and-budgets) for the exported fields. Studio derives Platform, Environment and Project from the design, uses one Owner email and requires an explicit scope for each cost center. The editor supports preset budget targets and custom tag budgets. When a hand-written configuration uses settings Studio cannot preserve, import reports the unsupported setting.

Deleting an environment or project updates Cost Center filters while preserving the remaining selections. If the last selected value disappears, Studio keeps that selection pending review rather than expanding the Cost Center to all resources. Governance shows **Selection needs review** and an inline message beside the affected Cost Center. Use **Edit** to choose a replacement, or explicitly select **All** / **Not apply** to remove the restriction. The design stays editable, including after reopening a saved design; generation and download remain blocked until invalid references are resolved.

Regional DR reuses the Home stack's compartments, IAM and governance. In **Foundations → Deployment**, choose Home and DR regions in the same realm; the Primary assigns each linked Secondary its recovery region (input 3). The three region selectors are read-only in a linked Secondary. An independent Secondary can select its own region. Review's deployment steps explain the Home prerequisites: select the Secondary region in the Primary configuration to grant DR Object Storage access to its encryption keys, deploy Primary first, then supply its dependency outputs to a separate DR stack/state. Regional downloads exclude IAM, governance, Cloud Guard and Security Zones and retain regional security and observability resources. Diagram export is available only in **Review**.

For linked DR designs, the `.drawio` download contains separate **DR** and **Primary** pages. Both pages use the full static routing view, independently of live diagram layer choices, with newly generated Home resources and routes. The Home design must still be available in browser storage. Standalone DR designs export only their DR diagram.

Review uses the shared regional deployment sequence, including Home dependencies and applicable connectivity prerequisites. Linked DR designs link directly to the Primary configuration’s Review. Phase file lists use the current Blueprint Factory preview, including extension files, before a ZIP download; prior-model previews are not used. Hub C retains its backend network alternative for phase 2.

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

In **Foundations**, the initial diagram shows each environment and its base compartments. Open **IAM** to see both identity domains and their groups. **Security** shows Cloud Guard and Vulnerability Scanning (VSS) according to the design, along with the compartments covered by each configured Security Zone recipe. Identity domains and groups are hidden in **Security**, **Governance**, **Observability**, **Hub Network**, **Projects** and **Platforms**. Open **Review** to see them in the complete design. Expand **Governance** to review tag and budget scope across compartments. Its diagram hides security services and Security Zone shields. Its summary also lists the dedicated audit log bucket for the current region when the preview is ready. Expand **Observability** to see VCN flow logs, notification topics, event rules and alarms in their owning compartments. Both the Governance and Observability diagrams omit network topology and resources such as VCNs, subnets and gateways. Collapse the section to return to the Foundation diagram.

Open **Deployment** for a single diagram of the compartments, identity domains and groups, security services, governance resources and observability resources configured in the preceding Foundations sections. It groups identity domains and IAM groups under the tenancy Home region and shows Cloud Guard and Security Zones under Primary. When Home and Primary coincide, they share one region in the diagram. In a Secondary configuration, the diagram shows recovery resources only. Home and Primary retain their region labels. If Home and Secondary share a region, its frame shows only Secondary resources.

At either CIS level, the Primary deployment includes the audit log bucket and its Service Connector. They appear in **Observability** and in the Primary region of the **Deployment** diagram. In Secondary, the only audit resource shown is the regional bucket. At CIS Level 2, the bucket uses a customer-managed OCI Vault encryption key.

The **Hub Network**, **Projects** and **Platforms** diagrams show the network firewalls and hub OCI Bastion configured for the design. They omit Cloud Guard, vaults, VSS and Security Zone recipes and shields. Use **Security** to review these services or **Review** for the complete design. In diagram-only view, Studio can show route tables, example endpoints and packet paths for supported traffic flows.

The [diagram design rules](DIAGRAM-DESIGN.md) define composition, readable sizing, colors, resource ownership and routing consistency. Studio's test suite checks those rules across representative configurations and visible layers.

Generated event rules appear in **Events** and monitoring alarms in **Alarms**. Each box lists resources in its own compartment in Observability, Deployment, Review and the exported diagram. Every diagram in Foundations automatically fits the available space. Drag to pan. Zoom controls and the minimap are available in Deployment and from Hub Network onward. Vaults, vulnerability scanning recipes, notifications, VCN flow log groups and Security Zone recipes are also listed inside their owning compartments. Security Zone shields and recipes first appear in the Security diagram. Their names and compartment references come from the selected final Blueprint Factory outputs, including CIS and DR filtering. Adding or renaming resources in those generated collections updates the diagram automatically. The website and Draw.io export use the same measured resource blocks, icons and line wrapping.

Select **Show network flows** in Network or Review to trace the complete path, including any project or platform networks on that path. Closing the flow view in Network returns to the hub topology. Route tables and their subnet, gateway, VCN-ingress and DRG-attachment associations come from the evaluated Blueprint Factory network configuration. DRG import distributions provide expected route advertisements; remote prefixes come from the supplied peer CIDRs. These are configuration previews, not live learned routes. Designs without Projects VCNs can use **Show routing tables** without selecting a packet flow.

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
| Environments | Environment networks, projects, and optional OCI Security Zones for separate deployment |
| Platforms | Environment OKE (`oke_simple`), Custom, EXACC, and EXACS platforms; shared Custom, EXACC, and EXACS platforms. Choose a type from each panel's dropdown. |
| Exadata fields | Shared, hybrid, and dedicated EXACC/EXACS selections map to UC1, UC2, and UC3; EXACC stays networkless, while EXACS creates networks where AVMC/VMCs are placed. |
| Hybrid connectivity | BGP/static VPNs with two tunnels, private provider FastConnect circuits, custom attachment routing, and inline VPN/BGP keys |
| Outputs | Generated deployment ZIP, `config.jsonnet`, live diagram, and Draw.io export |
| Deployment scope | Complete or regional DR using the standard wizard |
| Remote peering | Multiple RPC acceptor/requester connections; same tenancy for regional DR, same or cross tenancy for complete deployments |

Hub A, B, and C use the final `network.json`; managed firewall and NLB route targets resolve by resource key. Both phases use the same security and observability files. Flow logs start with the network. Hub C still requires real third-party firewall backend targets in place of the generated external placeholders; see the [Hub C backend contract](../oci-hub-models/hub_c/readme.md#backend-targets).

Studio intentionally does not replace the Landing Zone framework contract. A resource, topology, or behavior not supported by the generator must be handled as a separate manual post-deployment activity, with customer ownership for lifecycle, drift, and compliance review.

&nbsp;

## 4. Review and deployment

The Studio download is a deployment input, not an automatic deployment. The ZIP contains the design configuration, generated JSON artifacts and a `README.txt` with the matching deployment file lists. Review it in your normal architecture, network, security, and change-management processes. The design source `config.jsonnet`, README and diagram exports are not Terraform deployment inputs.

Before deployment:

- Confirm region, realm, environment names, CIDRs, connectivity assumptions, and workload placement.
- Confirm CIDRs do not overlap with OCI, on-premises, or other-cloud networks that require routed connectivity.
- Review IAM, compartment, security, governance, and observability outputs.
- Resolve every generated placeholder and use the security and observability files for the selected CIS level.
- Store source configuration and generated artifacts in a private, organization-controlled location.

Use OCI Resource Manager with the generated files in a private Object Storage bucket controlled by your organization. Terraform CLI and customer-controlled CI/CD remain alternatives over the same deployment phases.

Review and the ZIP README number the steps consecutively for each design. The full sequence is:

1. **Prepare the files.** Unzip, review placeholders and upload the JSON files listed for the base deployment to your private bucket. Complete any Home or RPC acceptor prerequisites first.
2. **Create and apply the stack.** Studio's **Deploy to OCI** link opens Create Stack with Orchestrator **v2.4.1** and `configuration_source = "ocibucket"` prefilled. Select `rms-facade` as the working directory and enter `oci_configuration_bucket`. Set `oci_configuration_objects` to the first file list in Review. A package that can be deployed in one apply lists its final files here. A staged package lists the files needed to create prerequisites first. Set any applicable runtime dependency/output variables before creating the stack. Create without applying, then plan, review and apply.
3. **Update and apply phase 2 if Review lists it.** After phase 1 succeeds, edit the same stack's variables. Replace `oci_configuration_objects` with the listed phase 2 files, which retain the core controls and add dependent workload files. For Hub C, prepare the third-party firewalls first and upload the edited `network_backends.json`; use it instead of `network.json` for phase 2 and subsequent updates. Save the variables, then plan, review and apply in the same stack/state.
4. **Deploy optional environment Security Zones.** Complete designs with selected zones produce `security_zones_environment_cis1.json` or `security_zones_environment_cis2.json`. Enable `save_output` on the Home stack. After its apply succeeds, deploy the environment file as the sole configuration input in a separate stack and state, using `compartments_output.json` from Home as a dependency. Check the recipe and zone compartment OCIDs in the plan. Review numbers this step 3 for single-phase deployments and 4 for two-phase deployments. See the [Security Zones add-on guide](../oci-security-zones/README.md#4-configuration-and-deployment).
5. **Complete external setup, when applicable.** Finish the selected router/provider or platform work described in the guide. Instructions appear only for options in that design.

For DR, complete Home first with matching compartments and IAM, and set `save_output = true` on Home. Copy **both** `compartments_output.json` and `network_output.json` from its successful deployment to the private DR bucket and list both in `oci_dependency_objects` on the separate DR stack. Keep these runtime dependencies separate from configuration inputs; they are not included in the Studio ZIP. For CIS2, select the DR region in Home to prepare its Object Storage key grant.

The CLI alternative uses the same pinned `rms-facade`: set `configuration_source = "file"` and supply absolute paths in `local_config_file_paths`, with runtime dependencies in `local_dependency_file_paths` when required. Supply the tenancy and region, initialize, save and review a plan, then apply that plan. For a staged deployment, retain the same state when moving to phase 2. Review and the ZIP README include this sequence for customer-controlled CI/CD as well.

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
| [OCI Bastion access](../oci-bastion/README.md) | Enable optional Bastion access in **Hub Network → OCI Bastion**, then follow the dynamic-session and macOS/Windows operator guides. |
| [Workload Extensions](../../workload-extensions/readme.md) | Published workload-extension entry point. |

#### License

Copyright (c) 2026 Oracle and/or its affiliates.

Licensed under the Universal Permissive License (UPL), Version 1.0.

See [LICENSE](../../LICENSE.txt) for more details.
