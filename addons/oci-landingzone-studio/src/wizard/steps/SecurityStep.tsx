import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useWizard } from '../wizardContext';
import FieldError from '../../components/FieldError';
import { validateCloudGuard } from '../../services/cloudGuard';
import Switch from '../../components/Switch';
import InfoButton from '../../components/InfoButton';
import { s } from './networkEditorStyles';
import { oracle } from '../../theme';

function useSecurityDesign() {
  const { model, setField, homeSource } = useWizard();
  const f = model.foundation;
  const regional = f.stackScope === 'regional';
  const homeDesign = regional ? homeSource?.model : model;
  const recipe1Foundation = homeDesign?.foundation ?? f;
  const vssEnabled = recipe1Foundation.vulnerabilityScanningEnabled !== false;
  return { model, setField, homeSource, f, regional, homeDesign, recipe1Foundation, vssEnabled };
}

export function SecuritySummary() {
  const { model, f, homeDesign, recipe1Foundation, vssEnabled } = useSecurityDesign();
  const zoneEnvironments = (homeDesign ?? model).environments.flatMap((env, index) =>
    env.securityZone ? [env.name || `Environment ${index + 1}`] : []);
  const guard = homeDesign?.foundation;
  const guardStatus = !guard ? 'See the Home Region design'
    : guard.cloudGuardEnabled !== false ? 'Enabled'
    : guard.cloudGuardExistingConfirmed ? 'Enabled and managed externally'
    : 'External management selected. Enablement unconfirmed';

  return (
    <section className="studio-security-summary" aria-label="Security summary">
      <dl className="foundation-facts">
        <div><dt>Cloud Guard</dt><dd>{guardStatus}</dd></div>
        <div><dt>Vulnerability Scanning (VSS)</dt><dd>{vssEnabled ? 'Enabled' : 'Disabled'}</dd></div>
        <div>
          <dt>Security Zones</dt>
          <dd>{!homeDesign ? 'See the Home Region design' : <>
            {recipe1Foundation.landingZoneSecurityZone !== false
              ? `Recipe 01: CIS Level ${recipe1Foundation.cisLevel}`
              : 'Recipe 01: off'} · Recipe 02: {zoneEnvironments.length ? zoneEnvironments.join(', ') : 'off'}
          </>}</dd>
        </div>
        {f.cisLevel === 2 && <div><dt>OCI Vault</dt><dd>Creates a vault and an encryption key for the audit bucket.</dd></div>}
      </dl>
    </section>
  );
}

