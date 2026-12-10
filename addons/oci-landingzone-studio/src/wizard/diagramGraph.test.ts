import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { emptyLzModel } from '../model/defaults';
import { generatePreview } from '../generator/preview';
import { setAssetLoader } from '../generator/jsonnetVm';
import { buildRouteTables } from '../services/routeTables';
import { toDrawioXml } from '../export/toDrawio';
import * as graphBuilder from '../diagram/buildGraph';
import { createDiagramGraph, diagramPhase, REVIEW_DIAGRAM_OPTIONS } from './diagramGraph';
import { WIZARD_STEP } from './wizardSteps';
import { managementGroupLayout } from '../diagram/resourceGroups';
import { absoluteNodeRects } from '../diagram/flowGeometry';
import { complexHybridModel } from '../diagram/complexHybrid.testSupport';
import type { DiagramModel } from '../model/types';

beforeAll(() => setAssetLoader(async () => ({ wasmBinary: readFileSync('3rd/go-jsonnet/libjsonnet.wasm') })));

async function generated(model = emptyLzModel()) {
  const preview = await generatePreview(model);
  return { model, preview: { tables: buildRouteTables(model, preview.network), inventory: preview.inventory, files: preview.files } };
}

describe('diagram geometry and chosen export layers', () => {
  it('changes focus and highlights without rebuilding any geometry or dropping active flows', () => {
    const diagram: DiagramModel = {
      nodes: [
        { id: 'source', kind: 'subnet', label: 'Source', x: 0, y: 0, width: 100, height: 40 },
        { id: 'target', kind: 'gateway', label: 'Target', x: 200, y: 0, width: 40, height: 40 },
        { id: 'routes', kind: 'routetable', label: 'Routes', x: 0, y: 100, width: 200, height: 80,
          rtRows: ['services', 'egress'].map((id) => ({ id, destination: '0.0.0.0/0', targetType: 'Gateway', target: 'target', routeType: 'Static' })),
          rtHighlight: [0, 1] },
      ],
      edges: [['prod:services', 'services'], ['preprod:egress', 'egress']].map(([flow, rule]) => ({
        id: `flow-${flow}#0`, source: 'source', target: 'target', waypoints: ['source', 'target'],
        points: [{ x: 50, y: 20 }, { x: 220, y: 20 }],
        flowHops: [{ node: 'source', seq: 1, visitIndex: 0, tableId: 'routes', ruleId: rule }],
      })),
      display: { allFlows: true },
    };
    const before = structuredClone(diagram);
    const build = vi.spyOn(graphBuilder, 'buildGraph').mockReturnValue(diagram);
    try {
      const getDiagram = createDiagramGraph(emptyLzModel(), { tables: [], inventory: { compartments: [], groups: [] }, files: ['network.json'] });
      const all = getDiagram(5, { allFlows: true });
      const focused = getDiagram(5, { allFlows: true, focusFlow: 'prod:services' });
      const other = getDiagram(5, { allFlows: true, focusFlow: 'preprod:egress' });
      expect(build).toHaveBeenCalledTimes(1);
      expect(focused.edges).toBe(all.edges);
      expect(other.edges).toBe(all.edges);
      expect(focused.display).toEqual({ allFlows: true, focusFlow: 'prod:services' });
      expect(focused.nodes.find((node) => node.id === 'routes')?.rtHighlight).toEqual([0]);
      expect(other.nodes.find((node) => node.id === 'routes')?.rtHighlight).toEqual([1]);
      expect(getDiagram(5, { allFlows: true })).toBe(all);
      expect(diagram).toEqual(before);
    } finally { build.mockRestore(); }
  });
});

