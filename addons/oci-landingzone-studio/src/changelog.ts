/**
 * changelog.ts — release history for OCI Landing Zone Studio.
 *
 * Single source of truth for the app version: the newest entry (first in the
 * list) is the current release, and package.json must carry the same version
 * (enforced by changelog.test.ts). To ship a release, add an entry at the top
 * and bump package.json to match.
 *
 * Versioning follows semver while Studio is pre-1.0: minor for new features,
 * patch for fixes, docs and dependency updates.
 */

export type ChangeKind = 'added' | 'changed' | 'fixed' | 'security' | 'docs';

export interface ChangelogChange {
  kind: ChangeKind;
  text: string;
}

export interface ChangelogEntry {
  /** Semver, without a leading "v". */
  version: string;
  /** Release date, ISO yyyy-mm-dd. */
  date: string;
  /** One-line headline for the release. */
  title: string;
  /** Pull requests in github.com/oci-landing-zones/oci-landing-zone-operating-entities. */
  prs?: number[];
  changes: ChangelogChange[];
}

export const REPO_URL = 'https://github.com/oci-landing-zones/oci-landing-zone-operating-entities';

export const CHANGE_KIND_LABEL: Record<ChangeKind, string> = {
  added: 'Added',
  changed: 'Changed',
  fixed: 'Fixed',
  security: 'Security',
  docs: 'Docs',
};

