import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useWizard } from '../wizardContext';
import DeleteButton from '../../components/DeleteButton';
import FieldError from '../../components/FieldError';
import InfoButton from '../../components/InfoButton';
import { configKeyError, fieldErrorProps } from '../../services/fieldErrors';
import { createModelId, envNetworkDefaults } from '../../model/defaults';
import { configuredVcnCidrs } from '../../services/exadata';
import { customDefaultSubnets } from '../../services/platforms';
import { environmentPlatformCidr } from '../../services/oneOeCidrs';
import { oracle } from '../../theme';
import type { Environment } from '../../model/types';
import { s as form } from './networkEditorStyles';

const s: Record<string, React.CSSProperties> = {
  panel: form.panel, accent: form.accent, body: form.body, title: form.title, help: form.help,
  tableHead: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 64px', gap: 12, alignItems: 'center', padding: '10px 12px', background: oracle.surfaceAlt, border: `1px solid ${oracle.border}`, borderRadius: '6px 6px 0 0', fontSize: 12, fontWeight: 600, color: oracle.textMuted },
  row:     { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 64px', gap: 12, alignItems: 'center', padding: '10px 12px', borderLeft: `1px solid ${oracle.border}`, borderRight: `1px solid ${oracle.border}`, borderBottom: `1px solid ${oracle.border}` },
  rowInput:form.rowInput,
  empty:   { padding: '16px 12px', border: `1px dashed ${oracle.border}`, borderTop: 'none', color: oracle.textMuted, fontSize: 13 },

  addRow:  { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 64px', gap: 12, alignItems: 'center', padding: '0 12px', borderLeft: '1px solid transparent', borderRight: '1px solid transparent' },
  addBtn:  { ...form.addBtn, padding: '9px 8px' },
  addLabel:{ ...form.label, margin: '20px 12px 8px' },
};

export default function EnvironmentsSection() {
  const { model, setField, homeSource } = useWizard();
  const envs = model.environments;
  const regional = model.foundation.stackScope === 'regional';
  const [newName, setNewName] = useState('');
  const newNameError = newName.trim() ? configKeyError(newName, envs.map((env) => env.name)) : null;

  function setEnvs(next: Environment[]) { setField('environments', next); }
  function updateEnv(i: number, patch: Partial<Environment>) {
    setEnvs(envs.map((e, idx) => (idx === i ? { ...e, ...patch } : e)));
  }
  function deleteEnv(i: number) {
    const deletedId = envs[i].id;
    setField('projects', model.projects.map((project) => project.environments === 'all' ? project : {
      ...project, environments: project.environments.filter((id) => id !== deletedId),
    }));
    setField('platforms', model.platforms.map((platform) => {
      const overrides = { ...platform.overrides };
      delete overrides[deletedId];
      return {
        ...platform,
        environments: platform.environments === 'all' ? 'all' : platform.environments.filter((id) => id !== deletedId),
        overrides,
      };
    }));
    setEnvs(envs.filter((_, idx) => idx !== i));
  }
  function addEnv() {
    const name = newName.trim();
    if (!name || newNameError) return;
    const occupied = configuredVcnCidrs(model);
    const network = envNetworkDefaults(envs.length, name, occupied);
    const id = createModelId('environment');
    if (network.vcnCidr) occupied.push(network.vcnCidr);
    setField('platforms', model.platforms.map((platform) => {
      if (platform.type === 'oke_simple' || platform.environments !== 'all') return platform;
      const vcnCidr = environmentPlatformCidr(name, occupied);
      if (vcnCidr) occupied.push(vcnCidr);
      return { ...platform, overrides: { ...platform.overrides, [id]: {
        vcnCidr, ...(platform.type === 'custom' ? { subnets: customDefaultSubnets(vcnCidr) } : {}),
      } } };
    }));
    setEnvs([...envs, { id, name, securityZone: false, network }]);
    setNewName('');
  }

  return (
    <section style={s.panel} aria-labelledby="foundation-environments-title">
      <div style={s.accent} />
      <div style={s.body}>
        <div className="studio-info-heading"><h2 id="foundation-environments-title" style={s.title}>{regional ? 'Primary environments' : 'Environments'}</h2>
          {regional ? <InfoButton title="Primary environments"><p>The Primary deployment creates the environment compartments, IAM and governance that Secondary reuses.</p><p>{homeSource ? 'Environment names and membership sync from the Primary configuration. Edit them there.' : 'Use the same environment names as your Primary configuration.'}</p></InfoButton>
            : <InfoButton title="Environments"><p>Environments separate stages such as production and development. Projects and workload platforms are placed within the environments you select.</p><p>You can remove every environment to design a hub with shared services only.</p></InfoButton>}
        </div>
        {homeSource ? <>
          <p id="foundation-environments-help" style={form.intro}>{homeSource.model
            ? <>Environments sync automatically from <strong>{homeSource.name || 'the Primary configuration'}</strong>. Edit them in the Primary configuration.</>
            : 'The Primary configuration is unavailable. These environments are from the last saved version. Restore the Primary configuration to resume syncing and saving.'}</p>
          {homeSource.model && <Link to={`/lz/${encodeURIComponent(homeSource.id)}`} target="_blank" rel="noopener noreferrer"
            aria-label="Open Primary configuration (opens in a new tab)"
            style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '8px 14px', marginBottom: 14, border: `1px solid ${oracle.borderStrong}`, borderRadius: 4, color: oracle.ink, fontSize: 14, fontWeight: 600, textDecoration: 'none' }}>Open Primary configuration</Link>}
          {envs.length ? <ul aria-label="Environments synced from Primary" style={{ listStyle: 'none', padding: 0, margin: 0, borderTop: `1px solid ${oracle.border}` }}>
            {envs.map((env) => <li key={env.id} style={{ padding: '12px 0', borderBottom: `1px solid ${oracle.border}`, fontSize: 14, fontWeight: 600, overflowWrap: 'anywhere' }}>{env.name}</li>)}
          </ul> : <p style={s.help}>No environments in the Primary configuration. Hub and shared services only.</p>}
        </> : <>
        <p id="foundation-environments-help" style={form.intro}>{regional
          ? 'Use the same environment names as your Primary configuration.'
          : 'Separate stages such as production and development. You can rename or remove the defaults, including all environments.'}</p>

        <div style={s.tableHead} className="foundation-environment-grid">
          <span>{regional ? 'Environment' : 'Name'}</span>
          <span>Actions</span>
        </div>
        {envs.length === 0 && <div style={s.empty}>{regional
          ? 'No Primary environments. Hub and shared services only.'
          : 'Hub and shared services only. Environments are optional.'}</div>}
        {envs.map((env, i) => (
          <div key={env.id} style={s.row} className="foundation-environment-grid">
            <div><input
              aria-label={`Environment ${i + 1} name`}
              {...fieldErrorProps(`environment-${env.id}-error`, configKeyError(env.name, envs.filter((_, index) => index !== i).map((other) => other.name)), regional ? 'foundation-environments-help' : undefined)}
              style={s.rowInput}
              value={env.name}
              onChange={(e) => updateEnv(i, { name: e.target.value })}
            /><FieldError id={`environment-${env.id}-error`} error={configKeyError(env.name, envs.filter((_, index) => index !== i).map((other) => other.name))} /></div>
            <DeleteButton label={regional ? `Remove ${env.name || `environment ${i + 1}`} from DR` : `Delete environment ${env.name || i + 1}`} onClick={() => deleteEnv(i)} />
          </div>
        ))}

        {!regional && <p style={{ ...s.help, marginTop: 12 }}>Network ranges are assigned automatically. You can change them in Projects.</p>}
        <label style={s.addLabel} htmlFor="new-environment-name">Add environment</label>
        <div style={s.addRow} className="foundation-add-grid">
          <div><input
            aria-label="New environment name"
            id="new-environment-name"
            {...fieldErrorProps('new-environment-error', newNameError, regional ? 'foundation-environments-help' : undefined)}
            style={s.rowInput}
            placeholder={regional ? 'e.g. prod' : 'e.g. staging'}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') addEnv(); }}
          /><FieldError id="new-environment-error" error={newNameError} /></div>
          <button type="button" style={newNameError ? { ...s.addBtn, ...form.addBtnDisabled } : s.addBtn} disabled={!!newNameError} onClick={addEnv}>Add</button>
        </div>
        </>}
        {regional && <details style={{ ...s.help, marginTop: 12 }}>
          <summary style={{ cursor: 'pointer', padding: '12px 0', minHeight: 44 }}>How DR uses these environments</summary>
          <p>Secondary networks and platforms use the environment compartments created by the Primary deployment. Manage IAM permissions and Security Zones in the Primary configuration. {homeSource ? 'Configure DR networks and platforms in the following steps.' : 'Changes here affect only this DR design.'}</p>
        </details>}
      </div>
    </section>
  );
}
