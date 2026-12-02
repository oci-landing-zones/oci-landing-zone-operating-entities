import type React from 'react';
import EnvironmentsSection from './EnvironmentsSection';
import { useWizard } from '../wizardContext';
import FieldError from '../../components/FieldError';
import InfoButton from '../../components/InfoButton';
import { fieldErrorProps } from '../../services/fieldErrors';
import { oracle } from '../../theme';
import {
  findRegion, getDefaultRegionForRealm, getRegionsForRealm, REALM_OPTIONS, regionShortNameError,
} from '../../services/regions';
import type { FoundationConfig } from '../../model/types';
import { s as form } from './networkEditorStyles';

const s: Record<string, React.CSSProperties> = {
  col:     form.col,
  panel:   form.panel,
  accent:  { height: 3, background: oracle.red, borderRadius: '8px 8px 0 0' },
  body:    { padding: 20 },
  title:   form.title,
  help:    form.help,
  twoCol:  { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 },
  locationGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 14, marginBottom: 14 },
  label:   form.label,
  input:   form.input,
  field:   { marginBottom: 14 },
};

export default function FoundationStep({ name, onNameChange, onNameBlur, nameError }: {
  name: string;
  onNameChange: (name: string) => void;
  onNameBlur: () => void;
  nameError?: string | null;
}) {
  const { model, setField, homeSource } = useWizard();
  const f = model.foundation;
  const regional = f.stackScope === 'regional';
  const regionOptions = getRegionsForRealm(f.realm);
  const regionError = !findRegion(f.realm, f.region) ? 'Select a region in this realm.' : null;
  const shortNameError = regionShortNameError(f.regionShortName);
  const homeRegionError = regional && (!findRegion(f.realm, f.homeRegion ?? '') || f.homeRegion === f.region)
    ? 'Select a Home Region different from the DR region.' : null;

  function setFoundation(patch: Partial<FoundationConfig>) {
    setField('foundation', { ...f, ...patch });
  }
  function setDeploymentType(stackScope: 'complete' | 'regional') {
    const region = stackScope === 'complete' && !f.region ? getDefaultRegionForRealm(f.realm) : undefined;
    setFoundation({ stackScope,
      ...(region ? { region: region.id, regionShortName: region.shortName } : {}) });
  }
  function onRealm(realm: string) {
    const def = getDefaultRegionForRealm(realm);
    setFoundation({ realm, region: regional ? '' : def?.id ?? '', regionShortName: regional ? '' : def?.shortName ?? '',
      homeRegion: undefined, drRegion: undefined });
  }
  function onRegion(region: string) {
    const r = findRegion(f.realm, region);
    setFoundation({ region, regionShortName: r?.shortName ?? '',
      ...(region === f.drRegion ? { drRegion: undefined } : {}) });
  }

  return (
    <div style={s.col}>
      <section style={s.panel}>
        <div style={s.accent} />
        <div style={s.body}>
          <h2 style={s.title}>Foundation</h2>
          <p style={form.intro}>Choose the deployment type and OCI location.</p>
          <div style={s.field}>
            <label style={s.label} htmlFor="saved-lz-name">Design name</label>
            <input
              id="saved-lz-name"
              style={s.input}
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              onBlur={onNameBlur}
              aria-invalid={!!nameError}
              aria-describedby={`saved-lz-name-help${nameError ? ' saved-lz-name-error' : ''}`}
            />
            <div id="saved-lz-name-help" style={{ ...s.help, marginTop: 6 }}>Used for saved designs and download filenames. OCI resource names are generated separately.</div>
            <FieldError id="saved-lz-name-error" error={nameError} />
          </div>
          <div style={s.twoCol} className="foundation-two-col">
            <div>
              <label style={s.label} htmlFor="lz-realm">Realm</label>
              <select id="lz-realm" value={f.realm} disabled={!!homeSource} onChange={(e) => onRealm(e.target.value)} aria-describedby="lz-realm-help">
                {REALM_OPTIONS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
              </select>
              <div id="lz-realm-help" style={{ ...s.help, marginTop: 6 }}>Use the realm that contains your tenancy.</div>
            </div>
            <div>
              <div className="studio-info-heading"><label style={s.label} htmlFor="lz-deployment-type">Deployment type</label>
                <InfoButton title="Deployment type"><p><strong>Home Region</strong> creates compartments, IAM and governance, along with resources in the selected region.</p><p><strong>DR</strong> creates recovery resources in another region and reuses the Home Region's compartments, IAM and governance. Use matching environment names. Review lists the required Home Region dependency outputs.</p><p>Changing this field keeps the inputs already in your design. It does not deploy or copy running resources.</p></InfoButton>
              </div>
              <select id="lz-deployment-type" value={f.stackScope ?? 'complete'} disabled={!!homeSource} onChange={(event) => setDeploymentType(event.target.value as 'complete' | 'regional')} aria-describedby="lz-deployment-type-help">
                <option value="complete">Home Region</option>
                <option value="regional">DR</option>
              </select>
              <div id="lz-deployment-type-help" style={{ ...s.help, marginTop: 6 }}>{regional
                ? 'DR creates recovery resources in another region. It reuses the compartments, IAM and governance from your Home Region deployment.'
                : 'Home Region creates compartments, IAM and governance, plus resources in the selected region.'}</div>
            </div>
          </div>
          <div style={s.locationGrid} className="foundation-location-grid">
            <div>
              <label style={s.label} htmlFor="lz-region">{regional ? 'DR region' : 'Region'}</label>
              <select id="lz-region" {...fieldErrorProps('lz-region-error', regionError)} value={f.region} onChange={(e) => onRegion(e.target.value)}>
                {regional && <option value="">Select region</option>}
                {regionOptions.filter((region) => !regional || region.id !== f.homeRegion).map((r) => (
                  <option key={r.id} value={r.id}>{r.id}</option>
                ))}
              </select>
              <FieldError id="lz-region-error" error={regionError} />
            </div>
            <div>
              <label style={s.label} htmlFor="lz-region-short-name">Region short name</label>
              <input id="lz-region-short-name" style={s.input} value={f.regionShortName}
                onChange={(event) => setFoundation({ regionShortName: event.target.value })}
                {...fieldErrorProps('lz-region-short-name-error', shortNameError)} maxLength={3} placeholder="e.g. fra" />
              <FieldError id="lz-region-short-name-error" error={shortNameError} />
            </div>
            <div>
              <label style={s.label} htmlFor={regional ? 'lz-home-region' : 'lz-dr-region'}>{regional ? 'Home Region' : 'DR region'}</label>
              {regional ? <><select id="lz-home-region" {...fieldErrorProps('lz-home-region-error', homeRegionError)} disabled={!!homeSource} value={f.homeRegion ?? ''} onChange={(event) => setFoundation({ homeRegion: event.target.value })}>
                <option value="">Select region</option>
                {regionOptions.filter((region) => region.id !== f.region).map((region) => <option key={region.id} value={region.id}>{region.id}</option>)}
              </select><FieldError id="lz-home-region-error" error={homeRegionError} /></> : <select id="lz-dr-region" value={f.drRegion ?? ''} onChange={(event) => setFoundation({ drRegion: event.target.value || undefined })} aria-describedby="lz-dr-region-help">
                <option value="">No DR region</option>
                {regionOptions.filter((region) => region.id !== f.region).map((region) => <option key={region.id} value={region.id}>{region.id}</option>)}
              </select>}
            </div>
          </div>
          {!regional && <p id="lz-dr-region-help" style={s.help}>Selecting a DR region allows its Object Storage service to use this landing zone's encryption keys. Create the DR deployment separately.</p>}
        </div>
      </section>
      <EnvironmentsSection />
    </div>
  );
}