/** Newest first. */
export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '0.7.0',
    date: '2026-12-02',
    title: 'IAM, Security, Governance and Observability in Foundations',
    changes: [
      { kind: 'added', text: 'Each saved card and the wizard title identify the design as Primary deployment or Secondary deployment. The dashboard groups each Primary with its linked Secondary designs under a heading that follows the Primary name, such as Customer LZ deployments. Renaming a Primary also updates the names of its linked Secondaries using the DR suffix. Open a saved Secondary from its card. Selecting its region again reopens the same design, and assigning a first region to a Secondary draft preserves its edits. Each Primary starts a new row on the left. Secondary cards appear on the right, or below their Primary in a narrow view. Standalone designs appear separately, and Secondary cards remain accessible when their linked Primary is unavailable. Select the name to rename the design, then press Enter to save or Escape to cancel.' },
      { kind: 'changed', text: 'The wizard has five steps: Foundations, Hub Network, Projects, Platforms and Review. Primary configurations show Foundation, IAM, Security, Governance, Observability and Deployment. Linked and standalone Secondary configurations show Foundation, Observability and Deployment. In a standalone Secondary, open Foundation → Secondary settings to enter the existing identity domain name and configure regional Vulnerability Scanning. A linked Secondary inherits both settings from Primary. Regional notification recipients remain editable in Observability. Expand a section to open its controls and diagram. Collapse the section to return to the Foundation diagram. Foundations diagrams fit the view automatically and support panning. Deployment also includes zoom controls for inspecting resources across regions.' },
      { kind: 'added', text: 'In Governance, turn on the Enable FinOps tags switch to configure the six tags, assign an owner, map cost centers to business units and add tag-based budgets. The landing-zone compartment budget and its alerts are available even when FinOps tags are disabled. Review identifies resources without a cost center before you can download the deployment files. Each tag has an information button explaining its purpose and configuration. Inherited tag values are listed individually. Each business unit groups its cost center assignments with its edit and delete controls. Add new business units and cost centers below their respective lists, and see which resources each tag covers in the diagram. View FinOps tagging example opens the reference image separately.' },
      { kind: 'added', text: 'Select the CIS benchmark level in Foundations → Foundation → General. Foundations → Security shows Cloud Guard and Vulnerability Scanning in its summary. Expand the section to configure Security Zones. New Home designs enable only Recipe 01. Under Advanced, select individual environments for Recipe 02.' },
      { kind: 'added', text: 'Foundations opens with all sections collapsed and their summaries visible. IAM summarizes the common identity domain, groups and policies. Security summarizes Cloud Guard, Vulnerability Scanning, Security Zones and the audit bucket encryption vault created with CIS Level 2. Governance summarizes FinOps tags and budgets and names the dedicated audit log bucket for the current region. Governance flags budget alert recipients that need attention. Observability shows event rule and alarm counts and flags invalid notification recipients.' },
      { kind: 'fixed', text: 'Importing a configuration without cost governance preserves its empty budget selection when the design is saved, reopened and exported. When an older export includes FinOps settings without their enabled state, Studio asks whether to keep or disable FinOps tags.' },
      { kind: 'added', text: 'Foundations lets you select the tenancy Home region independently of Primary. The Deployment summary explains that Only Primary is the default and describes the role of Secondary when DR is configured. Choose Only Primary or select Primary + Secondary to create a linked recovery configuration. Select DR deployment in the Stack 2 row to create or reopen the recovery design for the selected region. Current deployment marks the configuration you are editing. Review identifies each region and the ZIP guide names the region for its stack. Open Foundation to edit the name and realm under General and manage environments. Open Deployment to configure regions and the Primary or Secondary stack. The linked Primary assigns the Secondary region (input 3), which is read-only in the Secondary configuration. In IAM, open Identity domains → Advanced to edit the common domain name and review the generated groups and policies. Linked DR designs inherit the domain name and environments from Home.' },
      { kind: 'changed', text: 'In Hub Network, you can remove or restore the monitoring, management and DNS subnets independently in hubs A, B, C and E. Configure OCI Bastion in Hub Network alongside its required management subnet.' },
      { kind: 'fixed', text: 'Saved designs and Review show the same Observability notification email errors before downloading deployment files.' },
      { kind: 'changed', text: 'Notification recipients are now configured in Foundations → Observability, with a shared email list or separate recipients for each topic.' },
      { kind: 'changed', text: 'Review shows a second deployment phase only when the design requires it. Review and the ZIP guide list the separate environment Security Zones stack as step 3, or step 4 for two-phase deployments.' },
      { kind: 'added', text: 'At CIS Levels 1 and 2, the Observability and Deployment diagrams show the audit log bucket and Service Connector in Primary, and only the regional audit bucket in Secondary. At Level 2 the bucket uses a customer-managed OCI Vault key.' },
      { kind: 'added', text: 'In a Secondary configuration, the Deployment diagram shows only its recovery resources and labels the Home and Primary regions. In a Primary configuration, it brings together the resources configured across Foundations and identifies the tenancy Home, Primary and optional Secondary regions. The Deployment summary lists Primary separately when it differs from Home and shows the short name below each region. The table below the configuration count shows where each ORM stack runs and what it deploys. The diagram labels Home and Primary as Stack 1 and Secondary as Stack 2. Roles that share a region appear in one frame. A planned Secondary shows its resources once its linked preview is available. IAM appears in Home. Cloud Guard and Security Zones appear in Primary.' },
      { kind: 'changed', text: 'Governance opens with the entire diagram centered, including when FinOps tags are enabled. Observability also opens with the entire diagram in view.' },
      { kind: 'fixed', text: 'When an incomplete CIDR blocks diagram export, Review identifies the field and the tab where you can complete it.' },
      { kind: 'changed', text: 'Observability, Deployment and Review show separate Events and Alarms boxes in each owning compartment. The security compartment lists resources on the left and alarms in a wider column on the right, including in the diagram export.' },
      { kind: 'changed', text: 'Use Show network flows in Network or Review to trace the complete path across hubs, spokes and platforms. Closing flows in Network restores the hub view.' },
      { kind: 'changed', text: 'Hub Network, Projects and Platforms show configured network firewalls and hub OCI Bastion. These diagrams omit Cloud Guard, vaults, VSS and Security Zone recipes and shields. Governance also hides security services and Security Zone shields. Governance and Observability omit network topology and resources such as VCNs, subnets and gateways. Observability shows flow logs, notification topics, event rules and alarms.' },
      { kind: 'changed', text: 'IAM group icons line up in rows of up to four in the diagram and Draw.io export.' },
      { kind: 'changed', text: 'The Foundation diagram shows each environment’s compartments in the order Network, Security, Platform and Projects. Each green environment shows its yellow Platform compartment below Network and Security throughout the wizard. IAM, Deployment and Review show the identity domains and their groups. Security, Governance, Observability, Hub Network, Projects and Platforms hide them. The Security diagram shows Cloud Guard, Vulnerability Scanning (VSS) and the compartment scope of each Security Zone recipe according to the design.' },
    ],
  },
  {
    version: '0.6.2',
    date: '2026-11-13',
    title: 'OCI Bastion and DRG attachment drift fix',
    prs: [216, 274],
    changes: [
      { kind: 'added', text: 'Configure OCI Bastion in Foundation, include it in deployment files, and preview Bastion access paths from the operator workstation in the network diagram.' },
      { kind: 'fixed', text: 'Generated network configurations no longer cause recurring DRG attachment-type drift on re-apply: attachments matched by ID omit the attachment type.' },
    ],
  },
  {
    version: '0.6.1',
    date: '2026-11-10',
    title: 'OKE spoke NAT defaults follow the hub model',
    prs: [273],
    changes: [
      { kind: 'fixed', text: 'OKE extension spoke NAT defaults are derived from the selected hub and apply only to Hub E.' },
    ],
  },
  {
    version: '0.6.0',
    date: '2026-11-09',
    title: 'OKE 0.3.0, Orchestrator v2.4.1 and smoother DR deployment',
    prs: [265, 262],
    changes: [
      { kind: 'added', text: 'Independent OKE clusters in selected environments, with connectivity-aware previews that check worker and pod reachability over hybrid flows.' },
      { kind: 'added', text: 'Kubernetes versions can be entered as free text.' },
      { kind: 'changed', text: 'Adopts the consolidated CIS OKE v0.3.0 contract and Orchestrator v2.4.1.' },
      { kind: 'changed', text: 'Streamlined DR deployment guidance and diagram exports for linked Home and DR designs, with one consistent deployment guide layout.' },
      { kind: 'changed', text: 'OKE uses the shared VCN editor with profile-owned subnets.' },
      { kind: 'fixed', text: 'OKE placement and connectivity previews corrected; invalid peer CIDRs stay editable after connectivity changes.' },
    ],
  },
  {
    version: '0.5.1',
    date: '2026-11-05',
    title: 'FastConnect BGP mapping fix',
    prs: [268],
    changes: [
      { kind: 'fixed', text: 'The option to add a BGP mapping is offered only for FastConnect circuits that do not have one yet.' },
    ],
  },
  {
    version: '0.5.0',
    date: '2026-11-03',
    title: 'Site-to-Site VPN, private FastConnect and cleaner diagrams',
    prs: [266],
    changes: [
      { kind: 'added', text: 'Hybrid connectivity: Site-to-Site VPN and private FastConnect, with region- and realm-aware service choices, custom attachment routing and customer guidance.' },
      { kind: 'added', text: 'Pre-shared keys are kept for the session only and never saved.' },
      { kind: 'added', text: 'Clickable route-table dots pulse to show they can be opened, respecting reduced-motion settings.' },
      { kind: 'changed', text: 'Diagram layout: VCNs and subnets centred, a compact DRG beneath the hub, and tidier route-table placement that stays put between Endpoint and Flow views.' },
      { kind: 'changed', text: 'Flow labels use environment names instead of "Spoke".' },
      { kind: 'fixed', text: 'Adding OKE keeps the hub load balancer and ingress flow choices.' },
    ],
  },
  {
    version: '0.4.1',
    date: '2026-10-28',
    title: 'Hide flows hides everything',
    prs: [263],
    changes: [
      { kind: 'fixed', text: 'Hide flows now also hides route tables and active traces. Picked flows come back when you choose Show flows again.' },
    ],
  },
  {
    version: '0.4.0',
    date: '2026-10-26',
    title: 'Regional disaster recovery and design import',
    prs: [261],
    changes: [
      { kind: 'added', text: 'Regional DR designs linked to a Home Region design, built with the standard wizard and kept in sync with its environments.' },
      { kind: 'added', text: 'Remote peering (RPC) deployment steps, per-region downloads and Home/DR comparison diagrams.' },
      { kind: 'added', text: 'Independent DR networks and cluster settings for EXACS, OCVS and OKE, including the Home IAM prerequisite and CIDR validation.' },
      { kind: 'added', text: 'Import an existing config.jsonnet, and add a description to each design.' },
      { kind: 'changed', text: 'Resource and routing diagrams are built from Blueprint Factory output and share geometry with Draw.io exports and flow playback.' },
      { kind: 'changed', text: 'Deployment options are labelled Home Region and DR throughout Foundation, Review and RPC guidance.' },
      { kind: 'fixed', text: 'OKE networks no longer overlap when resizing Studio profiles.' },
      { kind: 'fixed', text: 'OKE omits redundant DRG routes when a default route exists.' },
    ],
  },
  {
    version: '0.3.1',
    date: '2026-10-20',
    title: 'License notice and hosted app link',
    prs: [256, 258],
    changes: [
      { kind: 'changed', text: 'The start-up disclaimer is replaced by a license notice on the dashboard.' },
      { kind: 'docs', text: 'The README links to the hosted Studio app.' },
    ],
  },
  {
    version: '0.3.0',
    date: '2026-10-16',
    title: 'Exadata platforms and notification routing',
    prs: [252],
    changes: [
      { kind: 'added', text: 'Exadata Cloud@Customer (EXACC) and Exadata Database Service (EXACS) platforms, available as shared or environment platforms.' },
      { kind: 'added', text: 'Exadata notifications routed by team and environment, with notification controls per topic.' },
      { kind: 'changed', text: 'One-OE CIDR defaults aligned with the framework; Exadata CIDRs are pinned.' },
      { kind: 'changed', text: 'Unified platform setup with configuration readiness checks; platform sections start collapsed.' },
      { kind: 'changed', text: 'Add-on renamed to oci-landingzone-studio.' },
      { kind: 'fixed', text: 'Observability notification emails must be valid addresses.' },
    ],
  },
  {
    version: '0.2.0',
    date: '2026-10-15',
    title: 'Traffic-flow tracing reworked',
    prs: [254],
    changes: [
      { kind: 'added', text: 'Trace traffic flows from the split view, with a flow picker, endpoint chips and a hop list that tags firewall inspection.' },
      { kind: 'added', text: 'Show all flows: every flow per environment, coloured by traffic type with a legend; click a path to focus it and open its route tables.' },
      { kind: 'changed', text: 'New flow overlay with parallel lanes for shared legs, direction chevrons and an animated packet.' },
      { kind: 'changed', text: 'Flow controls appear from step 3, where spoke endpoints first exist. Up to four flows are traced at once.' },
    ],
  },
  {
    version: '0.1.1',
    date: '2026-10-07',
    title: 'Dependency updates',
    prs: [249],
    changes: [
      { kind: 'security', text: 'Updated vulnerable dependencies.' },
    ],
  },
  {
    version: '0.1.0',
    date: '2026-09-18',
    title: 'First release',
    prs: [244, 245],
    changes: [
      { kind: 'added', text: 'Guided wizard for One-OE designs: foundation, hub network (Hub A, B, C or E), environments and projects, platforms and review.' },
      { kind: 'added', text: 'Live architecture diagram with traffic-flow tracing.' },
      { kind: 'added', text: 'OKE, OCVS and custom platforms.' },
      { kind: 'added', text: 'The official Jsonnet generator runs in the browser via WebAssembly, so the downloaded ZIP matches the command-line output.' },
      { kind: 'added', text: 'Hosted on GitHub Pages.' },
    ],
  },
];

export const CURRENT_VERSION = CHANGELOG[0].version;

/** "2026-10-28" → "28 Oct 2026", fixed to UTC so it never shifts a day. */
export function formatReleaseDate(isoDate: string): string {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
}
