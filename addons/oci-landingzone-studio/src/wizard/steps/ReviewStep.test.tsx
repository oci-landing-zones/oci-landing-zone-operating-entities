import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyLzModel } from '../../model/defaults';
import { WizardProvider } from '../wizardContext';
import { emptyHybridConnectivity, newVpn } from '../../services/hybridConnectivity';
import ReviewStep from './ReviewStep';
import { buildConfig, serializeConfig } from '../../services/lzConfig';
import { deploymentReadme } from '../../services/deployment';
import { defaultCostGovernance } from '../../services/costGovernance';

const stored = vi.hoisted(() => ({ outputs: {} as Record<string, { config: string; files: Record<string, string> }> }));
vi.mock('react-router-dom', async (original) => ({ ...await original<typeof import('react-router-dom')>(), useParams: () => ({ id: 'dr' }) }));
vi.mock('../../services/lzStore', async (original) => ({ ...await original<typeof import('../../services/lzStore')>(), getOutputs: (id: string) => stored.outputs[id] ?? null }));
beforeEach(() => { stored.outputs = {}; });

describe('diagram export readiness', () => {
  const model = emptyLzModel();
  model.foundation.notifications!.default = 'ops@example.com';
  model.foundation.costGovernance!.recipients = 'ops@example.com';

  it.each(['editing', 'loading', 'error'] as const)('explains a %s preview next to export and keeps the ZIP available', (diagramStatus) => {
    const html = renderToStaticMarkup(<MemoryRouter><WizardProvider initialModel={model}>
      <ReviewStep designName="Home" getDiagram={() => ({ nodes: [], edges: [] })} diagramStatus={diagramStatus}
        diagramFields={['Projects · prod · VCN CIDR']} diagramError="A subnet is missing." onRetryPreview={() => {}} />
    </WizardProvider></MemoryRouter>);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Export diagram/);
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>Download files/);
    expect(html.includes('Projects · prod · VCN CIDR')).toBe(diagramStatus === 'editing');
    expect(html.includes('Preparing the diagram preview…')).toBe(diagramStatus === 'loading');
    expect(html.includes('A subnet is missing.')).toBe(diagramStatus === 'error');
    expect(html.includes('Retry preview')).toBe(diagramStatus === 'error');
  });
});

