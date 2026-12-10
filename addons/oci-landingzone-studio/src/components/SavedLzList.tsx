/**
 * SavedLzList — the grid of saved Landing Zones, with open, Add Secondary and
 * delete. Saved names are intentionally read-only here; Foundation owns naming.
 *
 * When `currentId` is set the matching card is marked as the one being edited and
 * loses its Open button. Deleting that card hands control back to the caller via
 * `onCurrentDeleted`, since the wizard can't stay on a Landing Zone that's gone.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { oracle } from '../theme';
import { configureSecondaryLZ, createDrLZ, deleteLZ, getLZ, linkedHomeRecord, getOutputs, listLZs, saveOutputs, restoreCombinedDesign, type LzMeta, type LzRecord } from '../services/lzStore';
import { buildConfig, serializeConfig } from '../services/lzConfig';
import { deploymentReadme } from '../services/deployment';
import { CONFIG_FILENAME, isCurrentOutputSet } from '../generator/outputNames';
import { bundleFilename, downloadBlob, zipTextFiles } from '../export/zip';
import { drRegionOptions } from '../services/disasterRecoveryDesign';
import { drDesignFingerprint, isCurrentDrOutputSet } from '../services/disasterRecoverySavedDesign';
import { validateRegionalDeployment } from '../services/regionalDeployment';
import { deploymentNotificationErrors } from '../services/notificationEmails';
import { generateDeploymentFiles } from '../services/deploymentGeneration';
import { containsInlineSecrets } from '../services/hybridConnectivity';
import { ErrorNotice } from './FieldError';

const s: Record<string, React.CSSProperties> = {
  sectionHead: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, margin: '0 0 16px', paddingBottom: 12, borderBottom: `1px solid ${oracle.border}` },
  sectionTitle:{ fontSize: 18, fontWeight: 800, color: oracle.ink },
  count:  { fontSize: 13, fontWeight: 700, color: oracle.textMuted, background: oracle.surfaceAlt, border: `1px solid ${oracle.border}`, borderRadius: 999, padding: '2px 10px' },

  card:   { display: 'flex', flexDirection: 'column', background: oracle.surface, border: `1px solid ${oracle.border}`, borderRadius: 10, overflow: 'hidden', boxShadow: '0 1px 2px rgba(32,31,28,0.04)' },
  cardCurrent: { border: `1px solid ${oracle.red}`, boxShadow: '0 1px 6px rgba(199,70,52,0.16)' },
  accent: { height: 3, background: oracle.red },
  body:   { padding: 18, flex: 1 },
  nameRow:{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' },
  name:   { fontSize: 16, fontWeight: 700, color: oracle.ink, wordBreak: 'break-word' },
  badge:  { fontSize: 10.5, fontWeight: 800, color: oracle.red, background: oracle.redTint, border: `1px solid ${oracle.red}`, borderRadius: 999, padding: '2px 8px', letterSpacing: 0.3, textTransform: 'uppercase' },
  summaryRow: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 },
  chip:   { fontSize: 11.5, fontWeight: 700, color: oracle.textMuted, background: oracle.surfaceAlt, border: `1px solid ${oracle.border}`, borderRadius: 999, padding: '2px 9px' },
  meta:   { fontSize: 12, color: oracle.textMuted },

  outBox:  { marginTop: 14, paddingTop: 12, borderTop: `1px solid ${oracle.border}` },
  outHead: { display: 'flex', alignItems: 'center', gap: 7, marginBottom: 9, flexWrap: 'wrap' },
  outTitle:{ fontSize: 11, fontWeight: 800, color: oracle.textMuted, textTransform: 'uppercase', letterSpacing: 0.3 },
  outMeta: { fontSize: 11.5, color: oracle.textMuted },
  staleTag:{ fontSize: 10.5, fontWeight: 800, color: '#8a5a00', background: '#fdf3e0', border: '1px solid #e2bd77', borderRadius: 999, padding: '2px 8px', letterSpacing: 0.2, textTransform: 'uppercase' },
  outRow:  { display: 'flex', gap: 6, flexWrap: 'wrap' },

  actions:{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '0 18px 16px' },
};

function formatTime(iso: string): string {
  try { return new Date(iso).toLocaleString(); } catch { return iso; }
}

/** Compact, store-derived summary chips for a saved Landing Zone card. */
function summaryChips(id: string): string[] {
  const rec = getLZ(id);
  if (!rec) return [];
  const m = rec.model;
  const region = (m.foundation?.regionShortName || m.foundation?.region || '').trim();
  const envs = (m.environments ?? []).filter((e) => e.name?.trim()).length;
  const projects = (m.projects ?? []).length;
  const platforms = (m.platforms ?? []).length;
  const chips: string[] = [];
  if (region) chips.push(rec.disasterRecovery ? `Home: ${region}` : region);
  if (rec.disasterRecovery) {
    const draft = rec.disasterRecovery.draft;
    chips.push(`DR: ${drRegionOptions(m).find((item) => item.id === draft.region)?.shortName ?? draft.region}`);
  }
  chips.push(`${envs} env${envs === 1 ? '' : 's'}`);
  chips.push(`${projects} project${projects === 1 ? '' : 's'}`);
  if (platforms > 0) chips.push(`${platforms} platform${platforms === 1 ? '' : 's'}`);
  return chips;
}

