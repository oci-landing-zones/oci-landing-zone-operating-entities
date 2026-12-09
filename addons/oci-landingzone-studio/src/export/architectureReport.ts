import { deploymentStages } from '../generator/outputNames';
import type { DiagramModel, LzModel } from '../model/types';
import {
  completionNetwork, deploymentHandover, deploymentPrerequisites, deploymentSettings,
  environmentSecurityZonesSteps, HUB_C_BACKEND_STEPS, ORCHESTRATOR_VERSION,
} from '../services/deployment';
import { getHubKind } from '../services/hubKinds';
import { buildConfig } from '../services/lzConfig';
import { pdfDiagramContext, type PdfDiagramContext } from './architecturePdfDiagrams';

export const TEMPLATE_VERSION = '2.0';

type Row = [string, string];
export interface ReportTable {
  title: string;
  columns: Row;
  rows: Row[];
}

export interface ReportSection {
  title: string;
  overview: string;
  figure?: { kind: 'functional' | 'compartments' | 'network'; caption: string };
  tables: ReportTable[];
}

export interface ArchitectureReport {
  name: string;
  metadata: string;
  generatedAt: Date;
  context: PdfDiagramContext;
  diagram: DiagramModel;
  sections: ReportSection[];
}

const map = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

export function architectureReport(
  name: string, model: LzModel, diagram: DiagramModel, artifacts: Record<string, string>, generatedAt = new Date(),
): ArchitectureReport {
  const { foundation, network } = model;
  const regional = foundation.stackScope === 'regional';
  const hub = getHubKind(network.hubKind);
  const config = buildConfig(model);
  const files = Object.keys(artifacts);
  const stages = deploymentStages(files, completionNetwork(config));
  const governance = map(JSON.parse(artifacts['governance.json'] ?? '{}'));
  const byId = new Map(diagram.nodes.map((node) => [node.id, node]));
  const label = (id?: string) => (id && byId.get(id)?.label.split('\n')[0]) || '';
  const date = new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(generatedAt);
  const scope = regional ? 'Regional disaster recovery (DR)' : 'Complete (Home region)';
  const buildings: Row[] = [];
  for (const [env, placement] of Object.entries(config.environments)) {
    const projects = Object.keys(placement.projects);
    const platforms = Object.entries(placement.platforms).map(([key, p]) => `${key} (${p.extension?.type ?? 'custom'})`);
    const selections = [
      ...(projects.length ? [`Projects: ${projects.join(', ')}`] : []),
      ...(platforms.length ? [`Platforms: ${platforms.join(', ')}`] : []),
    ];
    buildings.push([env, selections.join('  ·  ') || 'Environment only']);
  }
  for (const [key, platform] of Object.entries(config.shared_platforms)) buildings.push(['Shared platform', `${key} (${platform.extension?.type ?? 'custom'})`]);
  if (!buildings.length) buildings.push(['Shared foundation', 'Hub and shared services']);

  const controls: Row[] = [];
  if (files.includes('iam.json')) controls.push(['Identity and access', 'IAM and compartment configuration included.']);
  if (files.includes('governance.json')) {
    const budgetCount = Object.keys(map(map(governance.budgets_configuration).budgets)).length;
    controls.push(['Governance', `Budgets: ${budgetCount}. See governance.json for the configured controls.`]);
  }
  if (!regional && config.security_targets.length) controls.push(['Environment Security Zones', config.security_targets.join(', ')]);
  const groups = new Map<string, string[]>();
  for (const node of diagram.nodes.filter(n => n.kind === 'resourcegroup')) {
    const owner = label(node.parentId);
    const names = groups.get(owner) ?? [];
    names.push(node.label.replaceAll('\n', ' '));
    groups.set(owner, names);
  }
  const resources: Row[] = Array.from(groups, ([owner, names]) => [owner, names.join(', ')]);
  const compartments: Row[] = diagram.nodes.filter((node) => ['landingzone', 'compartment', 'project'].includes(node.kind))
    .map((node) => [node.label.replaceAll('\n', ' '), label(node.parentId) || 'Tenancy root']);

  const addresses: Row[] = [];
  for (const vcn of diagram.nodes.filter((node) => node.kind === 'vcn')) {
    const [vcnName, ...vcnDetails] = vcn.label.split('\n');
    addresses.push([`VCN · ${vcnName}`, vcnDetails.join(' · ') || label(vcn.parentId)]);
    for (const subnet of diagram.nodes.filter((node) => node.kind === 'subnet' && node.parentId === vcn.id)) {
      const [subnetName, ...details] = subnet.label.split('\n');
      addresses.push([subnetName, details.join(' · ')]);
    }
  }
  const connections: Row[] = [
    ...Object.keys(model.hybridConnectivity?.ipsecs ?? {}).map((key): Row => ['Site-to-Site VPN', key]),
    ...Object.entries(model.hybridConnectivity?.fast_connect_virtual_circuits ?? {})
      .filter(([, circuit]) => circuit.provision_fc_virtual_circuit !== false).map(([key]): Row => ['FastConnect', key]),
    ...(model.remotePeeringConnections ?? []).map((peer): Row => ['Remote peering', `${peer.name} (${peer.role}, ${peer.peerRegionName})`]),
  ];
  const tasks = (notes: string[]): Row[] => notes.map((note, i) => [String(i + 1).padStart(2, '0'), note.replaceAll('`', '')]);
  const runtime: ReportTable[] = [
    { title: 'Prerequisites', columns: ['Step', 'Action'], rows: tasks([...deploymentPrerequisites(config), ...deploymentSettings(config)]) },
    { title: 'Deployment sequence', columns: ['Stage', 'Configuration files'], rows: [[stages[0].title, stages[0].files.join(', ')]] },
  ];
  if (stages[0].files.join() !== stages[1].files.join()) runtime[1].rows.push([stages[1].title, stages[1].files.join(', ')]);
  if (network.hubKind === 'hub_c') runtime.push({ title: 'Firewall backends', columns: ['Step', 'Action'], rows: tasks(HUB_C_BACKEND_STEPS) });
  runtime.push({ title: 'Environment Security Zones', columns: ['Step', 'Action'], rows: tasks(environmentSecurityZonesSteps(config, files)) },
    { title: 'Handover', columns: ['Step', 'Action'], rows: tasks(deploymentHandover(config)) });
  return {
    name, generatedAt, metadata: `One-OE template v${TEMPLATE_VERSION} | ${date}`, diagram, context: pdfDiagramContext(model),
    sections: [
      { title: 'Functional View', overview: `The ${regional ? 'regional disaster recovery deployment' : 'Home deployment'} uses ${hub?.label ?? network.hubKind} in ${foundation.region} with the CIS Level ${foundation.cisLevel} baseline.`,
        figure: { kind: 'functional', caption: 'Figure 1. Functional architecture of the selected landing zone.' },
        tables: [
          { title: 'Configuration overview', columns: ['Setting', 'Selection'], rows: [
            ['Deployment', scope], ['Region', foundation.region], ['Realm', foundation.realm.toUpperCase()],
            ...(foundation.homeRegion && regional ? [['Home region', foundation.homeRegion] as Row] : []),
            ...(foundation.drRegion && !regional ? [['Planned DR region', foundation.drRegion] as Row] : []),
            ['Network hub', hub?.label ?? network.hubKind], ['Security baseline', `CIS Level ${foundation.cisLevel}`],
          ] },
          { title: 'Elements / Building Blocks', columns: ['Environment or placement', 'Projects and platforms'], rows: buildings },
        ] },
      { title: 'Security View', overview: regional
        ? 'This regional deployment reuses Home compartments, IAM, governance, Cloud Guard and Security Zones. The hierarchy shows where the regional resources belong.'
        : 'Compartments define the boundaries for shared services and workloads. The controls below come from the configuration prepared for this design.',
        figure: { kind: 'compartments', caption: 'Figure 2. Compartment hierarchy and workload placement.' },
        tables: [
          { title: 'Compartment hierarchy', columns: ['Compartment', 'Parent'], rows: compartments },
          { title: 'Posture management and governance', columns: ['Control', 'Configuration'], rows: controls },
          { title: 'Security and observability resources', columns: ['Placement', 'Resource group'], rows: resources },
        ] },
      { title: 'Network View', overview: hub?.description ?? 'Network structure and address ranges for this design.',
        figure: { kind: 'network', caption: 'Figure 3. Network topology of the selected hub and its connections.' },
        tables: [
          { title: 'Network address inventory', columns: ['VCN / subnet', 'Address range or placement'], rows: addresses },
          { title: 'Hybrid connectivity and peering', columns: ['Connection', 'Selection'], rows: connections },
        ] },
      { title: 'Operational View', overview: `Deploy the generated files with OCI Resource Manager and Landing Zone Orchestrator ${ORCHESTRATOR_VERSION}. Review the Terraform plan before applying the configuration.`, tables: runtime },
    ],
  };
}