describe('Resource Manager deployment link', () => {
  it('identifies all three regions and the stack region when tenancy Home differs from Primary', () => {
    const model = emptyLzModel();
    Object.assign(model.foundation, { tenancyHomeRegion: 'eu-madrid-1', region: 'eu-frankfurt-1',
      deploymentMode: 'primary-secondary', drRegion: 'eu-amsterdam-1' });
    const markup = renderToStaticMarkup(<MemoryRouter><WizardProvider initialModel={model}>
      <ReviewStep designName="Three regions" />
    </WizardProvider></MemoryRouter>);
    for (const [label, region] of [['Tenancy home region', 'eu-madrid-1'], ['Primary region', 'eu-frankfurt-1'], ['Secondary region', 'eu-amsterdam-1']]) {
      expect(markup).toMatch(new RegExp(`>${label}</dt><dd[^>]*>${region}</dd>`));
    }
    const guide = deploymentReadme(buildConfig(model), ['network.json']);
    expect(guide).toContain('Create the Primary deployment stack in eu-frankfurt-1.');
    expect(guide).toContain('The tenancy Home region is eu-madrid-1.');
  });

  it('shows a recoverable cost-center error and blocks download after an environment is deleted', () => {
    const model = emptyLzModel();
    model.foundation.costGovernance = { ...defaultCostGovernance(), costCenterFilters: {
      CC12345: { platform: null, environment: ['environment:deleted'], project: null },
    } };
    const html = renderToStaticMarkup(<MemoryRouter><WizardProvider initialModel={model}><ReviewStep designName="Recoverable design" /></WizardProvider></MemoryRouter>);
    expect(html).toContain('selected environment is no longer available');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Download files<\/button>/);
  });
  it('shows one plan and apply in Resource Manager and CLI for a package of final files', () => {
    const model = emptyLzModel();
    model.foundation.cisLevel = 1;
    model.environments = [];
    model.projects = [];
    model.foundation.drRegion = 'eu-amsterdam-1';
    const files = ['network.json', 'iam.json', 'governance.json', 'security_cis1.json', 'observability_cis1.json'];
    const html = renderToStaticMarkup(<MemoryRouter><WizardProvider initialModel={model}>
      <ReviewStep designName="Home" generatedFiles={files} />
    </WizardProvider></MemoryRouter>);
    const inputs = html.match(/<ul class="deployment-files" aria-label="Deployment files">([\s\S]*?)<\/ul>/)?.[1];
    for (const file of files) expect(inputs).toContain(file);
    expect(html).toContain('one plan and apply');
    expect(html).not.toMatch(/phase [12]/i);
    expect(html).toContain('compartments_output.json');
    expect(html).toContain('network_output.json');
    expect(html).toContain('terraform apply deployment.tfplan');
  });

  it('hands off environment zones after the base apply with separate state and compartment outputs', () => {
    const model = emptyLzModel();
    model.foundation.cisLevel = 2;
    const files = ['network.json', 'security_cis2.json', 'security_zones_environment_cis2.json'];
    const html = renderToStaticMarkup(<MemoryRouter><WizardProvider initialModel={model}>
      <ReviewStep designName="Home" generatedFiles={files} />
    </WizardProvider></MemoryRouter>);
    const inputs = html.match(/<ul class="deployment-files" aria-label="Deployment files">([\s\S]*?)<\/ul>/)?.[1];
    expect(inputs).toContain('security_cis2.json');
    expect(inputs).not.toContain('security_zones_environment');
    const handoff = html.split('Deploy optional environment Security Zones')[1];
    expect(handoff).toContain('security_zones_environment_cis2.json');
    expect(handoff).toContain('separate Security Zones stack and state');
    expect(handoff).toContain('compartments_output.json');
    expect(html).toContain('save_output');
    expect(html).not.toMatch(/phase [12]/i);
  });

  it.each([
    { staged: false, zones: true, steps: ['3. Deploy optional environment Security Zones', '4. Complete external setup'] },
    { staged: true, zones: true, steps: ['4. Deploy optional environment Security Zones', '5. Complete external setup'] },
    { staged: false, zones: false, steps: ['3. Complete external setup'] },
    { staged: true, zones: false, steps: ['4. Complete external setup'] },
  ])('numbers the same follow-up steps in Review and the ZIP guide (staged=$staged, zones=$zones)', ({ staged, zones, steps }) => {
    const model = emptyLzModel();
    model.hybridConnectivity = emptyHybridConnectivity();
    model.hybridConnectivity.ipsecs.office = newVpn('office');
    const files = ['network.json', ...(staged ? ['oke.json'] : []), ...(zones ? ['security_zones_environment_cis2.json'] : [])];
    const html = renderToStaticMarkup(<MemoryRouter><WizardProvider initialModel={model}>
      <ReviewStep designName="Home" generatedFiles={files} />
    </WizardProvider></MemoryRouter>);
    const guide = deploymentReadme(buildConfig(model), files);
    const followUp = /Deploy optional environment Security Zones|Complete external setup/;
    expect([...html.matchAll(/<h3>([^<]+)<\/h3>/g)].map((match) => match[1]).filter((heading) => followUp.test(heading))).toEqual(steps);
    expect(guide.split('\n').filter((heading) => followUp.test(heading))).toEqual(steps);
  });

  it('uses current factory files instead of cached files while retaining Hub C backend selection', () => {
    const model = emptyLzModel();
    model.foundation.stackScope = 'regional';
    model.network.hubKind = 'hub_c';
    stored.outputs.dr = { config: serializeConfig(model), files: { 'network_backends.json': '{}', 'obsolete_workload.json': '{}' } };
    const files = ['network.json', 'network_backends.json', 'security_cis2.json', 'observability_cis2.json', 'future_workload.json'];
    const markup = renderToStaticMarkup(<MemoryRouter><WizardProvider initialModel={model}><ReviewStep designName="DR" generatedFiles={files} /></WizardProvider></MemoryRouter>);
    const first = markup.slice(markup.indexOf('2. Create and apply phase 1'), markup.indexOf('3. Update and apply phase 2'));
    const second = markup.slice(markup.indexOf('3. Update and apply phase 2'));
    expect(first).toContain('network.json');
    expect(first).toContain('security_cis2.json');
    expect(first).toContain('observability_cis2.json');
    expect(first).not.toContain('future_workload.json');
    expect(second).toContain('network_backends.json');
    expect(second).toContain('future_workload.json');
    expect(second).toContain('security_cis2.json');
    expect(second).toContain('observability_cis2.json');
    expect(markup).not.toContain('obsolete_workload.json');
  });

  it('links to Home Review under the hosted app basename within the common deployment sequence', () => {
    const home = emptyLzModel();
    const dr = structuredClone(home);
    Object.assign(dr.foundation, { stackScope: 'regional', homeRegion: home.foundation.region, region: 'eu-amsterdam-1', regionShortName: 'ams' });
    const markup = renderToStaticMarkup(<MemoryRouter basename="/studio" initialEntries={['/studio/lz/dr']}><WizardProvider initialModel={dr} homeSource={{ id: 'home', model: home }}><ReviewStep designName="DR" /></WizardProvider></MemoryRouter>);
    expect(markup).toContain('href="/studio/lz/home?step=review"');
    expect(markup.indexOf('Open Primary deployment Review')).toBeGreaterThan(markup.indexOf('1. Prepare the files'));
    expect(markup.indexOf('Open Primary deployment Review')).toBeLessThan(markup.indexOf('2. Create and apply'));
    expect(markup).not.toContain('Deploy optional environment Security Zones');
  });

  it('guides selected environment zones separately from the Hub C deployment preview', () => {
    const model = emptyLzModel();
    model.network.hubKind = 'hub_c';
    model.environments[0].securityZone = true;
    const markup = renderToStaticMarkup(<MemoryRouter><WizardProvider initialModel={model}><ReviewStep designName="Home" /></WizardProvider></MemoryRouter>);
    const [base, separate] = markup.split('Deploy optional environment Security Zones');
    expect(base).toContain('network_backends.json');
    expect(base).toContain('compartments_output.json');
    expect(base).not.toContain('security_zones_environment_cis2.json');
    expect(separate).toContain('security_zones_environment_cis2.json');
    expect(separate).toContain('separate Security Zones stack and state');
    expect(separate).toContain('addons/oci-security-zones/README.md');
  });

  it('summarizes enabled Bastion access and blocks downloads for an invalid client allowlist', () => {
    const model = emptyLzModel();
    model.foundation.costGovernance!.recipients = 'finops@example.com';
    model.foundation.notifications!.default = 'ops@example.com';
    model.bastion = { enabled: true, clientCidrs: '203.0.113.10/32', maxSessionTtlInSeconds: 3600 };
    const render = () => renderToStaticMarkup(<MemoryRouter><WizardProvider initialModel={model}><ReviewStep designName="Bastion" /></WizardProvider></MemoryRouter>);
    expect(render()).toContain('Hub management subnet');
    const summary = render().split('Deploy with OCI Resource Manager')[0];
    expect(summary).not.toContain('Bastion access guide');
    expect(summary).not.toContain('Connect through OCI Bastion');
    expect(render().indexOf('After deployment')).toBeGreaterThan(render().indexOf('2. Create and apply'));
    expect(render()).toContain('Connect through OCI Bastion');
    expect(render()).not.toMatch(/<button[^>]*disabled[^>]*>Download files/);
    model.bastion.clientCidrs = '0.0.0.0/0';
    expect(render()).toContain('Access from 0.0.0.0/0 is not allowed.');
    expect(render()).toMatch(/<button[^>]*disabled[^>]*>Download files/);
    model.bastion.enabled = false;
    expect(render()).not.toContain('Connect through OCI Bastion');
  });

  it('blocks generation when a custom region short name is invalid', () => {
    const model = emptyLzModel();
    model.foundation.regionShortName = 'long';
    const markup = renderToStaticMarkup(
      <MemoryRouter><WizardProvider initialModel={model}><ReviewStep designName="Invalid" /></WizardProvider></MemoryRouter>,
    );
    expect(markup).toContain('Use 3 characters or fewer for the region short name.');
    expect(markup).toMatch(/<button[^>]*disabled[^>]*>Download files/);
  });

  it('places Home dependencies in the regional deployment steps', () => {
    const model = emptyLzModel();
    model.foundation.stackScope = 'regional';
    const markup = renderToStaticMarkup(
      <MemoryRouter><WizardProvider initialModel={model}><ReviewStep designName="DR" /></WizardProvider></MemoryRouter>,
    );
    const guidance = markup.indexOf('Deploy the Primary stack first with matching compartments, project and platform IAM, and governance.');
    expect(guidance).toBeGreaterThan(markup.indexOf('1. Prepare the files'));
    expect(guidance).toBeLessThan(markup.indexOf('2. Create and apply'));
  });

  it('opens stack creation with the pinned orchestrator and private-bucket source', () => {
    const markup = renderToStaticMarkup(
      <MemoryRouter>
        <WizardProvider initialModel={emptyLzModel()}>
          <ReviewStep designName="Landing Zone" />
        </WizardProvider>
      </MemoryRouter>,
    );
    const link = markup.match(/<a[^>]+href="([^"]+)"[^>]*>Deploy to OCI(?: ↗)?<\/a>/);
    expect(link, 'Review must offer a Deploy to OCI link').not.toBeNull();
    const url = new URL(link![1].replace(/&amp;/g, '&'));

    expect(`${url.origin}${url.pathname}`).toBe('https://cloud.oracle.com/resourcemanager/stacks/create');
    expect(url.searchParams.get('zipUrl')).toBe('https://github.com/oci-landing-zones/terraform-oci-modules-orchestrator/archive/refs/tags/v2.4.1.zip');
    expect(JSON.parse(url.searchParams.get('zipUrlVariables')!)).toEqual({ configuration_source: 'ocibucket' });
    expect(markup).not.toContain('Hub routing');
    expect(markup).not.toContain('The Orchestrator resolves OCI Network Firewall route targets');
  });
});