interface CardOutputs {
  generatedAt: string;
  /** The design changed or the output uses an older deployment contract. */
  stale: boolean;
}

/** The generator run saved against a Landing Zone, if any, and whether it still matches. */
function cardOutputs(id: string): CardOutputs | null {
  const saved = getOutputs(id);
  if (!saved) return null;
  const rec = getLZ(id);
  return {
    generatedAt: saved.generatedAt,
    stale: !rec || (rec.disasterRecovery ? !isCurrentDrOutputSet(rec, saved) : !isCurrentOutputSet(saved, serializeConfig(rec.model))),
  };
}

function downloadErrors(record: LzRecord): string[] {
  return [
    ...deploymentNotificationErrors(record.model, record.disasterRecovery?.draft),
    ...validateRegionalDeployment(record.model, linkedHomeRecord(record)?.model),
  ];
}

export default function SavedLzList({ title = 'Your Landing Zones', currentId, onCurrentDeleted, onCountChange }: {
  title?: string;
  /** Landing Zone currently open in the wizard, if any — marked, not openable. */
  currentId?: string;
  /** Called when `currentId` itself is deleted. */
  onCurrentDeleted?: () => void;
  /** Fires whenever the saved-build count changes, e.g. so a host can swap its empty state. */
  onCountChange?: (count: number) => void;
}) {
  const navigate = useNavigate();
  const listId = React.useId();
  const [records, setRecords] = useState<LzMeta[]>(() => listLZs());
  const [storageError, setStorageError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<{ id: string; scope?: 'Home' | 'DR' } | null>(null);
  const generationRequest = useRef<AbortController | null>(null);
  useEffect(() => () => { generationRequest.current?.abort(); }, []);

  const reload = () => setRecords(listLZs());
  useEffect(() => {
    const refresh = () => setRecords(listLZs());
    window.addEventListener('storage', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  useEffect(() => { onCountChange?.(records.length); }, [records.length, onCountChange]);
  // Per-card summaries + saved generator artifacts, recomputed only when the
  // record set changes (both read straight from the store).
  const summaries = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const r of records) map[r.id] = summaryChips(r.id);
    return map;
  }, [records]);
  const outputs = useMemo(() => {
    const map: Record<string, CardOutputs | null> = {};
    for (const r of records) map[r.id] = cardOutputs(r.id);
    return map;
  }, [records]);
  const savedRecords = useMemo(() => new Map(records.map(({ id }) => [id, getLZ(id)])), [records]);
  const families = useMemo(() => {
    const metadata = new Map(records.map((record) => [record.id, record]));
    const grouped = new Map<string, { primary: LzMeta; secondaries: LzMeta[] }>();
    // listLZs is activity-ordered: the first member determines a family's position.
    for (const meta of records) {
      const record = savedRecords.get(meta.id);
      const homeId = record?.model.foundation.stackScope === 'regional' && !record.disasterRecovery
        ? record.homeLzId : undefined;
      const home = homeId && savedRecords.get(homeId);
      const primary = home && !home.homeLzId && !home.disasterRecovery && home.model.foundation.stackScope !== 'regional'
        ? metadata.get(home.id) ?? meta : meta;
      const family = grouped.get(primary.id) ?? { primary, secondaries: [] };
      if (primary.id !== meta.id) family.secondaries.push(meta);
      grouped.set(primary.id, family);
    }
    return Array.from(grouped.values());
  }, [records, savedRecords]);

  async function downloadConfig(id: string, scope?: 'Home' | 'DR') {
    if (generationRequest.current) return;
    const record = getLZ(id);
    if (!record || (scope && !record.disasterRecovery)) { setStorageError('This Landing Zone is no longer available.'); return; }
    const controller = new AbortController();
    generationRequest.current = controller;
    setDownloading({ id, scope });
    setStorageError(null);
    try {
      const { config, files } = await generateDeploymentFiles(
        { model: record.model, legacyDr: record.disasterRecovery?.draft }, controller.signal,
      );
      if (controller.signal.aborted) return;
      const current = getLZ(id);
      const currentConfig = current?.disasterRecovery
        ? drDesignFingerprint(current.model, current.disasterRecovery.draft)
        : current && serializeConfig(current.model);
      if (currentConfig !== config) throw new Error('The saved design changed while generating. Try downloading it again.');
      if (current) {
        const errors = downloadErrors(current);
        if (errors.length) { setStorageError(errors.join('\n')); return; }
      }
      const persisted = saveOutputs(id, { config, files });
      const downloadable = scope ? Object.fromEntries(Object.entries(files)
        .filter(([path]) => path.startsWith(`${scope}/`) || (path === 'README.txt' && !Object.hasOwn(files, `${scope}/README.txt`)))
        .map(([path, body]) => [path.replace(`${scope}/`, ''), body]))
        : { [CONFIG_FILENAME]: config, ...files,
          'README.txt': deploymentReadme(buildConfig(record.model), Object.keys(files)) };
      downloadBlob(bundleFilename(`${record.name}${scope ? `-${scope.toLowerCase()}` : ''}`), zipTextFiles(downloadable));
      setStorageError(persisted.ok ? null : persisted.message ?? 'The configuration was downloaded, but its files could not be retained in browser storage.');
      reload();
    } catch (error) {
      if (!controller.signal.aborted) {
        setStorageError(!containsInlineSecrets(record.model.hybridConnectivity) && error instanceof Error
          ? error.message : 'Could not generate the configuration. Open the design to review it.');
      }
    } finally {
      generationRequest.current = null;
      if (!controller.signal.aborted) setDownloading(null);
    }
  }

  function handleCreateDr(id: string, region?: string) {
    const result = region ? configureSecondaryLZ(id, region) : createDrLZ(id);
    if (!result.ok || !result.record) {
      setStorageError(result.message ?? 'Could not create the DR Landing Zone.');
      return;
    }
    setStorageError(result.message ?? null);
    navigate(`/lz/${result.record.id}`);
  }

  function handleDelete(id: string, name: string) {
    if (!window.confirm(`Delete “${name}”? This cannot be undone.`)) return;
    const result = deleteLZ(id);
    if (!result.ok) {
      setStorageError(result.message ?? 'Could not delete the Landing Zone.');
      return;
    }
    setStorageError(null);
    if (id === currentId) { onCurrentDeleted?.(); return; }
    reload();
  }

  function renderCard(r: LzMeta, linked = false, secondaries: LzMeta[] = []) {
    const isCurrent = r.id === currentId;
    const chips = summaries[r.id] ?? [];
    const out = outputs[r.id];
    const record = savedRecords.get(r.id);
    const combined = !!record?.disasterRecovery;
    const description = record?.model.foundation.description?.trim();
    const secondaryRegion = record?.model.foundation.drRegion ?? '';
    const hasSelectedSecondary = secondaryRegion
      ? secondaries.some((item) => savedRecords.get(item.id)?.model.foundation.region === secondaryRegion)
      : secondaries.length > 0;
    const hasSecondaryDraft = secondaries.some((item) => !savedRecords.get(item.id)?.model.foundation.region);
    const errors = record && (combined || out) ? downloadErrors(record) : [];
    const downloadDisabled = !!downloading || errors.length > 0;
    const regional = record?.model.foundation.stackScope === 'regional';
    const isSecondary = combined || regional;
    return (
      <div key={r.id} className={isSecondary ? 'saved-lz-secondary' : 'saved-lz-primary'} style={isCurrent ? { ...s.card, ...s.cardCurrent } : s.card}>
        <div style={s.accent} />
        <div style={s.body}>
          <div style={s.nameRow}>
            <span style={s.name}>{r.name}</span>
            {record && <span style={s.chip}>{isSecondary ? 'Secondary deployment' : 'Primary deployment'}</span>}
            {isCurrent && <span style={s.badge}>This one</span>}
          </div>
          {regional && record?.homeLzId && !linked && <p style={s.meta}>Linked Primary unavailable</p>}
          {description && <p style={{ margin: '0 0 12px', fontSize: 13, lineHeight: 1.5, color: oracle.textMuted, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{description}</p>}
          {chips.length > 0 && (
            <div style={s.summaryRow}>
              {chips.map((c) => <span key={c} style={s.chip}>{c}</span>)}
            </div>
          )}
          <div style={s.meta}>Edited {formatTime(r.updatedAt)}</div>

          {(combined || out) && <div style={s.outBox}>
            {out && (
              <div style={s.outHead}>
                <span style={s.outTitle}>LZ config</span>
                {out.stale
                  ? <span style={s.staleTag} title="The design or deployment format changed. Open Review to regenerate these files.">Stale</span>
                  : <span style={s.outMeta}>Last generated {formatTime(out.generatedAt)}</span>}
              </div>
            )}
            {errors.length > 0 && <ErrorNotice>{errors.join('\n')}</ErrorNotice>}
            <div style={s.outRow}>
              {combined && <>
                <button type="button" className="saved-lz-action saved-lz-action--download" disabled={downloadDisabled}
                  title="Download the Home stack configuration" onClick={() => downloadConfig(r.id, 'Home')}>Download LZ config</button>
                <button type="button" className="saved-lz-action saved-lz-action--download" disabled={downloadDisabled}
                  title="Download the DR stack configuration" onClick={() => downloadConfig(r.id, 'DR')}>Download LZ DR config</button>
              </>}
              {!combined && out && !out.stale && (
                <button
                  type="button"
                  className="saved-lz-action saved-lz-action--download"
                  disabled={downloadDisabled}
                  title="Generate and download the current configuration"
                  onClick={() => downloadConfig(r.id)}
                >
                  Download LZ config
                </button>
              )}
            </div>
          </div>}
        </div>
        <div style={s.actions}>
          {record?.previousCombinedDesign && <button type="button" className="saved-lz-action" onClick={() => {
            if (!window.confirm('Restore the original Home + DR design? This replaces the current regional edits.')) return;
            const restored = restoreCombinedDesign(r.id);
            setStorageError(restored.ok ? null : restored.message ?? 'Could not restore the original design.');
            reload();
          }}>Restore original Home + DR</button>}
          {!isCurrent && (
            <button type="button" className="saved-lz-action saved-lz-action--open" onClick={() => navigate(`/lz/${r.id}`)}>Open</button>
          )}
          {record && !combined && !regional && !hasSelectedSecondary && (
            <button type="button" className="saved-lz-action" onClick={() => handleCreateDr(r.id, secondaryRegion)}>{hasSecondaryDraft ? 'Open Secondary' : 'Add Secondary'}</button>
          )}
          <button type="button" className="saved-lz-action saved-lz-action--delete" onClick={() => handleDelete(r.id, r.name)}>Delete</button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div style={s.sectionHead}>
        <div style={s.sectionTitle}>{title}</div>
        <span style={s.count}>{records.length} saved</span>
      </div>
      {storageError && <ErrorNotice>{storageError}</ErrorNotice>}

      <div className="saved-lz-grid">
        {families.map(({ primary, secondaries }) => secondaries.length ? (
          <section key={primary.id} className="saved-lz-family" aria-labelledby={`${listId}-${primary.id}-heading`}>
            <h3 id={`${listId}-${primary.id}-heading`} className="saved-lz-family-heading">{primary.name} deployments</h3>
            <div className="saved-lz-cards">
              {renderCard(primary, true, secondaries)}
              {secondaries.map((secondary) => renderCard(secondary, true))}
            </div>
          </section>
        ) : (
          <div key={primary.id} className="saved-lz-cards">
            {renderCard(primary)}
          </div>
        ))}
      </div>
    </>
  );
}
