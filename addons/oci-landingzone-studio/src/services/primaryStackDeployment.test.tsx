import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { emptyLzModel } from '../model/defaults';
import { buildConfig, serializeConfig } from './lzConfig';
import { deploymentDownloadFiles } from './homePrimaryDeployment';
import { deploymentReadme } from './deployment';
import { WizardProvider } from '../wizard/wizardContext';
import ReviewStep from '../wizard/steps/ReviewStep';

vi.mock('../generator/generate', () => ({ generateFromConfigCode: vi.fn(async () => {
  throw new Error('Packaging must retain the complete generated configuration.');
}) }));

function design() {
  const model = emptyLzModel();
  Object.assign(model.foundation, { region: 'eu-amsterdam-1', regionShortName: 'ams', tenancyHomeRegion: 'eu-frankfurt-1' });
  return model;
}

describe('single Primary stack across Primary and tenancy Home regions', () => {
  it('downloads the complete generated files without separate Home and Primary folders', async () => {
    const model = design();
    const generated = { config: serializeConfig(model), files: {
      'iam.json': '{}', 'governance.json': '{}', 'network.json': '{}', 'security_cis1.json': '{}', 'observability_cis1.json': '{}',
    } };
    const files = await deploymentDownloadFiles(model, generated);
    expect(files).toMatchObject({ 'config.jsonnet': generated.config, ...generated.files });
    expect(Object.keys(files).some((name) => name.includes('/'))).toBe(false);
    expect(files['README.txt']).toContain('eu-amsterdam-1');
    expect(files['README.txt']).toContain('eu-frankfurt-1');
    expect(files['README.txt']).not.toContain('Deploy this Home stack first');
  });

  it('explains the stack region and automatic Home placement in Create and apply', () => {
    const model = design();
    const config = buildConfig(model);
    const guide = deploymentReadme(config, ['iam.json', 'governance.json', 'network.json', 'security_cis1.json']);
    const create = guide.slice(guide.indexOf('2. Create and apply'), guide.indexOf('Updating an existing landing zone'));
    expect(create).toContain('eu-amsterdam-1');
    expect(create).toContain('eu-frankfurt-1');
    expect(create).toContain('automatically');
    const html = renderToStaticMarkup(<MemoryRouter><WizardProvider initialModel={model}><ReviewStep designName="Primary" /></WizardProvider></MemoryRouter>);
    expect(html).not.toContain('Deploy Home first, then Primary');
    expect(html).not.toContain('Home + Primary (two stacks)');
    expect(html).toContain('automatically');
  });

  it('keeps standalone Secondary downloads flat and takes both dependencies from Primary', async () => {
    const model = design();
    Object.assign(model.foundation, { stackScope: 'regional', region: 'eu-madrid-1', regionShortName: 'mad', homeRegion: 'eu-amsterdam-1' });
    const files = await deploymentDownloadFiles(model, { config: serializeConfig(model), files: { 'network.json': '{}' } });
    expect(files['network.json']).toBe('{}');
    expect(Object.keys(files).some((name) => name.includes('/'))).toBe(false);
    expect(files['README.txt']).toContain('Primary');
    expect(files['README.txt']).toContain('compartments_output.json');
    expect(files['README.txt']).toContain('network_output.json');
    expect(files['README.txt']).not.toContain('Complete Home for');
    expect(files['README.txt']).not.toContain('Home (compartments_output.json)');
  });
});