it('explains deployment and the applicable external handover inside Studio', () => {
  const model = emptyLzModel();
  const hybrid = model.hybridConnectivity = emptyHybridConnectivity();
  hybrid.ipsecs.office = newVpn('office');
  const render = () => renderToStaticMarkup(
    <MemoryRouter><WizardProvider initialModel={model}><ReviewStep designName="Landing Zone" /></WizardProvider></MemoryRouter>,
  );
  const vpn = render();
  expect(vpn).toContain('terraform init');
  expect(vpn).toContain('Use the existing stack and Terraform state.');
  expect(vpn).toContain('obtain both Oracle tunnel endpoints and their keys from OCI.');
  expect(vpn).not.toContain('complete the provider activation or physical connection work');
  expect(vpn).toContain('>Deploy to OCI');
  expect(vpn).toContain('Deploy with OCI Resource Manager');
  expect(vpn).not.toContain('incompatible provider constraint');
  delete hybrid.ipsecs.office;
  hybrid.fast_connect_virtual_circuits.primary = { type: 'PRIVATE' };
  const fc = render();
  expect(fc).toContain('complete the provider activation or physical connection work');
  expect(fc).not.toContain('obtain both Oracle tunnel endpoints and their keys from OCI.');
  delete hybrid.fast_connect_virtual_circuits.primary;
  hybrid.cross_connect_groups.primary = { cross_connects: {} };
  expect(render()).toContain('complete cabling and activation before adding circuits');
});

