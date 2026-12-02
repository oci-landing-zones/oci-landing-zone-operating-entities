import { readFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import { setAssetLoader } from '../generator/jsonnetVm';
import { generatePreview } from '../generator/preview';
import { buildRouteTables } from '../services/routeTables';
import { complexHybridModel } from './complexHybrid.testSupport';
import { buildGraph } from './buildGraph';

beforeAll(() => setAssetLoader(async () => ({ wasmBinary: readFileSync('3rd/go-jsonnet/libjsonnet.wasm') })));

it('limits routing cards, ports and endpoints to visible hub and project resources', async () => {
  const model = complexHybridModel('hub_a');
  const { network, inventory } = await generatePreview(model);
  const tables = buildRouteTables(model, network);
  for (const [phase, wizardStep] of [[2, 4], [3, 5]]) {
    const overview = buildGraph(model, phase, { wizardStep }, undefined, tables, inventory);
    const owners = new Set(overview.nodes.map((node) => node.id));
    const visibleTables = tables.filter((table) => table.associations.some((binding) => owners.has(binding.nodeId)));
    expect(visibleTables.length).toBeGreaterThan(0);
    expect(visibleTables.length).toBeLessThan(tables.length);
    const routing = buildGraph(model, phase, { wizardStep, showFlows: true }, undefined, tables, inventory);
    expect(routing.nodes.filter((node) => node.kind === 'routetable').map((table) => table.id).sort())
      .toEqual(visibleTables.map((table) => table.id).sort());
    for (const table of visibleTables) {
      expect(routing.nodes.filter((node) => node.rtDotTableId === table.id).map((dot) => dot.rtDotOwnerId).sort())
        .toEqual(table.associations.filter((binding) => owners.has(binding.nodeId)).map((binding) => binding.nodeId).sort());
    }
    const selected = visibleTables[0].id;
    const endpoints = buildGraph(model, phase, { wizardStep, showEndpoints: true, showDots: true, openTables: [selected] }, undefined, tables, inventory);
    expect(endpoints.nodes.filter((node) => node.kind === 'routetable').map((table) => table.id)).toEqual([selected]);
    const endpointNodes = endpoints.nodes.filter((node) => node.endpointName);
    expect(endpointNodes.some((node) => node.id.startsWith('hub-vcn-sn-'))).toBe(true);
    expect(endpointNodes.some((node) => node.id.startsWith('cmp-env-0-vcn-sn-'))).toBe(phase === 3);
    expect(endpointNodes.every((node) => owners.has(node.id))).toBe(true);
  }
}, 30_000);
