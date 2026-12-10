import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { generatePreview } from '../generator/preview';
import { setAssetLoader } from '../generator/jsonnetVm';
import { emptyLzModel } from '../model/defaults';
import { generatedBastionTopology } from '../services/bastionTopology';
import { newPlatform } from '../services/platforms';
import { buildRouteTables } from '../services/routeTables';
import { createDiagramGraph, diagramPhase } from './diagramGraph';
import { WIZARD_STEP } from './wizardSteps';

async function preparedDesign() {
  const model = emptyLzModel();
  model.bastion = { enabled: true, clientCidrs: '203.0.113.10/32', maxSessionTtlInSeconds: 3600 };
  model.platforms = [newPlatform('oke_simple', [], model.environments)];
  const { network, inventory, files } = await generatePreview(model);
  const tables = buildRouteTables(model, network);
  return { diagram: createDiagramGraph(model, { inventory, files, tables }), bastion: generatedBastionTopology(model, tables, inventory)! };
}

describe('wizard diagram progression', () => {
  let design: Awaited<ReturnType<typeof preparedDesign>>;
  beforeAll(async () => {
    setAssetLoader(async () => ({ wasmBinary: readFileSync('3rd/go-jsonnet/libjsonnet.wasm') }));
    design = await preparedDesign();
  });

  it('shows the environment compartments in Foundation and introduces domains in IAM and security services in Security', () => {
    const view = (wizardStep: number) => design.diagram(diagramPhase(wizardStep), { wizardStep });
    const foundation = view(WIZARD_STEP.foundation);
    for (const [index, name] of ['prod', 'preprod'].entries()) {
      const environment = foundation.nodes.find((node) => node.label === `cmp-lz-${name}`);
      expect(environment?.id).toBe(`cmp-env-${index}`);
      const children = foundation.nodes.filter((node) => node.parentId === environment?.id);
      const expectedOrder = ['network', 'security', 'platform', 'projects'].map((role) => `cmp-lz-${name}-${role}`);
      for (const step of Object.values(WIZARD_STEP)) {
        const compartments = view(step).nodes.filter((node) => node.parentId === environment?.id && node.kind === 'compartment');
        const ordered = compartments.sort((a, b) => a.x - b.x || a.y - b.y);
        expect(ordered.map((node) => node.label)).toEqual(expectedOrder);
        const [network, security, platform] = ordered;
        expect(platform.x).toBe(network.x);
        expect(security.x).toBe(network.x);
        expect(security.y).toBeGreaterThan(network.y + network.height);
        expect(platform.y).toBeGreaterThan(security.y + security.height);
      }
      expect(children.every((node) => node.kind === 'compartment')).toBe(true);
    }
    expect(foundation.nodes.some((node) => node.resourceKind)).toBe(false);
    expect(foundation.nodes.some((node) => node.id === 'hub-vcn')).toBe(false);
    const iam = view(WIZARD_STEP.iam);
    const compartments = (graph: typeof iam) => graph.nodes.filter((node) => node.kind === 'compartment').map((node) => node.id);
    expect(compartments(iam)).toEqual(compartments(foundation));
    expect(iam.nodes.filter((node) => node.resourceKind).map((node) => node.resourceKind)).toEqual(['identitydomain', 'identitydomain']);
    expect(iam.nodes.some((node) => node.secure || node.kind === 'vcn')).toBe(false);
    const security = view(WIZARD_STEP.security);
    expect(security.nodes.some((node) => node.id === 'cmp-env-0')).toBe(true);
    const securityKinds = security.nodes.map((node) => node.resourceKind);
    expect(securityKinds).not.toContain('identitydomain');
    expect(securityKinds).not.toContain('bastion');
    expect(securityKinds).toEqual(expect.arrayContaining(['cloudguard', 'scanning', 'securityrecipes']));
    expect(security.nodes.some((node) => node.id === 'hub-vcn' || node.id === 'bastion-operator')).toBe(false);
    for (const step of [WIZARD_STEP.network, WIZARD_STEP.projects, WIZARD_STEP.platforms]) {
      const graph = view(step);
      expect(graph.nodes.some((node) => node.secure)).toBe(false);
      for (const kind of ['cloudguard', 'vault', 'scanning', 'securityrecipes']) {
        expect(graph.nodes.some((node) => node.resourceKind === kind)).toBe(false);
      }
    }
    const network = view(WIZARD_STEP.network);
    expect(network.nodes.find((node) => node.id === design.bastion.serviceNode)?.parentId).toBe(design.bastion.subnetNode);
  });

  it('introduces budgets in Governance and monitoring resources in Observability', () => {
    const governance = design.diagram(diagramPhase(WIZARD_STEP.governance), { wizardStep: WIZARD_STEP.governance });
    const governanceKinds = governance.nodes.map((node) => node.resourceKind);
    expect(governanceKinds).toContain('budgets');
    expect(governance.nodes.some((node) => node.secure)).toBe(false);
    for (const kind of ['cloudguard', 'vault', 'vaultkeys', 'scanning', 'securityrecipes']) {
      expect(governanceKinds).not.toContain(kind);
    }
    for (const kind of ['events', 'alarms', 'notifications', 'flowlogs']) expect(governanceKinds).not.toContain(kind);

    for (const wizardStep of [WIZARD_STEP.observability, WIZARD_STEP.review]) {
      expect(diagramPhase(wizardStep)).toBe(6);
      const graph = design.diagram(diagramPhase(wizardStep), { wizardStep });
      const kinds = graph.nodes.map((node) => node.resourceKind);
      expect(kinds).toEqual(expect.arrayContaining(['budgets', 'events', 'alarms']));
    }
  });

  it.each([WIZARD_STEP.governance, WIZARD_STEP.observability])('keeps workload compartments and removes routing infrastructure at step %i', (wizardStep) => {
    const graph = design.diagram(diagramPhase(wizardStep), { wizardStep, showFlows: true, showDots: true, showEndpoints: true });
    const review = design.diagram(diagramPhase(WIZARD_STEP.review), { wizardStep: WIZARD_STEP.review });
    const compartmentIds = (diagram: typeof graph) => diagram.nodes.filter((node) => node.kind === 'project' || node.kind === 'compartment').map((node) => node.id).sort();
    expect(compartmentIds(graph)).toEqual(compartmentIds(review));
    expect(graph.nodes.some((node) => node.id === 'cmp-env-0-platform-comp-0')).toBe(true);
    expect(graph.nodes.every((node) => ['region', 'tenancy', 'landingzone', 'compartment', 'project', 'resourcegroup'].includes(node.kind))).toBe(true);
    expect(graph.nodes.some((node) => node.resourceKind === 'bastion')).toBe(false);
    expect(graph.edges).toEqual([]);
    expect(review.nodes.some((node) => node.id === 'hub-vcn')).toBe(true);
    expect(review.nodes.some((node) => node.id === 'cmp-env-0-vcn')).toBe(true);
    for (const id of ['cmp-network', 'cmp-env-0-network']) {
      expect(graph.nodes.find((node) => node.id === id)!.height).toBeLessThan(review.nodes.find((node) => node.id === id)!.height);
    }
    if (wizardStep === WIZARD_STEP.observability) {
      expect(graph.nodes.map((node) => node.resourceKind)).toEqual(expect.arrayContaining(['notifications', 'flowlogs', 'events', 'alarms']));
      const securityCards = graph.nodes.filter((node) => node.parentId === 'cmp-security');
      const alarms = securityCards.find((node) => node.resourceKind === 'alarms')!;
      for (const [kind, label] of [['auditbucket', 'Audit bucket'], ['auditconnector', 'Service Connector']]) {
        const card = securityCards.find((node) => node.resourceKind === kind)!;
        expect(card.label).toBe(label);
        expect(card.x + card.width).toBeLessThan(alarms.x);
        expect(card.resourceItems?.length).toBeGreaterThan(0);
      }
    }
  });

  it('expands Network to the complete route only for flow tracing', () => {
    const overview = design.diagram(diagramPhase(3), { wizardStep: 3 });
    expect(overview.nodes.some((node) => node.id === 'hub-vcn')).toBe(true);
    expect(overview.nodes.some((node) => node.id === 'cmp-env-0-vcn')).toBe(false);
    const target = design.bastion.targets.find((candidate) => candidate.node === 'cmp-env-0-vcn-sn-0')!;
    const flow = `${target.scope}:bastion:${target.id}`;
    const routing = design.diagram(diagramPhase(3, true), { wizardStep: 3, showFlows: true, activeFlows: [flow] });
    expect(routing.nodes.some((node) => node.id === target.node)).toBe(true);
    const route = routing.edges.find((edge) => edge.id === `flow-${flow}#0`);
    expect(route?.waypoints?.at(0)).toBe('bastion-operator');
    expect(route?.waypoints?.at(-1)).toBe(target.node);
    expect(routing.flowErrors).toBeUndefined();
  });

  it('keeps an expanded Projects diagram at the project layer until Platforms', () => {
    const projects = design.diagram(diagramPhase(4, true), { wizardStep: 4, showEndpoints: true });
    expect(projects.nodes.some((node) => node.kind === 'project')).toBe(true);
    expect(projects.nodes.some((node) => node.id === 'cmp-env-0-plat-0')).toBe(false);
    const platforms = design.diagram(diagramPhase(5), { wizardStep: 5 });
    expect(platforms.nodes.some((node) => node.id === 'cmp-env-0-plat-0')).toBe(true);
  });
});