it.each([1, 2] as const)('retains Home prerequisites for CIS%d DR with connectivity', (cisLevel) => {
  const model = emptyLzModel();
  model.foundation.stackScope = 'regional';
  model.foundation.cisLevel = cisLevel;
  model.hybridConnectivity = emptyHybridConnectivity();
  model.hybridConnectivity.ipsecs.office = newVpn('office');
  const html = renderToStaticMarkup(<MemoryRouter><WizardProvider initialModel={model}><ReviewStep designName="DR" /></WizardProvider></MemoryRouter>);
  expect(html).toContain('Deploy the Primary stack first');
  expect(html.replace(/<[^>]*>/g, '')).toContain('compartments_output.json and network_output.json');
  expect(html).toContain('oci_dependency_objects');
  expect(html.includes('encryption keys')).toBe(cisLevel === 2);
});

it('lists the Hub C backend network in phase 2 and identifies preliminary file lists', () => {
  const model = emptyLzModel();
  model.network.hubKind = 'hub_c';
  const html = renderToStaticMarkup(<MemoryRouter><WizardProvider initialModel={model}><ReviewStep designName="Hub C" /></WizardProvider></MemoryRouter>);
  const phase2 = html.split('exactly these phase 2 files')[1].split('Save the updated variables')[0];
  expect(phase2).toContain('network_backends.json');
  expect(phase2).not.toContain('>network.json</code>');
  expect(html).toContain('File lists are a preview');
});

