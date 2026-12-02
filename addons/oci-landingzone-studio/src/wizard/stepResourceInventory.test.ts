import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { setAssetLoader } from '../generator/jsonnetVm';
import { generatePreview } from '../generator/preview';
import { emptyLzModel } from '../model/defaults';
import type { GeneratedResourceInventory, ResourceKind } from '../services/generatedResources';
import { resourceInventoryForStep } from './stepResourceInventory';

const group = (kind: ResourceKind, compartmentKey: string) => ({
  id: `${kind}:${compartmentKey}`, kind, compartmentKey, items: [{ key: kind, name: kind }],
});

describe('generated resources on wizard tabs', () => {
  beforeAll(() => setAssetLoader(async () => ({ wasmBinary: readFileSync('3rd/go-jsonnet/libjsonnet.wasm') })));

  it('introduces every resource family on its tab and retains it on later tabs', () => {
    const kinds: ResourceKind[] = ['identitydomain', 'bastion', 'vault', 'scanning', 'securityrecipes', 'budgets', 'requiredtags', 'notifications', 'flowlogs', 'events', 'alarms'];
    const inventory = { compartments: [{ key: 'root', name: 'OCI Tenancy' }], groups: kinds.map((kind) => group(kind, 'root')) };
    const model = emptyLzModel();
    const counts = [0, 1, 5, 5, 5, 5, 7, 11, 11];
    counts.forEach((count, index) => {
      expect(resourceInventoryForStep(model, inventory, index + 1).groups).toEqual(inventory.groups.slice(0, count));
    });
  });

  it('waits for the owning environment network, project, or platform before displaying its resources', () => {
    const model = emptyLzModel();
    model.environments[0].name = 'qa-east';
    const compartments = [
      ['lz', 'cmp-landingzone'], ['env', 'cmp-lz-qa-east', 'lz'], ['sec', 'cmp-lz-qa-east-security', 'env'],
      ['net', 'cmp-lz-qa-east-network', 'env'], ['projects', 'cmp-lz-qa-east-projects', 'env'],
      ['acme', 'cmp-lz-qa-east-acme', 'projects'], ['db', 'cmp-lz-qa-east-acme-exacs-db', 'acme'],
      ['platform', 'cmp-lz-qa-east-platform', 'env'], ['oke', 'cmp-lz-qa-east-oke', 'platform'],
      ['shared', 'cmp-lz-platform', 'lz'], ['apex', 'cmp-lz-shared-apex', 'shared'],
    ].map(([key, name, parentKey]) => ({ key, name, parentKey }));
    const owners = ['sec', 'net', 'acme', 'db', 'oke', 'apex'];
    const inventory: GeneratedResourceInventory = { compartments, groups: owners.map((key) => group('vault', key)) };
    const shown = (step: number) => resourceInventoryForStep(model, inventory, step).groups.map((entry) => entry.compartmentKey);
    expect(shown(3)).toEqual(['sec', 'net']);
    expect(shown(4)).toEqual(['sec', 'net']);
    expect(shown(5)).toEqual(['sec', 'net', 'acme']);
    expect(shown(6)).toEqual(owners);
  });

  it('shows only what the selected options generated and preserves the complete Observability and Review snapshots', async () => {
    const model = emptyLzModel();
    model.foundation.vulnerabilityScanningEnabled = false;
    const { inventory } = await generatePreview(model);
    const security = resourceInventoryForStep(model, inventory, 3).groups;
    expect(security.some((entry) => entry.kind === 'securityrecipes')).toBe(true);
    expect(security.some((entry) => entry.kind === 'scanning')).toBe(false);
    expect(security.some((entry) => entry.kind === 'notifications')).toBe(false);
    expect(inventory.groups.some((entry) => entry.kind === 'notifications')).toBe(true);
    expect(resourceInventoryForStep(model, inventory, 8)).toBe(inventory);
    expect(resourceInventoryForStep(model, inventory, 9)).toBe(inventory);
  }, 30_000);
});
