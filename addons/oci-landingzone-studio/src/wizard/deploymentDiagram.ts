import { buildGraph } from '../diagram/buildGraph';
import { withTenancyDomains } from '../diagram/identityDomains';
import type { DiagramModel, DiagramNode, LzModel } from '../model/types';
import type { DiagramPreview } from '../services/diagramPreview.worker';
import type { GeneratedResourceInventory, ResourceKind } from '../services/generatedResources';
import { WIZARD_STEP } from './wizardSteps';

export interface DeploymentDiagramSource {
  model: LzModel;
  preview: DiagramPreview;
}

interface DeploymentDiagramInput {
  secondaryOnly?: boolean;
  homeRegion: string;
  primaryRegion: string;
  secondaryRegion?: string;
  shortNames?: { home: string; primary: string; secondary: string };
  primary?: DeploymentDiagramSource;
  secondary?: DeploymentDiagramSource;
}

type Role = 'Home' | 'Primary' | 'Secondary';
type Group = GeneratedResourceInventory['groups'][number];
interface Region {
  name: string;
  roles: Role[];
  missing: Role[];
  shortNames: Partial<Record<Role, string>>;
  sources: Partial<Record<Role, DeploymentDiagramSource>>;
}

const homeKinds = new Set<ResourceKind>(['identitydomain', 'iampolicies', 'requiredtags', 'budgets']);

function collectRegions(input: DeploymentDiagramInput) {
  const regions = new Map<string, Region>();
  function add(role: Role, name: string, shortName?: string, source?: DeploymentDiagramSource) {
    const key = name || role;
    const region = regions.get(key) ?? { name, roles: [], missing: [], shortNames: {}, sources: {} } satisfies Region;
    region.roles.push(role);
    if (name && shortName) region.shortNames[role] = shortName;
    if (name && (!input.secondaryOnly || role === 'Secondary')) {
      if (source) region.sources[role] = source;
      else region.missing.push(role);
    }
    regions.set(key, region);
  }
  add('Home', input.homeRegion, input.shortNames?.home, input.primary);
  add('Primary', input.primaryRegion, input.shortNames?.primary, input.primary);
  if (input.secondaryRegion !== undefined) add('Secondary', input.secondaryRegion, input.shortNames?.secondary, input.secondary);
  return [...regions.values()];
}

function groupsForRole(source: DeploymentDiagramSource, role: Role): Group[] {
  const inventory = role === 'Home' ? withTenancyDomains(source.preview.inventory) : source.preview.inventory;
  const archive = inventory.auditArchive ?? [];
  const auditKeys = new Set(archive.filter((group) => group.kind === 'auditbucket').flatMap((group) => group.items.map((item) => item.kmsKey)));
  const groups = [...inventory.groups, ...archive, ...(inventory.deploymentDetails ?? [])];
  return groups.flatMap((group) => {
    if (group.kind === 'bastion') return [];
    if (group.kind === 'cloudguard' || group.kind === 'securityrecipes') return role === 'Primary' ? [group] : [];
    if (group.kind === 'vaultkeys') {
      const items = group.items.filter((item) => auditKeys.has(item.key));
      return role !== 'Home' && items.length ? [{ ...group, items }] : [];
    }
    if (group.kind === 'events') {
      const items = group.items.filter((item) => Boolean(item.homeRegion) === (role === 'Home'));
      return items.length ? [{ ...group, items }] : [];
    }
    return homeKinds.has(group.kind) === (role === 'Home') ? [group] : [];
  });
}

function drawRegion(region: Region, index: number) {
  const id = 'deployment-region-' + index;
  const compartments = new Map<string, GeneratedResourceInventory['compartments'][number]>();
  const groups = new Map<string, Group>();
  for (const role of region.roles) {
    const source = region.sources[role];
    if (!source) continue;
    for (const compartment of source.preview.inventory.compartments) compartments.set(compartment.key, compartment);
    for (const group of groupsForRole(source, role)) {
      const previous = groups.get(group.id);
      if (!previous) groups.set(group.id, { ...group, items: [...group.items] });
      else previous.items.push(...group.items.filter((item) => !previous.items.some((other) => other.key === item.key)));
    }
  }
  const source = region.sources.Primary ?? region.sources.Secondary ?? region.sources.Home;
  const nodes: DiagramNode[] = [];
  let width = 300, height = 24;
  if (source) {
    // Foundation's topology phase contains only its base compartments. The inventory supplies
    // all earlier services and materializes any additional ancestors needed by their owners.
    const graph = buildGraph(source.model, 1, {
      wizardStep: WIZARD_STEP.observability, showSecurityZones: Boolean(region.sources.Primary),
    }, { deploymentHeaders: true }, [], { compartments: [...compartments.values()], groups: [...groups.values()] });
    const tenancy = graph.nodes.find((node) => node.kind === 'tenancy')!;
    width = tenancy.width;
    height = tenancy.height;
    for (const node of graph.nodes) {
      if (node.kind === 'region' || node.kind === 'tenancy') continue;
      nodes.push({ ...node, id: id + '/' + node.id,
        parentId: node.parentId === tenancy.id ? id : id + '/' + node.parentId });
    }
  }
  const codes = region.roles.map((role) => region.shortNames[role]);
  const sharedCode = codes[0] && codes.every((code) => code === codes[0]) ? codes[0] : undefined;
  const lines = [region.name ? 'OCI Region · ' + region.name : 'OCI Region'];
  const primaryRoles = region.roles.filter((role) => role !== 'Secondary');
  if (primaryRoles.length === 2 && region.shortNames.Home === region.shortNames.Primary) {
    lines.push('Home + Primary · Stack 1');
  } else {
    for (const role of primaryRoles) {
      const code = region.shortNames[role];
      lines.push(role + ' · Stack 1' + (!sharedCode && code ? ' · ' + code : ''));
    }
  }
  if (region.roles.includes('Secondary')) {
    const code = region.shortNames.Secondary;
    lines.push('Secondary · Stack 2' + (!sharedCode && code ? ' · ' + code : ''));
  }
  if (sharedCode) lines.push('Short name · ' + sharedCode);
  if (!region.name) lines.push('Select a region');
  if (region.missing.length) lines.push(region.missing.join(' + ') + ' preview unavailable');
  return { id, nodes, width, height, lines };
}

/** One physical region per frame. Repeated compartments provide ownership context for regional services. */
export function buildDeploymentDiagram(input: DeploymentDiagramInput): DiagramModel {
  const frames = collectRegions(input).map(drawRegion);
  const gap = 24;
  const top = 32;
  const nodes: DiagramNode[] = [];
  let x = gap, height = 0;
  for (const frame of frames) {
    const [title, ...details] = frame.lines;
    const headerHeight = 24 + 18 * details.length + 14;
    const width = Math.max(frame.width, title.length * 12 + 24, ...details.map((line) => line.length * 9 + 24));
    const frameHeight = frame.height + headerHeight;
    nodes.push({ id: frame.id, kind: 'region', parentId: 'deployment-tenancy', label: frame.lines.join('\n'),
      x, y: top, width, height: frameHeight });
    for (const node of frame.nodes) {
      nodes.push(node.parentId === frame.id ? { ...node, y: node.y + headerHeight } : node);
    }
    x += width + gap;
    height = Math.max(height, frameHeight);
  }
  nodes.unshift({ id: 'deployment-tenancy', kind: 'tenancy', label: 'OCI Tenancy',
    x: 0, y: 0, width: x, height: top + height + gap });
  return { nodes, edges: [] };
}