it('shows each phase input list before its apply action and keeps unrelated alternatives out of Home', () => {
  const html = renderToStaticMarkup(<MemoryRouter><WizardProvider initialModel={emptyLzModel()}><ReviewStep designName="Home" generatedFiles={['iam.json', 'governance.json', 'network.json', 'security_cis2.json', 'observability_cis2.json', 'oke.json']} /></WizardProvider></MemoryRouter>);
  const prepare = html.indexOf('1. Prepare the files');
  const create = html.indexOf('2. Create and apply phase 1');
  const firstInputs = html.indexOf('>security_cis2.json</code>');
  const firstApply = html.indexOf('Select Create');
  const update = html.indexOf('3. Update and apply phase 2');
  const finalInputs = html.indexOf('>oke.json</code>');
  const finalApply = html.indexOf('Save the updated variables');
  expect(prepare).toBeGreaterThan(-1);
  expect(create).toBeGreaterThan(prepare);
  expect(firstInputs).toBeGreaterThan(create);
  expect(firstApply).toBeGreaterThan(firstInputs);
  expect(update).toBeGreaterThan(firstApply);
  expect(finalInputs).toBeGreaterThan(update);
  expect(finalApply).toBeGreaterThan(finalInputs);
  expect(html).not.toContain('compartments_output.json');
  expect(html).not.toContain('local_dependency_file_paths');
  expect(html).not.toContain('Complete external setup');
  expect(html).not.toContain('Deploy optional environment Security Zones');
  expect(html).not.toContain('Hub C firewall');
  expect(html).not.toContain('README.txt');
});

it('distinguishes deployment filenames from settings and omits design-source explanations', () => {
  const html = renderToStaticMarkup(<MemoryRouter><WizardProvider initialModel={emptyLzModel()}><ReviewStep designName="Home" generatedFiles={['network.json', 'security_cis2.json']} /></WizardProvider></MemoryRouter>);
  const cli = html.split('Terraform CLI or CI/CD alternative')[1];
  for (const text of ['local_config_file_paths', 'tenancy_ocid', 'region']) {
    expect(cli).toContain(`<span class="required-setting-name">${text}</span>`);
  }
  for (const text of ['rms-facade', 'terraform init',
    'terraform plan -var-file=deployment.tfvars -out=deployment.tfplan', 'terraform apply deployment.tfplan']) {
    expect(cli).toContain(`<code class="deployment-code">${text}</code>`);
  }
  expect(cli).toContain('<span class="required-setting-value">&quot;file&quot;</span>');
  expect(cli).toContain('<code class="deployment-file">deployment.tfvars</code>');
  expect(html).toContain('<code class="deployment-file">network.json</code>');
  expect(html).toContain('<ul class="deployment-files" aria-label="Deployment files"><li><code class="deployment-file">');
  expect(html).not.toContain('config.jsonnet');
  expect(cli).not.toContain('`');
});

it('renders boolean settings consistently in the deployment instructions', () => {
  const model = emptyLzModel();
  model.foundation.drRegion = 'eu-amsterdam-1';
  const html = renderToStaticMarkup(<MemoryRouter><WizardProvider initialModel={model}><ReviewStep designName="Home" /></WizardProvider></MemoryRouter>);
  expect(html).toContain('<span class="required-setting-name">save_output</span><span class="required-setting-equals"> = </span><span class="required-setting-value">true</span>');
});
