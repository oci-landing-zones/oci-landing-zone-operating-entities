import React, { useState } from 'react';
import EnvironmentsSection from './EnvironmentsSection';
import { useWizard } from '../wizardContext';
import FieldError from '../../components/FieldError';
import InfoButton from '../../components/InfoButton';
import { fieldErrorProps } from '../../services/fieldErrors';
import { oracle } from '../../theme';
import {
  findRegion, getDefaultRegionForRealm, getRegionsForRealm, REALM_OPTIONS, regionShortNameError,
} from '../../services/regions';
import { foundationDeploymentStacks, foundationRegionErrors, tenancyHomeRegionFor } from '../../services/deploymentTopology';
import type { FoundationConfig } from '../../model/types';
import { s as form } from './networkEditorStyles';

const s: Record<string, React.CSSProperties> = {
  col:     form.col,
  panel:   form.panel,
  accent:  { height: 3, background: oracle.red, borderRadius: '8px 8px 0 0' },
  body:    { padding: 20 },
  title:   form.title,
  sectionHeading: { ...form.docH, margin: '0 0 12px' },
  sectionDivider: { marginTop: 20, paddingTop: 16, borderTop: `1px solid ${oracle.border}` },
  help:    form.help,
  locationGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 16rem), 1fr))', gap: 14, marginBottom: 14 },
  label:   form.label,
  regionLabelRow: { display: 'flex', alignItems: 'center', gap: 4, minHeight: 32, marginBottom: 6 },
  input:   form.input,
  field:   { marginBottom: 14 },
};

function RegionReferenceLink({ region }: { region: 'Home' | 'Primary' }) {
  return <a className="guide-link" href={`${import.meta.env.BASE_URL}reference/regions`} target="_blank" rel="noopener noreferrer"
    aria-label={`View region reference for ${region} region (opens in a new tab)`} title="View region reference"
    style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 32, flexShrink: 0, borderRadius: 4 }}>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  </a>;
}

function RegionField({ id, label, reference, placeholder, value, options, onChange, error, disabled, helpId }: {
  id: string;
  label: string;
  reference?: 'Home' | 'Primary';
  placeholder: string;
  value: string;
  options: ReturnType<typeof getRegionsForRealm>;
  onChange: (region: string) => void;
  error: string | null;
  disabled?: boolean;
  helpId?: string;
}) {
  const errorId = `${id}-error`;
  return <div>
    <div style={s.regionLabelRow}>
      <label style={{ ...s.label, marginBottom: 0 }} htmlFor={id}>{label}</label>
      {reference && <RegionReferenceLink region={reference} />}
    </div>
    <select id={id} required disabled={disabled} value={value}
      onChange={(event) => onChange(event.target.value)} {...fieldErrorProps(errorId, error, helpId)}>
      <option value="">{placeholder}</option>
      {options.map((region) => <option key={region.id} value={region.id}>{region.id}</option>)}
    </select>
    <FieldError id={errorId} error={error} />
  </div>;
}

