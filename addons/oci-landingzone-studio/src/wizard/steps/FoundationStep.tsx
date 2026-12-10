import React, { useState } from 'react';
import EnvironmentsSection from './EnvironmentsSection';
import { IdentityDomainNameField } from './IamStep';
import Switch from '../../components/Switch';
import { useWizard } from '../wizardContext';
import FieldError from '../../components/FieldError';
import InfoButton from '../../components/InfoButton';
import { fieldErrorProps } from '../../services/fieldErrors';
import { oracle } from '../../theme';
import {
  findRegion, getDefaultRegionForRealm, getRegionsForRealm, REALM_OPTIONS, regionShortNameError,
} from '../../services/regions';
import { deploymentRegions, deploymentRegionShortNames, foundationDeploymentStacks, foundationRegionErrors } from '../../services/deploymentTopology';
import { findLinkedSecondary, subscribeToDesigns } from '../../services/lzStore';
import type { FoundationConfig } from '../../model/types';
import { s as form } from './networkEditorStyles';

const s: Record<string, React.CSSProperties> = {
  body:    { paddingBlock: 16 },
  sectionHeading: { ...form.docH, fontSize: 16, margin: '0 0 12px' },
  sectionDivider: { marginTop: 20, paddingTop: 16, borderTop: `1px solid ${oracle.border}` },
  help:    form.help,
  locationGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 16rem), 1fr))', gap: 14, marginBottom: 14 },
  label:   form.label,
  regionLabelRow: { display: 'flex', alignItems: 'center', gap: 4, minHeight: 32, marginBottom: 6 },
  input:   form.input,
  field:   { marginBottom: 14 },
};

function RegionReferenceLink() {
  return <a className="guide-link" href={`${import.meta.env.BASE_URL}reference/regions`} target="_blank" rel="noopener noreferrer"
    aria-label="View region reference (opens in a new tab)"
    style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 28, verticalAlign: 'middle', borderRadius: 4 }}>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
    Region reference
  </a>;
}

function RegionField({ id, label, placeholder, value, options, onChange, error, disabled, helpId, children }: {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  options: ReturnType<typeof getRegionsForRealm>;
  onChange: (region: string) => void;
  error: string | null;
  disabled?: boolean;
  helpId?: string;
  children: React.ReactNode;
}) {
  const errorId = `${id}-error`;
  return <div className="deployment-region-fields">
    <div>
      <div style={s.regionLabelRow}>
        <label style={{ ...s.label, marginBottom: 0 }} htmlFor={id}>{label}<sup aria-hidden="true"> *</sup></label>
      </div>
      <select id={id} required disabled={disabled} value={value}
        onChange={(event) => onChange(event.target.value)} {...fieldErrorProps(errorId, error, helpId)}>
        <option value="">{placeholder}</option>
        {options.map((region) => <option key={region.id} value={region.id}>{region.id}</option>)}
      </select>
      <FieldError id={errorId} error={error} />
    </div>
    {children}
  </div>;
}

function RegionShortNameField({ id, label, value, onChange, error = null }: {
  id: string;
  label: string;
  value: string;
  onChange?: (value: string) => void;
  error?: string | null;
}) {
  const errorId = `${id}-error`;
  return <div>
    <label style={s.label} htmlFor={id}>{label}</label>
    <input id={id} style={s.input} value={value} readOnly={!onChange}
      onChange={onChange && ((event) => onChange(event.target.value))}
      {...fieldErrorProps(errorId, error)} maxLength={3} />
    <FieldError id={errorId} error={error} />
  </div>;
}

function useFoundationFields() {
  const { model, setField, homeSource } = useWizard();
  const f = model.foundation;
  const regional = f.stackScope === 'regional';
  function setFoundation(patch: Partial<FoundationConfig>) {
    const legacySecondary = !regional && !f.deploymentMode && !!f.drRegion;
    setField('foundation', {
      ...f,
      ...(legacySecondary ? { deploymentMode: 'primary-secondary' } : {}),
      ...patch,
    });
  }
  return { f, regional, homeSource, setFoundation, setField };
}

