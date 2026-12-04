import { describe, expect, it } from 'vitest';
import { emptyLzModel } from '../model/defaults';
import { newPlatform } from '../services/platforms';
import { incompleteNetworkFields, isDiagramTextControl } from './diagramEditing';

describe('diagram edit boundaries', () => {
  it('defers incomplete CIDR rows until they are completed or removed', () => {
    const model = emptyLzModel();
    const platform = newPlatform('oke_simple', [], model.environments);
    model.platforms = [platform];
    expect(incompleteNetworkFields(model)).toEqual([]);
    platform.okeParams!.workerSpokeAccess = true;
    platform.okeParams!.peerVcnCidrs = [''];
    expect(incompleteNetworkFields(model).length).toBeGreaterThan(0);
    platform.okeParams!.peerVcnCidrs = ['10.'];
    expect(incompleteNetworkFields(model).length).toBeGreaterThan(0);
    platform.okeParams!.peerVcnCidrs = ['10.40.0.0/24'];
    expect(incompleteNetworkFields(model)).toEqual([]);
    platform.okeParams!.apiAllowedCidrs.push('');
    expect(incompleteNetworkFields(model).length).toBeGreaterThan(0);
    platform.okeParams!.apiAllowedCidrs.pop();
    expect(incompleteNetworkFields(model)).toEqual([]);
    platform.okeParams!.apiAllowedCidrs = [];
    expect(incompleteNetworkFields(model).length).toBeGreaterThan(0);
  });

  it('also defers incomplete hub, spoke, profile and remote network CIDRs', () => {
    const hub = emptyLzModel();
    hub.network.hubVcnCidr = '10.8.';
    expect(incompleteNetworkFields(hub)).toEqual(['Hub Network · Hub · VCN CIDR']);
    const spoke = emptyLzModel();
    spoke.environments[0].network.subnets[0].cidr = '10.4.0.0/';
    expect(incompleteNetworkFields(spoke)).toEqual([`Projects · prod · Subnet ${spoke.environments[0].network.subnets[0].name} CIDR`]);
    const platform = emptyLzModel();
    platform.platforms = [newPlatform('oke_simple', [])];
    platform.platforms[0].vcnCidr = '10.5./18';
    expect(incompleteNetworkFields(platform)).toEqual([`Platforms · ${platform.platforms[0].key} · VCN CIDR`]);
    const remote = emptyLzModel();
    remote.remotePeeringConnections = [{ id: 'remote', name: 'remote', role: 'acceptor', peerRegionName: 'eu-amsterdam-1', remoteCidrs: [''] }];
    expect(incompleteNetworkFields(remote)).toEqual(['Hub Network · Remote peering remote · Remote CIDR 1']);
  });

  it('waits for text edits while keeping discrete controls immediate', () => {
    const control = (tagName: string, type: string) => ({ tagName, type }) as unknown as EventTarget;
    expect(isDiagramTextControl(control('INPUT', 'text'))).toBe(true);
    expect(isDiagramTextControl({ tagName: 'INPUT', type: 'text', dataset: { governanceValueEntry: '' } } as unknown as EventTarget)).toBe(false);
    expect(isDiagramTextControl(control('INPUT', 'number'))).toBe(true);
    expect(isDiagramTextControl(control('TEXTAREA', 'textarea'))).toBe(true);
    expect(isDiagramTextControl(control('SELECT', 'select-one'))).toBe(false);
    expect(isDiagramTextControl(control('INPUT', 'checkbox'))).toBe(false);
    expect(isDiagramTextControl(control('BUTTON', 'button'))).toBe(false);
  });
});
