import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { setAssetLoader } from '../generator/jsonnetVm';
import { generatePreview } from '../generator/preview';
import { emptyLzModel } from '../model/defaults';
import type { GeneratedResourceInventory, ResourceKind } from '../services/generatedResources';
import { resourceInventoryForStep } from './stepResourceInventory';
import { WIZARD_STEP } from './wizardSteps';

const group = (kind: ResourceKind, compartmentKey: string) => ({
  id: `${kind}:${compartmentKey}`, kind, compartmentKey, items: [{ key: kind, name: kind }],
});

describe('generated resources on wizard tabs', () => {
  beforeAll(() => setAssetLoader(async () => ({ wasmBinary: readFileSync('3rd/go-jsonnet/libjsonnet.wasm') })));

  it('shows the resource families selected for each diagram', () => {
    const security: ResourceKind[] = ['cloudguard', 'vault', 'vaultkeys', 'scanning', 'securityrecipes'];
    const network: ResourceKind[] = ['bastion'];
    const governance: ResourceKind[] = ['budgets', 'requiredtags'];
    const monitoring: ResourceKind[] = [...security, ...governance, 'notifications', 'flowlogs', 'events', 'alarms'];
    const all: ResourceKind[] = ['identitydomain', ...monitoring, ...network];
    const auditKinds: ResourceKind[] = ['auditbucket', 'auditconnector'];
    const byStep: Record<keyof typeof WIZARD_STEP, ResourceKind[]> = {
      foundation: [], iam: ['identitydomain'], security, network, projects: network, platforms: network,
      governance, observability: [...monitoring, ...auditKinds], review: all,
    };
    const inventory = { compartments: [{ key: 'root', name: 'OCI Tenancy' }], groups: all.map((kind) => group(kind, 'root')),
      auditArchive: auditKinds.map((kind) => group(kind, 'root')) };
    const model = emptyLzModel();
    for (const [name, step] of Object.entries(WIZARD_STEP)) {
      const actual = resourceInventoryForStep(model, inventory, step).groups.map((item) => item.kind);
      expect(actual).toEqual(byStep[name as keyof typeof WIZARD_STEP]);
    }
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
    const inventory: GeneratedResourceInventory = { compartments, groups: owners.map((key) => group('bastion', key)) };
    const shown = (step: number) => resourceInventoryForStep(model, inventory, step).groups.map((entry) => entry.compartmentKey);
    expect(shown(2)).toEqual([]);
    expect(shown(3)).toEqual(['sec', 'net']);
    expect(shown(4)).toEqual(['sec', 'net', 'acme']);
    expect(shown(5)).toEqual(owners);
  });

  it('shows only what the selected options generated and preserves monitoring resources and the complete Review snapshot', async () => {
    const model = emptyLzModel();
    model.foundation.vulnerabilityScanningEnabled = false;
    const { inventory } = await generatePreview(model);
    const security = resourceInventoryForStep(model, inventory, 2).groups;
    expect(security.some((entry) => entry.kind === 'securityrecipes')).toBe(true);
    expect(security.some((entry) => entry.kind === 'scanning')).toBe(false);
    expect(security.some((entry) => entry.kind === 'notifications')).toBe(false);
    expect(inventory.groups.some((entry) => entry.kind === 'notifications')).toBe(true);
    expect(resourceInventoryForStep(model, inventory, WIZARD_STEP.governance).groups.some((entry) => entry.kind === 'notifications')).toBe(false);
    expect(resourceInventoryForStep(model, inventory, WIZARD_STEP.observability).groups).toEqual([
      ...inventory.groups.filter((item) => item.kind !== 'bastion' && item.kind !== 'identitydomain'), ...(inventory.auditArchive ?? []),
    ]);
    expect(resourceInventoryForStep(model, inventory, WIZARD_STEP.review)).toBe(inventory);
  }, 30_000);
});
