import { describe, expect, it } from 'vitest';
import { deploymentStages, environmentSecurityZonesFile, isCurrentOutputSet } from './outputNames';

describe('deploymentStages', () => {
  const shapes = [false, true].flatMap((regional) => ([1, 2] as const).flatMap((cis) =>
    [false, true].flatMap((backends) => [false, true].map((oke) => ({ regional, cis, backends, oke }))),
  ));

  it.each(shapes)('uses a single phase until a workload or network change is selected for $regional/$cis/$backends/$oke', ({ regional, cis, backends, oke }) => {
    const persistent = regional ? [] : ['iam.json', 'governance.json'];
    const controls = [`security_cis${cis}.json`, `observability_cis${cis}.json`];
    const workloads = oke ? ['oke.json'] : [];
    const files = [...persistent, 'network.json', ...controls, ...workloads, environmentSecurityZonesFile(cis),
      ...(backends ? ['network_backends.json'] : [])];
    const stages = deploymentStages(files);
    expect(stages).toHaveLength(oke ? 2 : 1);
    expect(stages[0].files).toEqual([...persistent, 'network.json', ...controls]);
    expect(stages.at(-1)?.files).toEqual([...persistent, 'network.json', ...controls, ...workloads]);
  });

  it('keeps design, guide, diagram and runtime dependency files out of both phases', () => {
    const stages = deploymentStages(['network.json', 'config.jsonnet', 'README.txt', 'design.drawio',
      'compartments_output.json', 'network_output.json']);
    expect(stages.map((stage) => stage.files)).toEqual([['network.json']]);
  });

  it.each(shapes.filter((shape) => shape.backends))('retains ready Hub C backends for $regional/$cis/$oke', ({ regional, cis, oke }) => {
    const persistent = regional ? [] : ['iam.json', 'governance.json'];
    const controls = [`security_cis${cis}.json`, `observability_cis${cis}.json`];
    const workloads = oke ? ['oke.json'] : [];
    const stages = deploymentStages([
      ...persistent, 'network.json', 'network_backends.json', ...controls, ...workloads, environmentSecurityZonesFile(cis),
    ], 'network_backends.json');
    expect(stages[0].files).toEqual([...persistent, 'network.json', ...controls]);
    expect(stages[1].files).toEqual([...persistent, 'network_backends.json', ...controls, ...workloads]);
  });

  it('respects distinct legacy prerequisite files without repeating control families in one phase', () => {
    const stages = deploymentStages(['network.json', 'security_cis2.json', 'observability_cis2_pre.json', 'observability_cis2.json']);
    expect(stages.map((stage) => stage.files)).toEqual([
      ['network.json', 'security_cis2.json', 'observability_cis2_pre.json'],
      ['network.json', 'security_cis2.json', 'observability_cis2.json'],
    ]);
  });

  it('reports a missing selected network alternative instead of omitting the network', () => {
    expect(() => deploymentStages(['network.json'], 'network_backends.json')).toThrow('network_backends.json');
  });

});

describe('isCurrentOutputSet', () => {
  it('accepts current outputs and requires regeneration after design or network-format changes', () => {
    const saved = { config: '{ cis_level: 2 }', files: { 'network.json': '{}' } };
    expect(isCurrentOutputSet(saved, saved.config)).toBe(true);
    expect(isCurrentOutputSet({ ...saved, files: { ...saved.files, 'oke_clusters.json': '{}' } }, saved.config)).toBe(false);
    expect(isCurrentOutputSet({ ...saved, files: { ...saved.files, 'oke_workers.json': '{}' } }, saved.config)).toBe(false);
    expect(isCurrentOutputSet(saved, '{ cis_level: 1 }')).toBe(false);
    expect(isCurrentOutputSet({ ...saved, files: { ...saved.files, 'observability_cis2_pre.json': '{}' } }, saved.config)).toBe(false);
    expect(isCurrentOutputSet({ ...saved, files: { ...saved.files, 'network_pre.json': '{}' } }, saved.config)).toBe(false);
  });
});
