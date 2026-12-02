import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { emptyLzModel } from '../../model/defaults';
import type { LzModel } from '../../model/types';
import type { GeneratedResourceInventory } from '../../services/generatedResources';
import { WizardProvider } from '../wizardContext';
import IamStep from './IamStep';

function render(model: LzModel, identityInventory?: GeneratedResourceInventory) {
  return renderToStaticMarkup(<MemoryRouter><WizardProvider initialModel={model}>
    <IamStep identityInventory={identityInventory} />
  </WizardProvider></MemoryRouter>);
}

describe('identity domain name', () => {
  it('initially offers the editable default domain and displays the saved name', () => {
    const model = emptyLzModel();
    const input = (html: string) => html.match(/<input\b[^>]*id="iam-identity-domain-name"[^>]*>/)?.[0];
    const defaultInput = input(render(model));
    expect(defaultInput).toContain('value="id_lz_common"');
    expect(defaultInput).toContain('maxLength="100"');
    expect(defaultInput).not.toMatch(/readonly|disabled/i);

    model.foundation.identityDomainName = 'customer.domain-01';
    expect(input(render(model))).toContain('value="customer.domain-01"');
  });

  it('associates invalid domain names with inline feedback', () => {
    const model = emptyLzModel();
    model.foundation.identityDomainName = "invalid'name";
    const html = render(model);
    expect(html).toMatch(/id="iam-identity-domain-name"[^>]*aria-invalid="true"/);
    expect(html).toContain('aria-describedby="iam-identity-domain-name-help iam-identity-domain-name-error"');
    expect(html).toContain('id="iam-identity-domain-name-error"');
  });

  it('lets standalone DR specify the existing Home Region domain', () => {
    const model = emptyLzModel();
    model.foundation.stackScope = 'regional';
    const html = render(model);
    expect(html).toContain('DR reuses that domain.');
    expect(html.match(/<input\b[^>]*id="iam-identity-domain-name"[^>]*>/)?.[0]).not.toMatch(/readonly|disabled/i);
  });
});

describe('generated identity domains', () => {
  it('shows the configured name and its generated IAM groups under Advanced', () => {
    const model = emptyLzModel();
    model.foundation.identityDomainName = 'customer-domain';
    const html = render(model, { compartments: [], groups: [
      { id: 'identitydomain:common', kind: 'identitydomain', compartmentKey: 'TENANCY-ROOT', items: [
        { key: 'domain', name: 'customer-domain' }, { key: 'group1', name: 'network-admins' }, { key: 'group2', name: 'security-admins' },
      ] },
    ] });
    expect(html).toContain('aria-label="Configured identity domain"');
    expect(html).toContain('aria-expanded="false" aria-controls="iam-identity-domains-advanced"');
    expect(html).toMatch(/id="iam-identity-domains-advanced"[^>]*hidden/);
    expect(html).not.toContain('New environment name');
    expect(html).toContain('2 groups');
    expect(html).toContain('aria-label="Groups in customer-domain"');
    expect(html).toContain('<li>network-admins</li>');
    expect(html).toContain('<li>security-admins</li>');
  });

  it('shows the configured name without inventing inventory before generation', () => {
    const html = render(emptyLzModel());
    expect(html).toContain('id_lz_common');
    expect(html).not.toContain('aria-label="Generated identity domains"');
    expect(html).toContain('Complete the configuration to preview its identity domains.');
  });
});

describe('linked DR identity domains', () => {
  it('inherits the identity domain name from Home', () => {
    const home = emptyLzModel();
    const dr = structuredClone(home);
    dr.foundation.stackScope = 'regional';
    home.foundation.identityDomainName = 'home-domain';
    dr.foundation.identityDomainName = 'old-domain';
    const html = renderToStaticMarkup(<MemoryRouter><WizardProvider initialModel={dr} homeSource={{ id: 'saved-home', name: 'Primary design', model: home }}>
      <IamStep />
    </WizardProvider></MemoryRouter>);
    const domain = html.match(/<input\b[^>]*id="iam-identity-domain-name"[^>]*>/)?.[0];
    expect(domain).toMatch(/readonly/i);
    expect(domain).toContain('value="home-domain"');
  });

  it('preserves the inherited name when Home is unavailable', () => {
    const dr = emptyLzModel();
    dr.foundation.stackScope = 'regional';
    dr.foundation.identityDomainName = 'saved-domain';
    const html = renderToStaticMarkup(<WizardProvider initialModel={dr} homeSource={{ id: 'missing-home' }}>
      <IamStep />
    </WizardProvider>);
    const domain = html.match(/<input\b[^>]*id="iam-identity-domain-name"[^>]*>/)?.[0];
    expect(domain).toContain('value="saved-domain"');
    expect(domain).toMatch(/readonly/i);
  });
});
