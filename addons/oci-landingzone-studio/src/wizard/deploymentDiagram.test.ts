import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { setAssetLoader } from '../generator/jsonnetVm';
import { generatePreview } from '../generator/preview';
import { emptyLzModel } from '../model/defaults';
import { newPlatform } from '../services/platforms';
import type { DiagramModel, LzModel } from '../model/types';
import type { GeneratedResourceInventory, ResourceKind } from '../services/generatedResources';
import { buildDeploymentDiagram, type DeploymentDiagramSource } from './deploymentDiagram';

async function snapshot(model: LzModel): Promise<DeploymentDiagramSource> {
  const output = await generatePreview(model);
  return { model, preview: { ...output, tables: [] } };
}

function serviceGroups(inventory: GeneratedResourceInventory) {
  const groups = new Map<string, GeneratedResourceInventory['groups'][number]>();
  for (const group of [...inventory.groups, ...(inventory.auditArchive ?? []), ...(inventory.deploymentDetails ?? [])]) {
    const existing = groups.get(group.id);
    if (existing) existing.items.push(...group.items);
    else groups.set(group.id, { ...group, items: [...group.items] });
  }
  return [...groups.values()];
}

const homeRegion = 'eu-madrid-1', primaryRegion = 'eu-frankfurt-1', secondaryRegion = 'eu-amsterdam-1';

function contents(diagram: DiagramModel, region: string) {
  const frame = diagram.nodes.find((node) => node.kind === 'region' && node.label.split('\n')[0] === 'OCI Region · ' + region)!;
  return diagram.nodes.filter((node) => node.id.startsWith(frame.id + '/'));
}

