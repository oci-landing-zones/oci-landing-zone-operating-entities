import { DEFAULT_IDENTITY_DOMAIN_NAME, identityDomainNameError } from '../../services/identityDomains';
import { useState } from 'react';
import { useWizard } from '../wizardContext';
import FieldError from '../../components/FieldError';
import { fieldErrorProps } from '../../services/fieldErrors';
import { oracle } from '../../theme';
import type { GeneratedResourceInventory } from '../../services/generatedResources';
import { s as form } from './networkEditorStyles';

interface IamProps {
  identityInventory?: GeneratedResourceInventory;
  identityDomainsLoading?: boolean;
}

function useIamDesign(identityInventory?: GeneratedResourceInventory) {
  const { model, setField, homeSource } = useWizard();
  const regional = model.foundation.stackScope === 'regional';
  const linkedDomain = regional && !!homeSource;
  const identityFoundation = linkedDomain && homeSource.model ? homeSource.model.foundation : model.foundation;
  const identityDomainName = identityFoundation.identityDomainName ?? DEFAULT_IDENTITY_DOMAIN_NAME;
  const identityDomains = identityInventory?.groups.filter((group) => group.kind === 'identitydomain' && group.items.length > 0);
  return { model, setField, homeSource, regional, linkedDomain, identityDomainName, identityDomains };
}

export function IamSummary({ identityInventory }: IamProps = {}) {
  const { identityDomainName, identityDomains } = useIamDesign(identityInventory);
  const groupCount = identityDomains?.reduce((count, domain) => count + domain.items.length - 1, 0);
  const policyCount = identityInventory?.iamPolicies?.length;
  return (
    <dl className="foundation-facts" aria-label="IAM summary">
      <div><dt>Additional identity domain</dt><dd>{identityDomainName || 'Name required'}</dd></div>
      <div><dt>IAM groups</dt><dd>{groupCount === undefined ? 'Separate duties by role'
        : `${groupCount} role-based ${groupCount === 1 ? 'group' : 'groups'}`}</dd></div>
      <div><dt>IAM policies</dt><dd>{policyCount === undefined ? 'Define access permissions'
        : `${policyCount} ${policyCount === 1 ? 'policy defines' : 'policies define'} access permissions`}</dd></div>
    </dl>
  );
}

export function IdentityDomainNameField({ id = 'iam-identity-domain-name', label = 'Identity domain name' }: { id?: string; label?: string }) {
  const { model, setField, homeSource, regional, linkedDomain, identityDomainName } = useIamDesign();
  const error = identityDomainNameError(identityDomainName);
  const errorId = id + '-error', helpId = id + '-help';
  return <>
    <label style={form.label} htmlFor={id}>{label}</label>
    <input id={id} style={form.input} required maxLength={100} readOnly={linkedDomain}
      {...fieldErrorProps(errorId, error, helpId)}
      value={identityDomainName}
      onChange={(event) => setField('foundation', { ...model.foundation, identityDomainName: event.target.value })} />
    <p id={helpId} style={{ ...form.help, marginTop: 6, marginBottom: 14 }}>{linkedDomain
      ? homeSource?.model ? 'Inherited from the linked Home Region design. Edit the name there.' : 'Showing the name last saved from the linked Home Region design.'
      : regional ? 'Enter the identity domain name used by your Primary deployment. DR reuses that domain.'
      : 'choose your custom name , use letters, numbers, hyphens, periods, or underscores.'}</p>
    <FieldError id={errorId} error={error} />
  </>;
}

export default function IamStep({ identityInventory, identityDomainsLoading = false }: IamProps = {}) {
  const { regional, identityDomainName, identityDomains } = useIamDesign(identityInventory);
  const [identityAdvancedOpen, setIdentityAdvancedOpen] = useState(false);

  return (
    <section className="studio-settings-panel" aria-labelledby="iam-identity-domains-title">
      <div>
        <h2 id="iam-identity-domains-title" style={form.title}>Identity domains</h2>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '4px 16px', marginBottom: 8 }}>
          <p aria-label="Configured identity domain" style={{ margin: 0, minWidth: 0, fontSize: 14, fontWeight: 600, overflowWrap: 'anywhere' }}>{identityDomainName}</p>
          <button type="button" aria-expanded={identityAdvancedOpen} aria-controls="iam-identity-domains-advanced"
            onClick={() => setIdentityAdvancedOpen((open) => !open)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0, minHeight: 44, padding: '10px 0 10px 12px', border: 0, background: 'transparent', color: oracle.ink, fontSize: 14, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" style={{ transform: identityAdvancedOpen ? 'rotate(90deg)' : undefined }}><path d="m9 5 7 7-7 7" /></svg>
            Advanced
          </button>
        </div>
        <p style={{ ...form.help, margin: '0 0 8px' }}>{regional
          ? 'The Home Region deployment creates the common identity domain and DR reuses it.'
          : 'The Home Region deployment creates the common identity domain and its IAM groups.'} You can use this domain for federation with your organization's identity provider. Configure federation separately after deployment.</p>
        <div id="iam-identity-domains-advanced" hidden={!identityAdvancedOpen} style={{ marginTop: 12, paddingTop: 16, borderTop: `1px solid ${oracle.border}` }}>
          <IdentityDomainNameField />
          {identityDomains ? identityDomains.length > 0 ? <ul aria-label="Generated identity domains" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {identityDomains.map((domain) => <li key={domain.id} style={{ padding: '12px 0', borderTop: `1px solid ${oracle.border}` }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <strong style={{ fontSize: 14, overflowWrap: 'anywhere', minWidth: 0 }}>{domain.items[0].name}</strong>
                <span style={{ ...form.help, flex: '0 0 auto' }}>{`${domain.items.length - 1} group${domain.items.length === 2 ? '' : 's'}`}</span>
              </div>
              {domain.items.length > 1 ? <ul aria-label={`Groups in ${domain.items[0].name}`} style={{ margin: '12px 0 0', paddingLeft: 20, fontSize: 14, lineHeight: 1.6, overflowWrap: 'anywhere' }}>
                {domain.items.slice(1).map((group) => <li key={group.key}>{group.name}</li>)}
              </ul> : <p style={{ ...form.help, marginTop: 8 }}>No groups in this domain.</p>}
            </li>)}
          </ul> : <p style={form.help}>No identity domains in this configuration.</p>
            : <p role="status" style={form.help}>{identityDomainsLoading ? 'Preparing identity domains and IAM policies...'
              : regional ? 'Open the Home Region design to review its identity domains and IAM policies.'
              : 'Complete the configuration to preview its identity domains and IAM policies.'}</p>}
          {identityInventory?.iamPolicies && <>
            <h3 style={{ ...form.label, marginTop: 16 }}>IAM policies</h3>
            {identityInventory.iamPolicies.length ? <>
              {regional && <p style={form.help}>Policies from the linked Home Region design.</p>}
              <ul aria-label="Generated IAM policies" style={{ paddingLeft: 20, fontSize: 14, lineHeight: 1.6, overflowWrap: 'anywhere' }}>
                {identityInventory.iamPolicies.map((policy) => <li key={policy.key}>{policy.name}</li>)}
              </ul>
            </> : <p style={form.help}>No IAM policies in this configuration.</p>}
          </>}
        </div>
      </div>
    </section>
  );
}