export default function SecurityStep() {
  const { model, setField, homeSource, f, regional, recipe1Foundation } = useSecurityDesign();
  const [zonesAdvancedOpen, setZonesAdvancedOpen] = useState(false);
  const cloudGuardError = validateCloudGuard(model)[0] ?? null;

  return (
    <div className="studio-settings-stack">
      <section className="studio-settings-panel" aria-labelledby="security-zones-title">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '4px 16px', marginBottom: 8 }}>
            <div className="studio-info-heading" style={{ marginBottom: 0 }}>
              <h2 id="security-zones-title" style={{ ...s.title, marginBottom: 0 }}>Security Zones</h2>
              <InfoButton title="Security Zones">
                <p><strong>Recipe 01</strong> applies to cmp-landingzone and its subcompartments. It is enabled by default and always uses the CIS level selected in Foundations → Foundation. Turn it off to omit this recipe and its zone; encryption and the baseline level stay unchanged.</p>
                <p><strong>Advanced</strong> lets you enable additional Security Zones for selected environments. These additional zones are disabled by default in new designs. When Recipe 01 is enabled, shared network, platform and security compartments inherit it.</p>
                <p>Configure these zones in the Home Region design. Edit environment names in Foundations → Foundation → Environments.</p>
              </InfoButton>
            </div>
            <button type="button" aria-expanded={zonesAdvancedOpen} aria-controls="lz-security-zones-advanced"
              onClick={() => setZonesAdvancedOpen((open) => !open)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0, minHeight: 44, padding: '10px 0 10px 12px', border: 0, background: 'transparent', color: oracle.ink, fontSize: 14, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" style={{ transform: zonesAdvancedOpen ? 'rotate(90deg)' : undefined }}><path d="m9 5 7 7-7 7" /></svg>
              Advanced
            </button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16, padding: '8px 0' }}>
            <h3 style={{ ...s.docH, margin: 0 }}>Recipe 01 — CIS Level {recipe1Foundation.cisLevel}</h3>
            {regional ? <span style={{ ...s.help, flex: '0 0 auto' }}>{recipe1Foundation.landingZoneSecurityZone !== false ? 'On' : 'Off'}</span> : <Switch
              checked={f.landingZoneSecurityZone !== false} ariaLabel="Enable Recipe 01 Security Zone" label={f.landingZoneSecurityZone !== false ? 'On' : 'Off'}
              onChange={(landingZoneSecurityZone) => setField('foundation', { ...f, landingZoneSecurityZone })} />}
          </div>
          {regional && <p style={{ ...s.help, marginTop: 6 }}>Security Zone settings come from the Home Region design. Its base stack owns Recipe 01. Selected environment zones use a separate stack.</p>}
          {regional && homeSource && !homeSource.model && <p style={s.help}>The Home Region design is unavailable. These Security Zone settings are from the last saved version.</p>}
          {regional && homeSource?.model && <Link to={`/lz/${encodeURIComponent(homeSource.id)}`} target="_blank" rel="noopener noreferrer"
            aria-label="Open Home Region design (opens in a new tab)" className="guide-link">Open Home Region design</Link>}
          <div id="lz-security-zones-advanced" hidden={!zonesAdvancedOpen} style={{ marginTop: 14 }}>
            <p style={s.help}>Deploy the selected Recipe 02 environment zones in a separate stack after the Home Region stack.</p>
            {model.environments.length ? <ul aria-label="Environment Security Zones" style={{ listStyle: 'none', padding: 0, margin: '14px 0 0' }}>
              {model.environments.map((env, index) => <li key={env.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, padding: '10px 0', borderTop: `1px solid ${oracle.border}` }}>
                <span style={{ fontSize: 14, fontWeight: 600, overflowWrap: 'anywhere', minWidth: 0 }}>{`Recipe 02 — ${env.name || `Environment ${index + 1}`}`}</span>
                {regional ? <span style={{ ...s.help, flex: '0 0 auto' }}>{env.securityZone ? 'On' : 'Off'}</span> : <Switch
                  checked={env.securityZone}
                  onChange={(securityZone) => setField('environments', model.environments.map((current) => current.id === env.id ? { ...current, securityZone } : current))}
                  label={env.securityZone ? 'On' : 'Off'}
                  ariaLabel={`Security zone for ${env.name || `environment ${index + 1}`}`}
                />}
              </li>)}
            </ul> : <p style={s.help}>{regional ? 'No environments in the Home Region design.' : 'Add environments in Foundations → Foundation → Environments to configure Security Zones.'}</p>}
          </div>
          {!regional && f.cloudGuardEnabled === false && <>
            <label htmlFor="existing-cloud-guard" style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 14 }}>
              <input id="existing-cloud-guard" type="checkbox" checked={f.cloudGuardExistingConfirmed === true}
                aria-describedby={`existing-cloud-guard-help${cloudGuardError ? ' existing-cloud-guard-error' : ''}`}
                aria-invalid={!!cloudGuardError}
                onChange={(event) => setField('foundation', { ...f, cloudGuardExistingConfirmed: event.target.checked })} />
              Cloud Guard is already enabled in this tenancy and managed outside this deployment.
            </label>
            <p id="existing-cloud-guard-help" style={{ ...s.help, marginTop: 8 }}>Security Zones require Cloud Guard, including the landing zone baseline zones. This choice omits Cloud Guard configuration and its dedicated event rule and notification topic from the generated files. Review the Terraform plan when updating an existing deployment.</p>
            <FieldError id="existing-cloud-guard-error" error={cloudGuardError} />
          </>}
        </div>
      </section>
    </div>
  );
}