describe('generated diagram geometry and export layers', () => {
  let initialSnapshot: Awaited<ReturnType<typeof generated>>;
  let editedSnapshot: Awaited<ReturnType<typeof generated>>;

  beforeAll(async () => {
    initialSnapshot = await generated();
    editedSnapshot = await generated({
      ...initialSnapshot.model,
      foundation: { ...initialSnapshot.model.foundation, regionShortName: 'ams', identityDomainName: 'customer.domain_01-Prod' },
    });
  }, 30_000);

  it('shows domains and their groups only in IAM and Review among the wizard steps', () => {
    const { model, preview } = editedSnapshot;
    const generatedDomains = preview.inventory.groups.filter((group) => group.kind === 'identitydomain');
    expect(generatedDomains).toHaveLength(1);
    const [common] = generatedDomains;
    expect(common.items[0].name).toBe('customer.domain_01-Prod');
    expect(common.items.length).toBeGreaterThan(1);

    const diagram = createDiagramGraph(model, preview);
    const defaultNames = ['Default', 'Administrators'];
    const commonNames = common.items.map((item) => item.name);
    const domainCards = (graph: DiagramModel) => graph.nodes.filter((node) => node.resourceKind === 'identitydomain');
    const names = (card: DiagramModel['nodes'][number]) => card.resourceItems!.map((item) => item.name);

    for (const wizardStep of [WIZARD_STEP.foundation, WIZARD_STEP.security, WIZARD_STEP.network, WIZARD_STEP.projects, WIZARD_STEP.platforms, WIZARD_STEP.governance, WIZARD_STEP.observability]) {
      expect(domainCards(diagram(diagramPhase(wizardStep), { wizardStep }))).toHaveLength(0);
    }
    for (const wizardStep of [WIZARD_STEP.iam, WIZARD_STEP.review]) {
      const graph = diagram(diagramPhase(wizardStep), { wizardStep });
      const cards = domainCards(graph);
      expect(cards.map(names)).toEqual(expect.arrayContaining([defaultNames, commonNames]));
      expect(cards).toHaveLength(2);
      const xml = toDrawioXml(graph);
      for (const card of cards) {
        expect(card.parentId).toBe('tenancy');
        const cell = xml.split('\n').find((line) => line.includes(`<mxCell id="${card.id}"`));
        expect(cell).toContain('parent="tenancy"');
        const svg = decodeURIComponent(cell!.match(/image=data:image\/svg\+xml,([^;]+);/)![1]);
        for (const name of names(card)) expect(svg).toContain(`<title>${name}</title>`);
      }
    }
    expect(preview.inventory.groups.filter((group) => group.kind === 'identitydomain')).toEqual(generatedDomains);
  });

  it('uses the same Administrators card size in Review and IAM', () => {
    const { model, preview } = initialSnapshot;
    const diagram = createDiagramGraph(model, preview);
    const card = (wizardStep: number) => {
      const domain = diagram(1, { wizardStep }).nodes.find((node) => node.id === 'resource-tenancy-default-domain')!;
      return managementGroupLayout('identitydomain', domain.resourceItems!, domain.width).rows[0];
    };
    expect(card(WIZARD_STEP.review)).toMatchObject({ name: 'Administrators', width: card(WIZARD_STEP.iam).width, height: card(WIZARD_STEP.iam).height });
  });

  it('shows separate event and alarm cards in Observability and the complete Review export', () => {
    const { model, preview } = initialSnapshot;
    const diagram = createDiagramGraph(model, preview);
    const groups = (graph: DiagramModel) => graph.nodes.filter((node) => node.resourceKind === 'events' || node.resourceKind === 'alarms');
    expect(groups(diagram(1, { showEventsAndAlarms: false }))).toHaveLength(0);

    const cards = groups(diagram(1, { showEventsAndAlarms: true }));
    const security = cards.filter((card) => card.parentId === 'cmp-security');
    expect(security.map((card) => card.label).sort()).toEqual(['Alarms', 'Events']);
    const exported = groups(diagram(6, REVIEW_DIAGRAM_OPTIONS));
    const xml = toDrawioXml(diagram(6, REVIEW_DIAGRAM_OPTIONS));
    for (const card of cards) {
      expect(card.resourceItems?.length).toBeGreaterThan(0);
      const prefix = card.resourceKind === 'events' ? 'rul-' : 'al-';
      expect(card.resourceItems!.every((item) => item.name.startsWith(prefix))).toBe(true);
      expect(exported.find((node) => node.id === card.id)?.resourceItems).toEqual(card.resourceItems);
      expect(xml).toContain(`id="${card.id}"`);
    }
  });

  it('exports the chosen endpoints, table and flows after rendering a clean overview', () => {
    const { model, preview } = structuredClone(initialSnapshot);
    const getDiagram = createDiagramGraph(model, preview);
    const chosen = { showDots: true, showEndpoints: true, activeFlows: ['prod:egress:web'], focusFlow: 'prod:egress' };
    const visible = getDiagram(5, chosen);
    const overview = getDiagram(5, {});
    expect(overview.edges.some((edge) => edge.waypoints)).toBe(false);
    expect(overview.nodes.some((node) => node.endpointName || node.kind === 'routetable')).toBe(false);
    const exported = getDiagram(5, chosen);
    expect(exported.edges).toBe(visible.edges);
    const xml = toDrawioXml(exported);
    expect(xml).toContain('id="cmp-env-0-vcn-sn-0-ep-icon"');
    expect(xml).toContain('id="RT-FRA-LZ-PROD-PROJ-GENERIC-KEY"');
    expect(xml).toContain('id="flow-prod:egress:web#0"');
    expect(exported.display?.focusFlow).toBe('prod:egress');
  });

  it('keeps open route cards and physical connections in the same places across endpoint and Flow views', () => {
    const { model, preview } = structuredClone(initialSnapshot);
    const getDiagram = createDiagramGraph(model, preview);
    const flow = getDiagram(5, { showFlows: true });
    const cardIds = flow.nodes.filter((node) => node.kind === 'routetable').map((node) => node.id);
    expect(cardIds.length).toBeGreaterThan(1);
    const rect = (node: typeof flow.nodes[number]) => ({ x: node.x, y: node.y, width: node.width, height: node.height });
    for (const id of cardIds) {
      const endpoints = getDiagram(5, { showDots: true, showEndpoints: true, openTables: [id] });
      expect(endpoints.nodes.filter((node) => node.kind === 'routetable').map((node) => node.id)).toEqual([id]);
      for (const node of endpoints.nodes) expect(rect(node), node.id).toEqual(rect(flow.nodes.find((other) => other.id === node.id)!));
      for (const edge of endpoints.edges) expect(edge.points, edge.id).toEqual(flow.edges.find((other) => other.id === edge.id)!.points);
      expect(endpoints.nodes.find((node) => node.rtDotTableId === id)?.rtDotOpen).toBe(true);
    }
    expect(flow.nodes.some((node) => node.endpointName)).toBe(false);
  }, 30_000);

  it('keeps the spokes DRG card stable with OKE and multiple environments', async () => {
    const { model, preview } = await generated(complexHybridModel('hub_a'));
    const getDiagram = createDiagramGraph(model, preview);
    const id = 'DRGRT-FRA-LZ-SPOKES-KEY';
    const endpoints = getDiagram(5, { showDots: true, showEndpoints: true, openTables: [id] });
    const flows = getDiagram(5, { showFlows: true });
    const flowRects = absoluteNodeRects(flows.nodes);
    const wrappers = new Set(['landingzone', 'tenancy', 'region']);
    const contentRight = Math.max(...[...flowRects.values()].filter((rect) => !wrappers.has(rect.id)).map((rect) => rect.x + rect.width),
      ...flows.edges.flatMap((edge) => (edge.points ?? []).map((point) => point.x)));
    const lz = flowRects.get('landingzone')!;
    expect(lz.x + lz.width - contentRight).toBeCloseTo(16);
    for (const card of flows.nodes.filter((node) => node.rtLayoutRole === 'spoke')) {
      const dot = flows.nodes.find((node) => node.rtDotTableId === card.id)!;
      let owner = flowRects.get(dot.rtDotOwnerId!)!;
      while (owner.node.kind !== 'vcn') owner = flowRects.get(owner.node.parentId!)!;
      const network = flowRects.get(owner.node.parentId!)!;
      const environment = flowRects.get(network.node.parentId!)!;
      const cardRect = flowRects.get(card.id)!;
      expect(cardRect.y, card.label).toBeGreaterThanOrEqual(environment.y + 56);
      expect(cardRect.y + cardRect.height, card.label).toBeLessThanOrEqual(environment.y + environment.height - 16);
    }
    const podsCards = flows.nodes.filter((node) => node.kind === 'routetable' && node.label.endsWith('-pods'));
    expect(podsCards.length).toBeGreaterThan(0);
    for (const pods of podsCards) {
      const workers = flows.nodes.find((node) => node.kind === 'routetable' && node.label === pods.label.replace(/-pods$/, '-workers'))!;
      expect(workers).toBeDefined();
      expect(pods.x).toBe(workers.x);
      expect(pods.y + pods.height + 12).toBeLessThanOrEqual(workers.y);
    }
    const a = absoluteNodeRects(endpoints.nodes).get(id)!, b = flowRects.get(id)!;
    expect(a).toBeDefined();
    expect({ x: a.x, y: a.y, width: a.width, height: a.height }).toEqual({ x: b.x, y: b.y, width: b.width, height: b.height });
    expect(endpoints.edges.filter((edge) => edge.target === id).map((edge) => edge.points))
      .toEqual(flows.edges.filter((edge) => edge.target === id).map((edge) => edge.points));
  }, 30_000);

  it('exports the full static routing design after arbitrary live flow and endpoint selections', () => {
    const { model, preview } = structuredClone(initialSnapshot);
    const getDiagram = createDiagramGraph(model, preview);
    getDiagram(5, { showDots: true, showEndpoints: true, openTables: [preview.tables[0].id] });
    const live = getDiagram(5, { showFlows: true, allFlows: true, activeFlows: ['prod:egress:web'], focusFlow: 'prod:egress' });
    expect(live.edges.some((edge) => edge.waypoints)).toBe(true);
    const exported = getDiagram(5, REVIEW_DIAGRAM_OPTIONS);
    expect(exported.nodes.filter((node) => node.kind === 'routetable').map((node) => node.id).sort())
      .toEqual(preview.tables.map((table) => table.id).sort());
    expect(exported.edges.some((edge) => edge.waypoints)).toBe(false);
    expect(exported.nodes.some((node) => node.endpointName || node.rtHighlight?.length)).toBe(false);
    expect(exported.display?.focusFlow).toBeUndefined();
    const xml = toDrawioXml(exported);
    for (const table of preview.tables) expect(xml).toContain(`id="${table.id}"`);
    expect(xml).not.toContain('flowAnimation=1');
    expect(xml).not.toContain('id="flow-');
    expect(xml).not.toContain('-ep-icon');
  }, 30_000);

  it('shows inherited Home identity groups in the regional IAM diagram', async () => {
    const home = editedSnapshot;
    const regionalModel = emptyLzModel();
    Object.assign(regionalModel.foundation, {
      stackScope: 'regional', region: 'eu-amsterdam-1', regionShortName: 'ams', homeRegion: 'eu-frankfurt-1',
    });
    const regional = await generated(regionalModel);
    expect(regional.preview.inventory.groups.some((group) => group.kind === 'identitydomain')).toBe(false);
    const domains = (graph: DiagramModel) => graph.nodes
      .filter((node) => node.resourceKind === 'identitydomain')
      .map((node) => node.resourceItems!.map((item) => item.name));
    const standalone = createDiagramGraph(regional.model, regional.preview);
    const linked = createDiagramGraph(regional.model, regional.preview, home.preview.inventory);
    const defaultDomain = ['Default', 'Administrators'];
    const homeDomain = home.preview.inventory.groups.find((group) => group.kind === 'identitydomain')!;
    expect(domains(standalone(1, { wizardStep: WIZARD_STEP.iam }))).toEqual([defaultDomain]);
    expect(domains(linked(1, { wizardStep: WIZARD_STEP.foundation }))).toEqual([]);
    const iamDomains = domains(linked(1, { wizardStep: WIZARD_STEP.iam }));
    expect(iamDomains).toHaveLength(2);
    expect(iamDomains).toEqual(expect.arrayContaining([defaultDomain, homeDomain.items.map((item) => item.name)]));
  });

  it('builds edited export layers only when requested and uses their current generated snapshot', () => {
    const initial = structuredClone(initialSnapshot);
    const previous = createDiagramGraph(initial.model, initial.preview)(5, { showEndpoints: true });
    const current = structuredClone(editedSnapshot);
    const build = vi.spyOn(graphBuilder, 'buildGraph');
    try {
      const getDiagram = createDiagramGraph(current.model, current.preview);
      getDiagram(5, {});
      expect(build).toHaveBeenCalledTimes(1);
      const exported = getDiagram(5, { showEndpoints: true });
      expect(build).toHaveBeenCalledTimes(2);
      expect(exported).not.toBe(previous);
      const xml = toDrawioXml(exported);
      expect(xml.includes('sn-ams-lz-prod-web')).toBe(true);
      expect(xml.includes('sn-fra-lz-prod-web')).toBe(false);
      expect(xml).toContain('id="cmp-env-0-vcn-sn-0-ep-icon"');
    } finally { build.mockRestore(); }
  });
});
