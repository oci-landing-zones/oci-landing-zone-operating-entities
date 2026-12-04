import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useWizard } from '../wizardContext';
import FieldError from '../../components/FieldError';
import { validateCloudGuard } from '../../services/cloudGuard';
import Switch from '../../components/Switch';
import InfoButton from '../../components/InfoButton';
import BastionSettings from './BastionSettings';
import { s } from './networkEditorStyles';
import { oracle } from '../../theme';

export default function SecurityStep() {
  const { model, setField, homeSource } = useWizard();
  const [zonesAdvancedOpen, setZonesAdvancedOpen] = useState(false);
  const f = model.foundation;
  const regional = f.stackScope === 'regional';
  const recipe1Foundation = regional && homeSource?.model ? homeSource.model.foundation : f;
  const inheritedVss = regional && !!homeSource;
  const vssEnabled = (inheritedVss && homeSource?.model ? homeSource.model.foundation : f).vulnerabilityScanningEnabled !== false;
  const cloudGuardError = validateCloudGuard(model)[0] ?? null;

  return (
    <div style={s.col}>
      <section style={s.panel} aria-labelledby="security-baseline-title">
        <div style={s.accent} />
        <div style={s.body}>
          <h2 id="security-baseline-title" style={s.title}>Security baseline</h2>
          <p style={s.intro}>Choose the CIS level, configure private access and review Security Zones for each environment.</p>
          <div>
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
        </div>
      </section>

      <section style={s.panel} aria-labelledby="security-zones-title">
        <div style={s.accent} />
        <div style={s.body}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '4px 16px', marginBottom: 8 }}>
            <div className="studio-info-heading" style={{ marginBottom: 0 }}>
              <h2 id="security-zones-title" style={{ ...s.title, marginBottom: 0 }}>Security Zones</h2>
              <InfoButton title="Security Zones">
                <p><strong>Recipe 01</strong> applies to cmp-landingzone and its subcompartments. It is enabled by default and always uses the CIS level selected in Security baseline. Turn it off to omit this recipe and its zone; encryption and the baseline level stay unchanged.</p>
                <p><strong>Advanced</strong> lets you enable additional Security Zones for selected environments. These additional zones are disabled by default in new designs. When Recipe 01 is enabled, shared network, platform and security compartments inherit it.</p>
                <p>Configure these zones in the Home Region design. Edit environment names in Foundation.</p>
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
            </ul> : <p style={s.help}>{regional ? 'No environments in the Home Region design.' : 'Add environments in Foundation to configure Security Zones.'}</p>}
          </div>
        </div>
      </section>

      <section style={s.panel} aria-labelledby="security-cloud-guard-title">
        <div style={s.accent} />
        <div style={s.body}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
            <div className="studio-info-heading">
              <h2 id="security-cloud-guard-title" style={s.title}>Cloud Guard</h2>
              <InfoButton title="Cloud Guard">
                <p>Oracle Cloud Guard monitors your OCI security posture, detecting resource misconfigurations and risky activity across subscribed regions. It provides security findings and recommendations to help your team investigate and resolve issues.</p>
                <p><strong>No additional service charge:</strong> configuration and activity monitoring for supported OCI services is free in a paid OCI tenancy.</p>
                <p><a className="guide-link" href="https://www.oracle.com/security/cloud-security/cloud-guard/" target="_blank" rel="noreferrer">Explore Oracle Cloud Guard</a></p>
              </InfoButton>
            </div>
            {!regional && <Switch checked={f.cloudGuardEnabled !== false} ariaLabel="Enable Cloud Guard"
              label={f.cloudGuardEnabled !== false ? 'On' : 'Off'}
              onChange={(cloudGuardEnabled) => setField('foundation', { ...f, cloudGuardEnabled, cloudGuardExistingConfirmed: false })} />}
          </div>
          <p style={s.intro}>{regional ? 'Cloud Guard is managed by the Home Region stack. Configure it in the Home Region design.'
            : 'Include Cloud Guard to monitor security risks in your tenancy. Exclude it when it is already managed outside this deployment.'}</p>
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

      <section style={s.panel} aria-labelledby="security-vss-title">
        <div style={s.accent} />
        <div style={s.body}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
            <div className="studio-info-heading">
              <h2 id="security-vss-title" style={s.title}>Vulnerability Scanning (VSS)</h2>
              <InfoButton title="Vulnerability Scanning">
                <p>VSS checks hosts for vulnerabilities using scanning recipes and targets. Studio includes a host scanning recipe and a target for the landing-zone compartment in this region.</p>
                <p>Linked DR inherits the Home Region selection. Each deployment manages its own regional scanning resources; changing the design does not update existing OCI resources until you apply its files.</p>
              </InfoButton>
            </div>
            {inheritedVss ? <span style={{ ...s.help, flex: '0 0 auto' }}>{vssEnabled ? 'On' : 'Off'}</span> : <Switch checked={vssEnabled} ariaLabel="Enable Vulnerability Scanning"
              label={vssEnabled ? 'On' : 'Off'}
              onChange={(vulnerabilityScanningEnabled) => setField('foundation', { ...f, vulnerabilityScanningEnabled })} />}
          </div>
          <p style={s.intro}>{inheritedVss ? 'VSS is inherited from the Home Region configuration. Change it in the Home Region design, then regenerate and apply the files for both affected deployments.' : 'Include host vulnerability scanning in this deployment. Enabled by default.'}</p>
          {inheritedVss && !homeSource?.model && <p style={s.help}>The Home Region configuration is unavailable. Showing the last saved VSS selection.</p>}
          {!vssEnabled && <p style={s.help}>Scanning recipes and targets are excluded from the generated files. For an existing deployment, review the Terraform plan: this removes the scanning resources managed by this stack.</p>}
        </div>
      </section>

      <BastionSettings />
    </div>
  );
}
