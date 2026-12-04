import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { generatePreview } from '../generator/preview';
import { setAssetLoader } from '../generator/jsonnetVm';
import { emptyLzModel } from '../model/defaults';
import { generatedBastionTopology } from '../services/bastionTopology';
import { newPlatform } from '../services/platforms';
import { buildRouteTables } from '../services/routeTables';
import { createDiagramGraph, diagramPhase } from './diagramGraph';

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

  it('shows the environment compartments in Foundation and introduces security services in Security', () => {
    const view = (wizardStep: number) => design.diagram(diagramPhase(wizardStep), { wizardStep });
    const foundation = view(1);
    for (const [index, name] of ['prod', 'preprod'].entries()) {
      const environment = foundation.nodes.find((node) => node.label === `cmp-lz-${name}`);
      expect(environment?.id).toBe(`cmp-env-${index}`);
      const children = foundation.nodes.filter((node) => node.parentId === environment?.id);
      const expectedOrder = ['network', 'security', 'platform', 'projects'].map((role) => `cmp-lz-${name}-${role}`);
      for (const step of [1, 2, 3, 4, 5, 6, 7]) {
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
    expect(foundation.nodes.filter((node) => node.resourceKind).map((node) => node.resourceKind)).toEqual(['identitydomain']);
    expect(foundation.nodes.find((node) => node.resourceKind === 'identitydomain')?.resourceItems?.map((item) => item.name)).toEqual(['Default', 'Administrators']);
    expect(foundation.nodes.some((node) => node.id === 'hub-vcn')).toBe(false);
    const security = view(2);
    expect(security.nodes.some((node) => node.id === 'cmp-env-0')).toBe(true);
    expect(security.nodes.filter((node) => node.resourceKind === 'identitydomain')).toHaveLength(2);
    const services = security.nodes.filter((node) => node.resourceKind === 'bastion');
    expect(services.map((node) => [node.id, node.parentId])).toEqual([[design.bastion.serviceNode, 'cmp-security']]);
    expect(security.nodes.some((node) => node.id === 'hub-vcn' || node.id === 'bastion-operator')).toBe(false);
    const network = view(3);
    expect(network.nodes.find((node) => node.id === design.bastion.serviceNode)?.parentId).toBe(design.bastion.subnetNode);
  });

  it('shows the complete topology with budgets, events and alarms in both Governance and Review', () => {
    for (const wizardStep of [6, 7]) {
      expect(diagramPhase(wizardStep)).toBe(6);
      const graph = design.diagram(diagramPhase(wizardStep), { wizardStep });
      const kinds = graph.nodes.map((node) => node.resourceKind);
      expect(kinds).toEqual(expect.arrayContaining(['budgets', 'events', 'alarms']));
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
