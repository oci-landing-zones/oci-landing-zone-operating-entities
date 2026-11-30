import { describe, expect, it } from 'vitest';
import { emptyLzModel } from '../model/defaults';
import { deploymentDownloadFiles } from './homePrimaryDeployment';
import { buildConfig } from './lzConfig';

function design() {
  const model = emptyLzModel();
  Object.assign(model.foundation, { tenancyHomeRegion: 'eu-frankfurt-1', region: 'eu-amsterdam-1', regionShortName: 'ams' });
  return model;
}

describe('Primary deployment packaging', () => {
  it('retains complete outputs and the editable source without splitting by tenancy Home', async () => {
    const model = design();
    const before = JSON.stringify(model);
    const outputs = { 'iam.json': '{}', 'governance.json': '{}', 'network.json': '{}', 'security_cis1.json': '{}' };
    const files = await deploymentDownloadFiles(model, { config: 'editable studio source', files: outputs });
    expect(files).toMatchObject({ 'config.jsonnet': 'editable studio source', ...outputs });
    expect(Object.keys(files).some((path) => path.includes('/'))).toBe(false);
    expect(files['README.txt']).toContain('same stack and Terraform state');
    expect(files['README.txt']).toContain('no separate Home stack');
    expect(files['README.txt']).not.toContain('oci_dependency_objects');
    expect(JSON.stringify(model)).toBe(before);
  });

  it.each(['RPC-ACCEPTOR-KEY', 'ocid1.remotepeeringconnection.oc1..existing'])('documents external RPC dependencies only for logical peer IDs: %s', async (peerId) => {
    const model = design();
    model.remotePeeringConnections = [{ id: 'peer', name: 'peer', role: 'requester', peerId, peerRegionName: 'eu-madrid-1', remoteCidrs: ['172.20.0.0/16'] }];
    const files = await deploymentDownloadFiles(model, { config: 'source', files: { 'network.json': '{}' } });
    const guide = files['README.txt'];
    expect(guide).not.toContain('compartments_output.json');
    if (peerId.startsWith('ocid1.')) {
      expect(guide).not.toContain('oci_dependency_objects');
    } else {
      expect(guide).toContain('network_output.json');
      expect(guide).toContain('oci_dependency_objects');
      expect(guide).toContain('local_dependency_file_paths');
    }
  });

  it('retains merged source overrides and passes both runtime outputs from Primary to Secondary', async () => {
    const model = design();
    model.foundation.deploymentMode = 'primary-secondary';
    model.foundation.drRegion = 'eu-madrid-1';
    const config = buildConfig(model);
    config.environments.extra = structuredClone(Object.values(config.environments)[0]);
    const files = await deploymentDownloadFiles(model, { config: 'merged source', files: { 'iam.json': '{}', 'network.json': '{}' } }, config);
    expect(files['config.jsonnet']).toBe('merged source');
    expect(files['README.txt']).toContain('save_output = true');
    expect(files['README.txt']).toContain('compartments_output.json and network_output.json');
    expect(files['README.txt']).toContain('Deploy Secondary (eu-madrid-1) second');
    expect(files['README.txt']).not.toContain('third');
  });

  it('retains Primary network outputs for an RPC requester when Primary is the acceptor', async () => {
    const model = design();
    model.remotePeeringConnections = [{ id: 'peer', name: 'peer', role: 'acceptor', peerRegionName: 'eu-madrid-1', remoteCidrs: ['172.20.0.0/16'] }];
    const files = await deploymentDownloadFiles(model, { config: 'source', files: { 'network.json': '{}' } });
    expect(files['README.txt']).toContain('save_output = true');
    expect(files['README.txt']).toContain('network_output.json');
    expect(files['README.txt']).toContain('RPC requester');
  });

  it('blocks packaging when generated resources lack cost-center coverage', async () => {
    const uncovered = JSON.stringify({ resources: { missing: { defined_tags: { 'tagns-lz-cost-governance.tag-lz-platform': 'network' } } } });
    await expect(deploymentDownloadFiles(design(), { config: 'source', files: { 'network.json': uncovered } })).rejects.toThrow('no cost center');
  });

  it('packages Secondary in a single file set with both dependencies supplied by Primary', async () => {
    const model = design();
    Object.assign(model.foundation, { stackScope: 'regional', homeRegion: 'eu-amsterdam-1', region: 'eu-madrid-1', regionShortName: 'mad' });
    const outputs = { 'network.json': '{"secondary":true}', 'security_cis1.json': '{}', 'observability_cis1.json': '{}' };
    const files = await deploymentDownloadFiles(model, { config: 'secondary source', files: outputs });
    expect(files).toMatchObject({ 'config.jsonnet': 'secondary source', ...outputs });
    expect(Object.keys(files).some((path) => path.includes('/'))).toBe(false);
    expect(files['README.txt']).toContain('Create the Secondary stack in eu-madrid-1');
    expect(files['README.txt']).toContain('compartments_output.json and network_output.json from the completed Primary');
    expect(files['README.txt']).toContain('oci_dependency_objects');
    expect(files['README.txt']).toContain('local_dependency_file_paths');
  });
});