describe('Deployment diagram with Blueprint Factory snapshots', () => {
  let primary: DeploymentDiagramSource;
  let secondary: DeploymentDiagramSource;
  beforeAll(async () => {
    setAssetLoader(async () => ({ wasmBinary: readFileSync('3rd/go-jsonnet/libjsonnet.wasm') }));
    const model = emptyLzModel();
    model.foundation.tenancyHomeRegion = homeRegion;
    model.foundation.costGovernance!.tagsEnabled = true;
    primary = await snapshot(model);
    const dr = emptyLzModel();
    Object.assign(dr.foundation, { stackScope: 'regional', region: secondaryRegion,
      regionShortName: 'ams', homeRegion: primaryRegion, tenancyHomeRegion: homeRegion });
    secondary = await snapshot(dr);
  }, 30_000);

  it('projects every earlier service into its physical region with unique node IDs and a contained frame', () => {
    const diagram = buildDeploymentDiagram({ homeRegion, primaryRegion, secondaryRegion, primary, secondary });
    expect(diagram.nodes.filter((node) => node.kind === 'region').map((node) => node.label.split('\n')[1]))
      .toEqual(['Home · Stack 1', 'Primary · Stack 1', 'Secondary · Stack 2']);
    const home = contents(diagram, homeRegion), active = contents(diagram, primaryRegion), dr = contents(diagram, secondaryRegion);
    const homeOnly: ResourceKind[] = ['identitydomain', 'iampolicies', 'requiredtags', 'budgets'];
    for (const kind of homeOnly) {
      expect(home.some((node) => node.resourceKind === kind), kind).toBe(true);
      expect([...active, ...dr].some((node) => node.resourceKind === kind), kind).toBe(false);
    }
    for (const kind of ['cloudguard', 'securityrecipes']) {
      expect(active.some((node) => node.resourceKind === kind), kind).toBe(true);
      expect([...home, ...dr].some((node) => node.resourceKind === kind), kind).toBe(false);
    }
    expect(active.filter((node) => node.secure).map((node) => node.label)).toContain('cmp-landingzone');
    expect([...home, ...dr].some((node) => node.secure)).toBe(false);
    for (const [source, nodes] of [[primary, active], [secondary, dr]] as const) {
      const inventory = source.preview.inventory;
      const groups = serviceGroups(inventory);
      for (const group of groups.filter((g) => g.kind !== 'bastion' && !homeOnly.includes(g.kind))) {
        const items = group.items.filter((item) => !item.homeRegion);
        if (!items.length) continue;
        const card = nodes.find((node) => node.id.endsWith('/resource-' + group.id))!;
        expect(card?.resourceItems?.map((item) => item.key), group.id).toEqual(items.map((item) => item.key));
      }
    }
    const homeEvents = primary.preview.inventory.groups.filter((group) => group.kind === 'events')
      .flatMap((group) => group.items.filter((item) => item.homeRegion));
    expect(homeEvents.length).toBeGreaterThan(0);
    expect(home.filter((node) => node.resourceKind === 'events').flatMap((node) => node.resourceItems!.map((item) => item.key)).sort())
      .toEqual(homeEvents.map((item) => item.key).sort());
    expect(diagram.nodes.some((node) => node.kind === 'project' || node.resourceKind === 'bastion')).toBe(false);
    expect(diagram.nodes.every((node) => ['tenancy', 'region', 'landingzone', 'compartment', 'resourcegroup'].includes(node.kind))).toBe(true);
    expect(diagram.edges).toEqual([]);
    const byId = new Map(diagram.nodes.map((node) => [node.id, node]));
    expect(byId.size).toBe(diagram.nodes.length);
    for (const node of diagram.nodes.filter((node) => node.parentId)) {
      const parent = byId.get(node.parentId!)!;
      expect(node.x + node.width, node.id).toBeLessThanOrEqual(parent.width + 1);
      expect(node.y + node.height, node.id).toBeLessThanOrEqual(parent.height + 1);
    }
  });

  it.each([
    { sameRegion: true, expectedHome: ['cloudguard', 'events', 'iampolicies'] },
    { sameRegion: false, expectedHome: ['events', 'iampolicies'] },
  ])('aligns tenancy services above the landing zone and its own policies above the child compartments (shared region: $sameRegion)', ({ sameRegion, expectedHome }) => {
    const home = sameRegion ? primaryRegion : homeRegion;
    const diagram = buildDeploymentDiagram({ homeRegion: home, primaryRegion, primary });
    const expectedRows: [string, string[]][] = [[home, expectedHome]];
    if (!sameRegion) expectedRows.push([primaryRegion, ['cloudguard']]);
    for (const [region, expected] of expectedRows) {
      const frame = diagram.nodes.find((node) => node.kind === 'region' && node.label.split('\n')[0] === 'OCI Region · ' + region)!;
      const children = diagram.nodes.filter((node) => node.parentId === frame.id);
      const landingZone = children.find((node) => node.kind === 'landingzone')!;
      const tenancyRow = children.filter((node) => expected.includes(node.resourceKind ?? '')).sort((left, right) => left.x - right.x);
      expect(tenancyRow.map((node) => node.resourceKind)).toEqual(expected);
      for (const [index, node] of tenancyRow.entries()) {
        expect(node.y).toBe(tenancyRow[0].y);
        expect(node.y + node.height).toBeLessThan(landingZone.y);
        if (index) expect(node.x).toBeGreaterThan(tenancyRow[index - 1].x + tenancyRow[index - 1].width);
      }
      if (region === home) {
        const inside = diagram.nodes.filter((node) => node.parentId === landingZone.id);
        const policy = inside.find((node) => node.resourceKind === 'iampolicies')!;
        const compartments = inside.filter((node) => node.kind === 'compartment');
        expect(compartments.length).toBeGreaterThan(0);
        expect(policy.y + policy.height).toBeLessThan(Math.min(...compartments.map((node) => node.y)));
      }
    }
  });

  it('uses the standard OCI region label and preserves different short names in a shared region', () => {
    const result = buildDeploymentDiagram({ homeRegion: primaryRegion, primaryRegion, primary,
      shortNames: { home: 'fra', primary: 'fr2', secondary: '' } });
    expect(result.nodes.find((node) => node.kind === 'region')?.label).toBe('OCI Region · ' + primaryRegion + '\nHome · Stack 1 · fra\nPrimary · Stack 1 · fr2');
  });

  it('combines Home and Primary services once when both roles share a region', () => {
    const diagram = buildDeploymentDiagram({ homeRegion: primaryRegion, primaryRegion, primary });
    expect(diagram.nodes.filter((node) => node.kind === 'region').map((node) => node.label)).toEqual(['OCI Region · ' + primaryRegion + '\nHome + Primary · Stack 1']);
    const inventory = primary.preview.inventory;
    for (const group of serviceGroups(inventory).filter((g) => g.kind !== 'bastion')) {
      const cards = diagram.nodes.filter((node) => node.id.endsWith('/resource-' + group.id));
      expect(cards, group.id).toHaveLength(1);
      expect(cards[0].resourceItems!.map((item) => item.key).sort()).toEqual(group.items.map((item) => item.key).sort());
    }
    expect(diagram.nodes.filter((node) => node.resourceItems?.[0].name === 'Default')).toHaveLength(1);
  });

  it('places the VSS host target alongside the recipe in each generated region and omits disabled scanning', async () => {
    const diagram = buildDeploymentDiagram({ homeRegion, primaryRegion, secondaryRegion, primary, secondary });
    for (const [source, region] of [[primary, primaryRegion], [secondary, secondaryRegion]] as const) {
      const inventory = source.preview.inventory;
      const target = inventory.deploymentDetails!.find((group) => group.kind === 'scanning')!;
      const recipe = inventory.groups.find((group) => group.kind === 'scanning')!;
      expect(target.items.length).toBeGreaterThan(0);
      const cards = contents(diagram, region).filter((node) => node.resourceKind === 'scanning');
      expect(cards).toHaveLength(1);
      expect(cards[0].resourceItems?.map((item) => item.key)).toEqual([...recipe.items, ...target.items].map((item) => item.key));
    }
    const model = emptyLzModel();
    model.foundation.vulnerabilityScanningEnabled = false;
    const source = await snapshot(model);
    const disabled = buildDeploymentDiagram({ homeRegion, primaryRegion, primary: source });
    expect(disabled.nodes.some((node) => node.resourceKind === 'scanning')).toBe(false);
  }, 30_000);

  it('shows the key referenced by the audit bucket without introducing OKE cluster keys from Platforms', async () => {
    const model = emptyLzModel();
    model.platforms = [newPlatform('oke_simple', [], model.environments)];
    const source = await snapshot(model);
    const inventory = source.preview.inventory;
    const allKeys = inventory.deploymentDetails!.filter((group) => group.kind === 'vaultkeys').flatMap((group) => group.items);
    const auditKey = inventory.auditArchive!.find((group) => group.kind === 'auditbucket')!.items[0].kmsKey;
    expect(allKeys.some((item) => item.key !== auditKey)).toBe(true);
    const diagram = buildDeploymentDiagram({ homeRegion, primaryRegion, primary: source });
    const keys = contents(diagram, primaryRegion).filter((node) => node.resourceKind === 'vaultkeys')
      .flatMap((node) => node.resourceItems!.map((item) => item.key));
    expect(keys).toEqual([auditKey]);
  }, 30_000);

  it.each([homeRegion, primaryRegion, secondaryRegion])('shows only Secondary resources in a Secondary view with Home in %s', (home) => {
    const diagram = buildDeploymentDiagram({ secondaryOnly: true, homeRegion: home, primaryRegion, secondaryRegion, primary, secondary });
    expect(contents(diagram, primaryRegion)).toEqual([]);
    if (home !== secondaryRegion) expect(contents(diagram, home)).toEqual([]);
    const dr = contents(diagram, secondaryRegion);
    expect(dr.some((node) => node.resourceKind === 'auditbucket')).toBe(true);
    expect(dr.some((node) => node.resourceKind === 'identitydomain' || node.resourceKind === 'cloudguard' || node.secure)).toBe(false);
    expect(diagram.nodes.some((node) => node.label.includes('preview unavailable'))).toBe(false);
    expect(diagram.nodes.filter((node) => node.kind === 'region')).toHaveLength(new Set([home, primaryRegion, secondaryRegion]).size);
  });

  it('shows missing roles without duplicating a linked region or borrowing another stack’s inventory', () => {
    const shared = buildDeploymentDiagram({ homeRegion: secondaryRegion, primaryRegion, secondaryRegion, primary });
    const frames = shared.nodes.filter((node) => node.kind === 'region');
    expect(frames).toHaveLength(2);
    expect(frames[0].label.split('\n').slice(1)).toEqual(['Home · Stack 1', 'Secondary · Stack 2', 'Secondary preview unavailable']);
    expect(contents(shared, secondaryRegion).some((node) => node.resourceKind === 'auditbucket')).toBe(false);
    const linked = buildDeploymentDiagram({ homeRegion: secondaryRegion, primaryRegion, secondaryRegion, primary, secondary });
    const linkedHome = contents(linked, secondaryRegion);
    expect(linked.nodes.filter((node) => node.kind === 'region')).toHaveLength(2);
    expect(linkedHome.filter((node) => node.resourceKind === 'auditbucket')).toHaveLength(1);
    expect(linkedHome.some((node) => node.resourceItems?.[0].name === 'Default')).toBe(true);
    expect(linkedHome.some((node) => node.resourceKind === 'cloudguard' || node.secure)).toBe(false);
    const standalone = buildDeploymentDiagram({ homeRegion, primaryRegion, secondaryRegion, secondary });
    expect(contents(standalone, homeRegion)).toEqual([]);
    expect(contents(standalone, primaryRegion)).toEqual([]);
    expect(contents(standalone, secondaryRegion).some((node) => node.resourceKind === 'auditbucket')).toBe(true);
    expect(standalone.nodes.some((node) => node.resourceKind === 'identitydomain')).toBe(false);
    const incomplete = buildDeploymentDiagram({ homeRegion: primaryRegion, primaryRegion, secondaryRegion: '', primary });
    expect(incomplete.nodes.some((node) => node.label === 'OCI Region\nSecondary · Stack 2\nSelect a region')).toBe(true);
  });
});