export default function FoundationStep({ name, onNameChange, onNameBlur, nameError }: {
  name: string;
  onNameChange: (name: string) => void;
  onNameBlur: () => void;
  nameError?: string | null;
}) {
  const { f, regional, homeSource, setFoundation, setField } = useFoundationFields();
  function onRealm(realm: string) {
    const defaultRegion = getDefaultRegionForRealm(realm);
    setFoundation({ realm, region: regional ? '' : defaultRegion?.id ?? '',
      regionShortName: regional ? '' : defaultRegion?.shortName ?? '',
      tenancyHomeRegion: defaultRegion?.id ?? '', homeRegion: undefined, drRegion: undefined });
  }

  return (
    <div style={s.body}>
      <section aria-labelledby="lz-general-title">
        <h3 id="lz-general-title" style={s.sectionHeading}>General</h3>
        <div style={s.field}>
          <label style={s.label} htmlFor="saved-lz-name">Configuration name</label>
          <input
            id="saved-lz-name"
            style={s.input}
            value={name}
            onChange={(e) => onNameChange(e.target.value)}
            onBlur={onNameBlur}
            aria-invalid={!!nameError}
            aria-describedby={`saved-lz-name-help${nameError ? ' saved-lz-name-error' : ''}`}
          />
          <div id="saved-lz-name-help" style={{ ...s.help, marginTop: 6 }}>Used to identify this Studio configuration and name downloaded files. OCI resource names are generated separately.</div>
          <FieldError id="saved-lz-name-error" error={nameError} />
        </div>
        <div>
          <label style={s.label} htmlFor="lz-realm">Realm</label>
          <select id="lz-realm" value={f.realm} disabled={!!homeSource} onChange={(e) => onRealm(e.target.value)} aria-describedby="lz-realm-help">
            {REALM_OPTIONS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
          <div id="lz-realm-help" style={{ ...s.help, marginTop: 6 }}>Use the realm that contains your tenancy.</div>
        </div>
        <div style={{ marginTop: 14 }}>
          <div className="studio-info-heading"><label style={s.label} htmlFor="lz-cis-level">CIS benchmark level</label>
            <InfoButton title="CIS benchmark level">
              <p><strong>Level 1 — Standard baseline.</strong> Reduces the attack surface with lower operational complexity. Studio includes the common IAM, network, security and monitoring controls without generating customer-managed encryption keys.</p>
              <p><strong>Level 2 — Stronger protection.</strong> Adds stricter controls and, in Studio, Vaults and customer-managed encryption keys for applicable resources. Your team must manage key access, rotation and recovery, and check workload compatibility.</p>
              <p><strong>How to choose:</strong> Prefer Level 2 when stronger protection or your organization’s requirements call for it and your team can operate the keys. Choose Level 1 when your organization accepts the less restrictive baseline in exchange for simpler operations. Validate the deployed configuration against the required benchmark.</p>
              <p><a className="guide-link" href="https://www.cisecurity.org/cis-benchmarks/cis-benchmarks-faq" target="_blank" rel="noreferrer">About CIS benchmark profiles</a></p>
            </InfoButton>
          </div>
          <select
            id="lz-cis-level"
            value={f.cisLevel}
            onChange={(e) => setField('foundation', { ...f, cisLevel: Number(e.target.value) as 1 | 2 })}
          >
            <option value={2}>Level 2</option>
            <option value={1}>Level 1</option>
          </select>
        </div>
      </section>
      {regional && !homeSource && <section aria-labelledby="secondary-settings-heading" style={s.sectionDivider}>
        <h3 id="secondary-settings-heading" style={s.sectionHeading}>Secondary settings</h3>
        <IdentityDomainNameField id="secondary-identity-domain-name" label="Existing identity domain name" />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <strong style={s.label}>Vulnerability Scanning (VSS)</strong>
          <Switch checked={f.vulnerabilityScanningEnabled !== false} ariaLabel="Enable Vulnerability Scanning in Secondary"
            label={f.vulnerabilityScanningEnabled !== false ? 'On' : 'Off'} describedBy="secondary-scanning-help"
            onChange={(enabled) => setFoundation({ vulnerabilityScanningEnabled: enabled })} />
        </div>
        <p id="secondary-scanning-help" style={s.help}>Include the host scanning recipe and target in the Secondary region.</p>
      </section>}
      <EnvironmentsSection />
    </div>
  );
}

const deploymentLabels = {
  'primary-only': 'Only Primary',
  'primary-secondary': 'Primary + Secondary',
  'secondary-existing': 'Secondary (DR)',
};

function deploymentTypeFor(foundation: FoundationConfig, hasSecondary: boolean) {
  if (foundation.stackScope === 'regional') return 'secondary-existing';
  return hasSecondary ? 'primary-secondary' : 'primary-only';
}

export function DeploymentDescription() {
  const { model, homeSource } = useWizard();
  const f = model.foundation;
  const { home, primary, secondary, hasSecondary } = deploymentRegions(f, homeSource?.model?.foundation);
  const shortNames = deploymentRegionShortNames(f, homeSource?.model?.foundation);
  const mode = deploymentTypeFor(f, hasSecondary);
  return (
    <dl id="lz-deployment-description" className="foundation-facts">
      <div><dt>Deployment mode</dt><dd>{deploymentLabels[mode]}{mode === 'primary-only' && ' (default)'}</dd></div>
      <div className="deployment-region-fact"><dt>Home region</dt><dd>{home || 'Select a region'}</dd>
        <dd className="deployment-region-code"><span>Short name</span> {shortNames.home || '—'}</dd></div>
      {home && primary && primary !== home && <div className="deployment-region-fact"><dt>Primary region</dt><dd>{primary}</dd>
        <dd className="deployment-region-code"><span>Short name</span> {shortNames.primary || '—'}</dd></div>}
      <div className={hasSecondary && secondary ? 'deployment-region-fact foundation-fact-full' : 'deployment-region-fact'}>
        <dt>Disaster recovery</dt>
        {hasSecondary && secondary
          ? <dd className="deployment-secondary-value"><span>Secondary region:</span>{' '}<span>{secondary}</span></dd>
          : <dd>{hasSecondary ? 'Select a secondary region' : 'Not included'}</dd>}
        {hasSecondary && <dd className="deployment-region-code"><span>Short name</span> {shortNames.secondary || '—'}</dd>}</div>
    </dl>
  );
}

export function DeploymentSection({ currentDesignId, primaryDesigns = [], onUsePrimary, onConfigureSecondary, deploymentError }: {
  currentDesignId?: string;
  primaryDesigns?: { id: string; name: string; realm: string; region: string; secondaryRegion?: string }[];
  onUsePrimary?: (id: string, secondaryRegion: string) => void;
  onConfigureSecondary?: () => void;
  deploymentError?: string | null;
}) {
  const { f, regional, homeSource, setFoundation } = useFoundationFields();
  const [choosePrimary, setChoosePrimary] = useState(false);
  const [primaryId, setPrimaryId] = useState('');
  const [existingSecondaryRegion, setExistingSecondaryRegion] = useState<string>();
  const selectedPrimary = primaryDesigns.find((primary) => primary.id === primaryId);
  const selectedSecondaryRegion = existingSecondaryRegion ?? selectedPrimary?.secondaryRegion ?? '';
  const actionPrimaryId = choosePrimary ? selectedPrimary?.id : !regional ? currentDesignId : undefined;
  const actionRegion = choosePrimary ? selectedSecondaryRegion : f.drRegion;
  const readLinkedSecondary = () => !!(actionPrimaryId && actionRegion &&
    (findLinkedSecondary(actionPrimaryId, actionRegion) || findLinkedSecondary(actionPrimaryId, '')));
  const hasLinkedSecondary = React.useSyncExternalStore(subscribeToDesigns, readLinkedSecondary, readLinkedSecondary);
  const secondaryActionLabel = hasLinkedSecondary ? 'Open Secondary configuration' : 'Configure secondary deployment';
  const linkedHome = homeSource?.model?.foundation;
  const { home: tenancyHomeRegion, primary, secondary, hasSecondary } = deploymentRegions(f, linkedHome);
  const shortNames = deploymentRegionShortNames(f, linkedHome);
  const deploymentType = deploymentTypeFor(f, hasSecondary);
  const regionOptions = getRegionsForRealm(f.realm);
  const errors = foundationRegionErrors(f, linkedHome);
  const shortNameError = regionShortNameError(f.regionShortName);
  const regionsReady = !errors.tenancyHomeRegion && !errors.primaryRegion && !errors.secondaryRegion;
  const stackCount = foundationDeploymentStacks(f, linkedHome).length;
  const deploymentSummary = regionsReady
    ? `${hasSecondary ? '2 Studio configurations' : '1 Studio configuration'} · ${stackCount} deployment ORM stack${stackCount === 1 ? '' : 's'}`
    : null;

  function onDeploymentType(value: string) {
    if (value !== 'primary-only' && value !== 'primary-secondary') return;
    const savedPrimary = regional ? findRegion(f.realm, f.homeRegion ?? '') : null;
    const primary = regional ? savedPrimary ?? getDefaultRegionForRealm(f.realm) : null;
    setFoundation({
      stackScope: 'complete',
      deploymentMode: value,
      tenancyHomeRegion,
      ...(primary ? {
        region: primary.id,
        regionShortName: savedPrimary ? f.homeRegionShortName ?? primary.shortName : primary.shortName,
      } : {}),
      homeRegion: undefined,
      homeRegionShortName: undefined,
      drRegion: value === 'primary-only' ? undefined : regional ? f.region : f.drRegion,
    });
  }
  function onRegion(region: string) {
    setFoundation({ region, regionShortName: findRegion(f.realm, region)?.shortName ?? '', tenancyHomeRegion,
      ...(region === f.drRegion ? { drRegion: undefined } : {}) });
  }

  const deploymentSelector = <select id="lz-deployment-type" disabled={!!homeSource} value={deploymentType} onChange={(event) => onDeploymentType(event.target.value)} aria-describedby="lz-deployment-description lz-deployment-type-help">
    <option value="primary-only">{deploymentLabels['primary-only']}</option>
    <option value="primary-secondary">{deploymentLabels['primary-secondary']}</option>
    {regional && <option value="secondary-existing" hidden>{deploymentLabels['secondary-existing']}</option>}
  </select>;

  if (choosePrimary && !homeSource) return <div style={s.body}>
    <button type="button" style={form.addBtn} onClick={() => setChoosePrimary(false)}>Back to deployment settings</button>
    <p style={s.help}>Choose a saved Home and Primary Studio configuration. Studio will open a separate linked Secondary (DR) Studio configuration and retain this configuration.</p>
    <label style={{ ...s.label, marginTop: 16 }} htmlFor="lz-existing-primary">Existing primary</label>
    <select id="lz-existing-primary" value={primaryId} onChange={(event) => { setPrimaryId(event.target.value); setExistingSecondaryRegion(undefined); }}>
      <option value="">Select a saved Primary Studio configuration</option>
      {primaryDesigns.map((design) => <option key={design.id} value={design.id}>{design.name}</option>)}
    </select>
    {selectedPrimary && <>
      <label style={{ ...s.label, marginTop: 16 }} htmlFor="lz-existing-secondary-region">Secondary region (input 3)<sup aria-hidden="true"> *</sup></label>
      <select id="lz-existing-secondary-region" aria-describedby="lz-existing-secondary-help" value={selectedSecondaryRegion} onChange={(event) => setExistingSecondaryRegion(event.target.value)}>
        <option value="">Select secondary deployment region</option>
        {getRegionsForRealm(selectedPrimary.realm).filter((region) => region.id !== selectedPrimary.region).map((region) => <option key={region.id} value={region.id}>{region.id}</option>)}
      </select>
      <p id="lz-existing-secondary-help" style={s.help}><span aria-hidden="true">*</span> <RegionReferenceLink /><br />Studio updates the Home and Primary Studio configuration for this Secondary region. If its Primary deployment stack already exists, review and apply the updated deployment files before deploying Secondary.</p>
    </>}
    {!primaryDesigns.length && <p style={s.help}>Create or import a Home and Primary Studio configuration first.</p>}
    <button type="button" style={{ ...form.addBtn, marginTop: 14 }} disabled={!selectedPrimary || !findRegion(selectedPrimary.realm, selectedSecondaryRegion) || selectedSecondaryRegion === selectedPrimary.region || !onUsePrimary} onClick={() => onUsePrimary?.(primaryId, selectedSecondaryRegion)}>{secondaryActionLabel}</button>
    <FieldError id="lz-deployment-error" error={deploymentError} />
  </div>;

  return (
    <div style={s.body}>
      <div style={s.field}>
        <div className="studio-info-heading"><label style={s.label} htmlFor="lz-deployment-type">Deployment type</label>
          <InfoButton title="Deployment type"><p>The <strong>Home and Primary Studio configuration</strong> defines compartments, IAM, governance and regional resources. One Primary deployment stack creates global resources in Home and regional resources in Primary, even when the regions differ.</p><p>The <strong>Secondary (DR) Studio configuration</strong> defines recovery resources in another region and reuses the compartments, IAM and governance from Home and Primary. Use matching environment names. Review lists the deployment files and runtime dependencies required by the Secondary deployment stack.</p><p>Choose Only Primary to configure Home and Primary, or Primary + Secondary to add a linked Secondary (DR) Studio configuration.</p></InfoButton>
        </div>
        {deploymentSelector}
        <div id="lz-deployment-type-help" style={{ ...s.help, marginTop: 6 }}>{regional
          ? 'The Secondary (DR) Studio configuration reuses the compartments, IAM and governance defined in the Home and Primary Studio configuration.'
          : deploymentType === 'primary-secondary' ? 'Complete Home and Primary in this Studio configuration, then finish Secondary (DR) in its linked Studio configuration.' : 'Configure Home and Primary in this Studio configuration. Its deployment files include compartments, IAM, governance and regional resources.'}</div>
      </div>
      {regional && !homeSource && <button type="button" style={{ ...form.addBtn, marginTop: 12 }} onClick={() => setChoosePrimary(true)}>Choose saved primary</button>}
      <div style={s.locationGrid} className="foundation-location-grid">
        <RegionField id="lz-tenancy-home-region" label="Home region (input 1)"
          placeholder="Select tenancy home region" value={tenancyHomeRegion} options={regionOptions}
          onChange={(region) => setFoundation({ tenancyHomeRegion: region })} disabled={!!homeSource}
          error={errors.tenancyHomeRegion} helpId="lz-region-help">
          <RegionShortNameField id="lz-tenancy-home-short-name" label="Home region short name" value={shortNames.home} />
        </RegionField>
        <RegionField id={regional ? 'lz-home-region' : 'lz-region'} label="Primary region (input 2)"
          placeholder="Select primary region" value={primary ?? ''}
          options={regional ? regionOptions.filter((region) => region.id !== f.region) : regionOptions}
          onChange={regional ? (region) => setFoundation({ homeRegion: region, homeRegionShortName: undefined, tenancyHomeRegion }) : onRegion}
          disabled={regional && !!homeSource} error={errors.primaryRegion} helpId="lz-region-help">
          <RegionShortNameField id={regional ? 'lz-primary-region-short-name' : 'lz-region-short-name'}
            label="Primary region short name" value={regional ? shortNames.primary : f.regionShortName}
            onChange={regional ? undefined : (regionShortName) => setFoundation({ regionShortName })} error={regional ? null : shortNameError} />
        </RegionField>
        {hasSecondary && <RegionField id={regional ? 'lz-region' : 'lz-dr-region'} label="Secondary region (input 3)"
          placeholder="Select secondary region" value={secondary ?? ''}
          options={regionOptions.filter((region) => region.id !== primary)}
          onChange={regional ? onRegion : (region) => setFoundation({ drRegion: region || undefined })}
          disabled={regional && !!homeSource} error={errors.secondaryRegion}
          helpId={regional && homeSource ? 'lz-inherited-secondary-help' : regional ? 'lz-region-help' : 'lz-region-help lz-dr-region-help'}>
          {regional && homeSource && <p id="lz-inherited-secondary-help" style={s.help}>
            {homeSource.model ? 'The linked Primary configuration assigns this Secondary region in Foundations → Deployment.'
              : 'The linked Primary configuration is unavailable. Studio shows the last saved Secondary region.'}
          </p>}
          <RegionShortNameField id={regional ? 'lz-region-short-name' : 'lz-secondary-region-short-name'}
            label="Secondary region short name" value={regional ? f.regionShortName : shortNames.secondary}
            onChange={regional ? (regionShortName) => setFoundation({ regionShortName }) : undefined} error={regional ? shortNameError : null} />
        </RegionField>}
      </div>
      {deploymentSummary && <div className="deployment-stack-summary">
        <p role="status" aria-label="Deployment summary"><strong>{deploymentSummary}</strong></p>
        <table aria-label="ORM deployment stacks">
          <thead><tr><th scope="col">ORM stack</th><th scope="col">Runs in</th><th scope="col">Deploys</th></tr></thead>
          <tbody>
            <tr aria-current={!regional || undefined}>
              <th scope="row">Stack 1 · Primary{!regional && <small className="deployment-current">Current deployment</small>}</th>
              <td>{primary}</td>
              <td>{tenancyHomeRegion === primary
                ? 'Global and regional resources in this region (Home and Primary). ORM stack detects Home region automatically.'
                : <>Global resources in Home ({tenancyHomeRegion}) and regional resources in Primary ({primary}). ORM stack detects Home region automatically. Home and Primary can share a region.</>}</td>
            </tr>
            {hasSecondary && <tr aria-current={regional || undefined}>
              <th scope="row">Stack 2 · Secondary
                {regional ? <small className="deployment-current">Current deployment</small> : (
                  <button type="button" className="deployment-dr-action" title={secondaryActionLabel}
                    aria-label={`DR deployment: ${secondaryActionLabel}`} disabled={!!shortNameError || !onConfigureSecondary}
                    onClick={onConfigureSecondary}>DR deployment</button>
                )}
              </th>
              <td>{secondary}</td>
              <td>Recovery resources in a region other than Primary. Run after Stack 1.</td>
            </tr>}
          </tbody>
        </table>
      </div>}
      <p id="lz-region-help" style={s.help}>
        <span aria-hidden="true">*</span> <RegionReferenceLink />
      </p>
      {!regional && hasSecondary && (
        <section aria-labelledby="lz-dr-configuration-title" style={s.sectionDivider}>
          <h3 id="lz-dr-configuration-title" style={s.sectionHeading}>Disaster recovery</h3>
          <p id="lz-dr-region-help" style={s.help}>Requires <strong>two linked Studio configurations</strong>, each with its own deployment files.</p>
          <p style={s.help}>From “Your Landing Zones”, select <strong>Add Secondary</strong> on the Primary card to create a Secondary configuration. To open an existing one, select <strong>Open</strong> on its Secondary card.</p>
        </section>
      )}
      <FieldError id="lz-deployment-error" error={deploymentError} />
    </div>
  );
}