export default function FoundationStep({ name, onNameChange, onNameBlur, nameError, primaryDesigns = [], onUsePrimary, onConfigureSecondary, deploymentError }: {
  name: string;
  onNameChange: (name: string) => void;
  onNameBlur: () => void;
  nameError?: string | null;
  primaryDesigns?: { id: string; name: string; realm: string; region: string; secondaryRegion?: string }[];
  onUsePrimary?: (id: string, secondaryRegion: string) => void;
  onConfigureSecondary?: () => void;
  deploymentError?: string | null;
}) {
  const { model, setField, homeSource } = useWizard();
  const f = model.foundation;
  const regional = f.stackScope === 'regional';

  const [choosePrimary, setChoosePrimary] = useState(false);
  const [primaryId, setPrimaryId] = useState('');
  const [existingSecondaryRegion, setExistingSecondaryRegion] = useState<string>();
  const selectedPrimary = primaryDesigns.find((primary) => primary.id === primaryId);
  const selectedSecondaryRegion = existingSecondaryRegion ?? selectedPrimary?.secondaryRegion ?? '';
  const deploymentType = regional ? 'secondary-existing' : f.deploymentMode ?? (f.drRegion ? 'primary-secondary' : 'primary-only');

  const regionOptions = getRegionsForRealm(f.realm);
  const tenancyHomeRegion = tenancyHomeRegionFor(homeSource?.model?.foundation ?? f);
  const foundation = { ...f, tenancyHomeRegion };
  const errors = foundationRegionErrors(foundation);
  const shortNameError = regionShortNameError(f.regionShortName);
  const hasSecondary = regional || deploymentType === 'primary-secondary';
  const regionsReady = !errors.tenancyHomeRegion && !errors.primaryRegion && !errors.secondaryRegion;
  const stackCount = foundationDeploymentStacks(foundation).length;
  const deploymentSummary = regionsReady
    ? `${hasSecondary ? '2 Studio configurations' : '1 Studio configuration'} · ${stackCount} deployment stack${stackCount === 1 ? '' : 's'}`
    : null;

  function setFoundation(patch: Partial<FoundationConfig>) {
    const legacySecondary = !regional && !f.deploymentMode && !!f.drRegion;
    setField('foundation', {
      ...f,
      ...(legacySecondary ? { deploymentMode: 'primary-secondary' } : {}),
      ...patch,
    });
  }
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
  function onRealm(realm: string) {
    const defaultRegion = getDefaultRegionForRealm(realm);
    setFoundation({ realm, region: regional ? '' : defaultRegion?.id ?? '',
      regionShortName: regional ? '' : defaultRegion?.shortName ?? '',
      tenancyHomeRegion: defaultRegion?.id ?? '', homeRegion: undefined, drRegion: undefined });
  }
  function onRegion(region: string) {
    setFoundation({ region, regionShortName: findRegion(f.realm, region)?.shortName ?? '', tenancyHomeRegion,
      ...(region === f.drRegion ? { drRegion: undefined } : {}) });
  }

  const deploymentSelector = <select id="lz-deployment-type" disabled={!!homeSource} value={deploymentType} onChange={(event) => onDeploymentType(event.target.value)} aria-describedby="lz-deployment-type-help">
    <option value="primary-only">Only Primary</option>
    <option value="primary-secondary">Primary + Secondary</option>
    {regional && <option value="secondary-existing" hidden>Secondary (DR)</option>}
  </select>;

  if (choosePrimary && !homeSource) return <div className="studio-foundation-step" style={s.col}><section style={s.panel}><div style={s.body}>
    <h2 style={s.title}>Foundation</h2>
    <button type="button" style={form.addBtn} onClick={() => setChoosePrimary(false)}>Back to Foundation</button>
    <p style={s.help}>Choose a saved Home and Primary Studio configuration. Studio will open a separate linked Secondary (DR) Studio configuration and retain this configuration.</p>
    <label style={{ ...s.label, marginTop: 16 }} htmlFor="lz-existing-primary">Existing primary</label>
    <select id="lz-existing-primary" value={primaryId} onChange={(event) => { setPrimaryId(event.target.value); setExistingSecondaryRegion(undefined); }}>
      <option value="">Select a saved Primary Studio configuration</option>
      {primaryDesigns.map((design) => <option key={design.id} value={design.id}>{design.name}</option>)}
    </select>
    {selectedPrimary && <>
      <label style={{ ...s.label, marginTop: 16 }} htmlFor="lz-existing-secondary-region">Secondary region (input 3)</label>
      <select id="lz-existing-secondary-region" value={selectedSecondaryRegion} onChange={(event) => setExistingSecondaryRegion(event.target.value)}>
        <option value="">Select secondary deployment region</option>
        {getRegionsForRealm(selectedPrimary.realm).filter((region) => region.id !== selectedPrimary.region).map((region) => <option key={region.id} value={region.id}>{region.id}</option>)}
      </select>
      <p style={s.help}>Studio updates the Home and Primary Studio configuration for this Secondary region. If its Primary deployment stack already exists, review and apply the updated deployment files before deploying Secondary.</p>
    </>}
    {!primaryDesigns.length && <p style={s.help}>Create or import a Home and Primary Studio configuration first.</p>}
    <button type="button" style={{ ...form.addBtn, marginTop: 14 }} disabled={!selectedPrimary || !findRegion(selectedPrimary.realm, selectedSecondaryRegion) || selectedSecondaryRegion === selectedPrimary.region || !onUsePrimary} onClick={() => onUsePrimary?.(primaryId, selectedSecondaryRegion)}>Configure secondary deployment</button>
    <FieldError id="lz-deployment-error" error={deploymentError} />
  </div></section></div>;

  return (
    <div className="studio-foundation-step" style={s.col}>
      <section style={s.panel} aria-labelledby="lz-general-title">
        <div style={s.accent} />
        <div style={s.body}>
          <h2 id="lz-general-title" style={s.title}>General</h2>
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
        </div>
      </section>
      <section style={s.panel} aria-labelledby="lz-deployment-title">
        <div style={s.accent} />
        <div style={s.body}>
          <h2 id="lz-deployment-title" style={s.title}>Deployment</h2>
          <p style={form.intro}>Review the deployment type, then choose the OCI location.</p>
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
            <RegionField id="lz-tenancy-home-region" label="Home region (input 1)" reference="Home"
              placeholder="Select tenancy home region" value={tenancyHomeRegion} options={regionOptions}
              onChange={(region) => setFoundation({ tenancyHomeRegion: region })} disabled={!!homeSource}
              error={errors.tenancyHomeRegion} helpId="lz-region-help" />
            <RegionField id={regional ? 'lz-home-region' : 'lz-region'} label="Primary region (input 2)" reference="Primary"
              placeholder="Select primary region" value={regional ? f.homeRegion ?? '' : f.region}
              options={regional ? regionOptions.filter((region) => region.id !== f.region) : regionOptions}
              onChange={regional ? (region) => setFoundation({ homeRegion: region, homeRegionShortName: undefined, tenancyHomeRegion }) : onRegion}
              disabled={regional && !!homeSource} error={errors.primaryRegion} helpId="lz-region-help" />
            {hasSecondary && <RegionField id={regional ? 'lz-region' : 'lz-dr-region'} label="Secondary region (input 3)"
              placeholder="Select secondary region" value={regional ? f.region : f.drRegion ?? ''}
              options={regionOptions.filter((region) => region.id !== (regional ? f.homeRegion : f.region))}
              onChange={regional ? onRegion : (region) => setFoundation({ drRegion: region || undefined })}
              error={errors.secondaryRegion} helpId={regional ? 'lz-region-help' : 'lz-dr-region-help'} />}
            <div>
              <label style={s.label} htmlFor="lz-region-short-name">{regional ? 'Secondary region short name' : 'Primary region short name'}</label>
              <input id="lz-region-short-name" style={s.input} value={f.regionShortName}
                onChange={(event) => setFoundation({ regionShortName: event.target.value })}
                {...fieldErrorProps('lz-region-short-name-error', shortNameError)} maxLength={3} placeholder="e.g. fra" />
              <FieldError id="lz-region-short-name-error" error={shortNameError} />
            </div>
          </div>
          {deploymentSummary && <p role="status" aria-label="Deployment summary" style={{ ...s.help, color: oracle.ink, marginBottom: 14 }}>
            <strong>{deploymentSummary}</strong>
          </p>}
          <p id="lz-region-help" style={s.help}>
            <strong>Home region:</strong> Your tenancy's Home region, where global resources are managed. Terraform automatically detects the tenancy's actual Home region during deployment.<br />
            <strong>Primary region:</strong> The region where this landing zone's regional resources are deployed. Home and Primary may be the same region. Create and run the Primary deployment stack in this region.
            {hasSecondary && <><br /><strong>Secondary region:</strong> The region where disaster recovery resources are deployed. It must be different from the Primary region.</>}
          </p>
          {!regional && hasSecondary && (
            <section aria-labelledby="lz-dr-configuration-title" style={s.sectionDivider}>
              <h3 id="lz-dr-configuration-title" style={s.sectionHeading}>Disaster recovery</h3>
              <p id="lz-dr-region-help" style={s.help}>Requires <strong>two linked Studio configurations</strong>, each with its own deployment files.</p>
              <ol style={{ margin: '14px 0', paddingLeft: 20, display: 'grid', gap: 14, fontSize: 13, lineHeight: 1.5 }}>
                <li>
                  <strong>Complete Home and Primary</strong>
                  <p style={{ ...s.help, marginTop: 4 }}>Complete this Studio configuration before continuing to Secondary.</p>
                </li>
                <li>
                  <strong>Configure Secondary (DR)</strong>
                  <p style={{ ...s.help, marginTop: 4 }}>Create or open the linked Secondary (DR) Studio configuration and complete its settings.</p>
                  <button type="button" style={{ ...form.addBtn, marginTop: 8 }} disabled={!regionsReady || !!shortNameError || !onConfigureSecondary} onClick={onConfigureSecondary}>Configure secondary deployment</button>
                </li>
              </ol>
              <p style={s.help}>You can also access Secondary from "Your Landing Zones" using <strong>Create DR</strong> or <strong>Edit DR</strong>.</p>
            </section>
          )}
          <FieldError id="lz-deployment-error" error={deploymentError} />
        </div>
      </section>
      <EnvironmentsSection />
    </div>
  );
}
