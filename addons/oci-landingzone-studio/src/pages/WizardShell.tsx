/**
 * WizardShell — Milestone 0 vertical slice, styled in the Oracle Redwood / OCI
 * look. Proves the whole pipeline end to end:
 *   form inputs → canonical LzModel → live React Flow diagram
 *              → debug config preview → Review downloads
 */

import React, { useMemo } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ReactFlowProvider } from '@xyflow/react';
import { WizardProvider, useWizard, type HomeRegionSource } from '../wizard/wizardContext';
import { configureSecondaryLZ, getLZ, listLZs, linkedHomeRecord, renameLZ, saveLZ } from '../services/lzStore';
import { normalizeModel } from '../model/defaults';
import { legacyRegionalModel } from '../services/regionalDeployment';
import type { DiagramOptions, LzModel } from '../model/types';
import WizardStepper, { WIZARD_STEPS } from '../wizard/WizardStepper';
import { WIZARD_STEP } from '../wizard/wizardSteps';
import SecurityStep from '../wizard/steps/SecurityStep';
import IamStep from '../wizard/steps/IamStep';
import NotificationsSection from '../wizard/steps/NotificationsSection';
import FoundationStep from '../wizard/steps/FoundationStep';
import ObservabilityCostStep from '../wizard/steps/ObservabilityCostStep';
import HubNetworkStep from '../wizard/steps/HubNetworkStep';
import EnvNetworkStep from '../wizard/steps/EnvNetworkStep';
import PlatformsStep from '../wizard/steps/PlatformsStep';
import ReviewStep from '../wizard/steps/ReviewStep';
import { createDiagramGraph, diagramPhase, REVIEW_DIAGRAM_OPTIONS } from '../wizard/diagramGraph';
import { allFlowIds, buildFlowTraces, specFromId } from '../services/flowTrace';
import { flowGroup } from '../diagram/flowOverlayGeometry';
import LzDiagram, { DiagramZoomControls } from '../diagram/LzDiagram';
import { serializeConfig } from '../services/lzConfig';
import { hybridRoutes } from '../services/hybridConnectivity';
import { generatedBastionTopology } from '../services/bastionTopology';
import JsonViewer from '../components/JsonViewer';
import ViewModeToggle, { type ViewMode } from '../components/ViewModeToggle';
import { flowPickerEnvironments } from '../services/flowNetworks';
import FlowSidebar from '../components/FlowSidebar';
import TagConfigurationSidebar from '../components/TagConfigurationSidebar';
import { hasHubLoadBalancer } from '../services/hubKinds';
import type { FlowFocus } from '../diagram/FlowOverlay';
import TopBar from '../components/TopBar';
import { oracle } from '../theme';
import { EMPTY_DEBUG_SEQUENCE, registerDebugClick } from '../services/debugMode';
import FieldError, { ErrorNotice } from '../components/FieldError';
import InfoButton from '../components/InfoButton';
import { isDiagramTextControl } from '../wizard/diagramEditing';
import { useDiagramPreview } from '../wizard/useDiagramPreview';
import { costTagScope } from '../diagram/tagScope';
import finOpsGovernanceImage from '../assets/finops-governance.png';
import { governanceTheme } from '../wizard/steps/costGovernanceStyles';

const FONT = '"Oracle Sans", "Helvetica Neue", system-ui, -apple-system, sans-serif';

const STEP_PROGRESS_LABELS: Record<number, string> = {
  [WIZARD_STEP.foundation]: 'Set deployment type, location and environments',
  [WIZARD_STEP.security]: 'Configure identity domains, security services and Security Zones',
  [WIZARD_STEP.network]: 'Set up the shared network',
  [WIZARD_STEP.projects]: 'Organize projects and configure environment networks',
  [WIZARD_STEP.platforms]: 'Add shared services and workload platforms',
  [WIZARD_STEP.governance]: 'Configure cost tags, budgets and notifications for events and alarms',
  [WIZARD_STEP.review]: 'Review and download your files',
};

const layout = {
  app:     { minHeight: '100vh', background: oracle.appBg, fontFamily: FONT, color: oracle.text } as React.CSSProperties,

  page:    { maxWidth: 1440, margin: '0 auto', padding: '20px 24px var(--studio-feedback-clearance)' } as React.CSSProperties,
  header:  { display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', margin: '8px 0 22px' } as React.CSSProperties,
  title:   { fontSize: 24, fontWeight: 700, marginBottom: 4, color: oracle.ink } as React.CSSProperties,
  sub:     { color: oracle.textMuted, fontSize: 14 } as React.CSSProperties,
  resetBtn:{ padding: '7px 14px', fontSize: 13, border: `1px solid ${oracle.border}`, borderRadius: 4, background: oracle.surface, color: oracle.text, cursor: 'pointer', fontWeight: 600 } as React.CSSProperties,
  navBtn:  { padding: '6px 12px', fontSize: 12.5, fontWeight: 600, color: '#fff', background: 'rgba(255,255,255,0.10)', border: '1px solid rgba(255,255,255,0.22)', borderRadius: 6, cursor: 'pointer' } as React.CSSProperties,
  saveState: { fontSize: 12.5, fontWeight: 700, color: '#fff' } as React.CSSProperties,
  placeholder: { padding: '28px 18px', border: `1px dashed ${oracle.borderStrong}`, borderRadius: 6, background: oracle.surfaceAlt, color: oracle.textMuted, fontSize: 13, lineHeight: 1.55 } as React.CSSProperties,

  grid:    { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, alignItems: 'start' } as React.CSSProperties,
  panel:   { border: `1px solid ${oracle.border}`, borderRadius: 8, background: oracle.surface, boxShadow: '0 1px 2px rgba(32,31,28,0.04)' } as React.CSSProperties,
  panelAccent: { height: 3, background: oracle.red, borderRadius: '8px 8px 0 0' } as React.CSSProperties,
  panelBody: { padding: 20 } as React.CSSProperties,
  panelTitle: { fontSize: 15, fontWeight: 700, marginBottom: 16, color: oracle.ink } as React.CSSProperties,

  diagramHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, padding: '14px 20px 6px' } as React.CSSProperties,
  diagramTitle: { fontSize: 15, fontWeight: 700, color: oracle.ink } as React.CSSProperties,
  diagramCanvas: { flex: 1, minHeight: 0, overflow: 'hidden', borderRadius: '0 0 8px 8px', position: 'relative' } as React.CSSProperties,

  actions: { display: 'flex', gap: 10, marginTop: 4, flexWrap: 'wrap' } as React.CSSProperties,
  stepFooter: { display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 12, marginTop: 20, paddingTop: 16, borderTop: `1px solid ${oracle.border}` } as React.CSSProperties,
  stepPosition: { color: oracle.textMuted, fontSize: 12.5, fontWeight: 700, textAlign: 'center' } as React.CSSProperties,
  primary: { padding: '9px 16px', fontSize: 13, border: `1px solid ${oracle.redDark}`, borderRadius: 4, background: oracle.red, color: '#fff', cursor: 'pointer', fontWeight: 700 } as React.CSSProperties,
  secondary: { padding: '9px 14px', fontSize: 13, border: `1px solid ${oracle.borderStrong}`, borderRadius: 4, background: oracle.surface, color: oracle.text, cursor: 'pointer', fontWeight: 600 } as React.CSSProperties,
  flowBtn: { padding: '6px 10px', fontSize: 12, border: `1px solid ${oracle.red}`, borderRadius: 4, background: oracle.redTint, color: oracle.redDark, cursor: 'pointer', fontWeight: 700 } as React.CSSProperties,
};

function WizardBody({ name, onNameChange, onNameBlur, nameError, saveState, saveRevision }: {
  name: string;
  onNameChange: (value: string) => void;
  onNameBlur: () => void;
  nameError: string | null;
  saveState: 'saved' | 'error';
  saveRevision: number;
}) {
  const { model, reset, homeSource } = useWizard();
  const { id: designId } = useParams();
  const navigate = useNavigate();
  const [deploymentError, setDeploymentError] = React.useState<string | null>(null);
  const [editingDiagramInput, setEditingDiagramInput] = React.useState(false);
  const [searchParams] = useSearchParams();
  const [activeStep, setActiveStep] = React.useState<number>(() => searchParams.get('step') === 'review' ? WIZARD_STEP.review : WIZARD_STEP.foundation);
  const [flowsCollapsed, setFlowsCollapsed] = React.useState(false);
  const [flowSteps, setFlowSteps] = React.useState<Record<string, number | null>>({});
  const [flowFocus, setFlowFocus] = React.useState<FlowFocus | null>(null);
  const [viewMode, setViewMode] = React.useState<ViewMode>('split');
  const [selectedTag, setSelectedTag] = React.useState<string | null>(null);
  const [diagramWorkspace, setDiagramWorkspace] = React.useState<'overview' | 'flows' | 'tags'>('overview');
  const tagConfigurationButton = React.useRef<HTMLButtonElement>(null);
  const diagramPanel = React.useRef<HTMLElement>(null);
  const [debugMode, setDebugMode] = React.useState(false);
  const debugClicks = React.useRef(EMPTY_DEBUG_SEQUENCE);
  const [diagramOpts, setDiagramOpts] = React.useState<DiagramOptions>({});
  const formPanel = React.useRef<HTMLDivElement>(null);
  const sectionName = WIZARD_STEPS.find((step) => step.id === activeStep)!.label;
  const activeStepLabel = STEP_PROGRESS_LABELS[activeStep] ?? sectionName;
  const diagramTitle = `${sectionName === 'Hub Network' ? 'Network' : sectionName} diagram`;

  // Changing step should start at the top, not wherever the previous step was scrolled.
  React.useEffect(() => {
    window.scrollTo({ top: 0 });
    formPanel.current?.scrollTo({ top: 0 });
  }, [activeStep]);

  const tagsEnabled = (homeSource?.model ?? model).foundation.costGovernance?.tagsEnabled !== false;
  const tagsOpen = activeStep === WIZARD_STEP.governance && tagsEnabled && viewMode === 'diagram' && diagramWorkspace === 'tags';
  const showForm = viewMode === 'split' || viewMode === 'form';
  const showDiagram = viewMode === 'split' || viewMode === 'diagram';
  function changeStep(step: number) {
    setDiagramWorkspace('overview');
    setActiveStep(step);
  }
  function changeView(mode: ViewMode) {
    setDiagramWorkspace('overview');
    setViewMode(mode);
  }
  function openTagConfiguration() {
    setDiagramWorkspace('tags');
    setViewMode('diagram');
  }
  function closeTagConfiguration() {
    setDiagramWorkspace('overview');
    setViewMode('split');
    requestAnimationFrame(() => tagConfigurationButton.current?.focus());
  }
  const editorInputHandlers: React.HTMLAttributes<HTMLDivElement> = {
    onChangeCapture: (event) => { if (isDiagramTextControl(event.target)) setEditingDiagramInput(true); },
    onBlurCapture: (event) => { if (isDiagramTextControl(event.target)) setEditingDiagramInput(false); },
    onKeyDownCapture: (event) => {
      if (event.key === 'Enter' && !event.nativeEvent.isComposing && isDiagramTextControl(event.target)
        && (event.target.tagName === 'INPUT' || event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        event.target.blur();
      }
    },
  };
  const routing = useDiagramPreview(model, editingDiagramInput);
  const regional = model.foundation.stackScope === 'regional';
  const needsPrimaryList = activeStep === WIZARD_STEP.foundation && regional && !homeSource;
  const primaryDesigns = useMemo(() => needsPrimaryList ? listLZs().flatMap(({ id }) => {
    const record = getLZ(id);
    if (!record || record.homeLzId || record.disasterRecovery || record.model.foundation.stackScope === 'regional') return [];
    const { realm, region, drRegion } = record.model.foundation;
    return [{ id, name: record.name, realm, region, secondaryRegion: drRegion }];
  }) : [], [needsPrimaryList]);

  function configureSecondary(primaryId: string, secondaryRegion: string) {
    if (primaryId === designId) {
      const saved = saveLZ(primaryId, model);
      if (!saved.ok) {
        setDeploymentError(saved.message ?? 'Could not save the Primary configuration.');
        return;
      }
    }
    const result = configureSecondaryLZ(primaryId, secondaryRegion);
    if (!result.ok || !result.record) {
      setDeploymentError(result.message ?? 'Could not open the Secondary configuration.');
      return;
    }
    navigate(`/lz/${result.record.id}`);
  }
  const secondaryRegion = model.foundation.drRegion;
  const identityModel = regional ? homeSource?.model : model;
  const loadHomeInventory = activeStep >= WIZARD_STEP.security && regional && !!identityModel && (showDiagram || activeStep === WIZARD_STEP.security || activeStep === WIZARD_STEP.review);
  const homePreview = useDiagramPreview(identityModel ?? model, !loadHomeInventory);
  const homeInventory = loadHomeInventory && homePreview.status === 'ready' && homePreview.snapshot?.model === identityModel ? homePreview.inventory : undefined;
  const identityPreview = regional ? homePreview : routing;
  const snapshot = routing.snapshot;
  const renderedModel = snapshot?.model ?? model;
  const bastion = useMemo(() => snapshot ? generatedBastionTopology(snapshot.model, snapshot.preview.tables, snapshot.preview.inventory) : undefined, [snapshot]);
  const flowEnvironments = useMemo(() => {
    const roles = (scope: string) => bastion?.targets.filter((target) => target.scope === scope).map((target) => ({ id: target.id, label: target.label })) ?? [];
    const rows = flowPickerEnvironments(renderedModel).map((env) => ({ ...env, bastionRoles: roles(env.scope ?? env.name) }));
    const extraScopes = [...new Set(bastion?.targets.map((target) => target.scope) ?? [])].filter((scope) => !rows.some((env) => (env.scope ?? env.name) === scope));
    return [...rows, ...extraScopes.map((scope) => ({ name: scope, label: scope === '@shared' ? 'Shared platforms' : scope,
      roles: [], bastionOnly: true, bastionRoles: roles(scope) }))];
  }, [renderedModel, bastion]);
  React.useEffect(() => {
    setDiagramOpts((previous) => {
      const activeFlows = previous.activeFlows?.filter((id) => specFromId(renderedModel, id, '', bastion) !== null);
      return activeFlows?.length === previous.activeFlows?.length ? previous : { ...previous, activeFlows };
    });
  }, [renderedModel, bastion]);
  const supportsFlowTracing = flowEnvironments.length > 0
    && ['hub_a', 'hub_b', 'hub_c', 'hub_e'].includes(renderedModel.network.hubKind);

  const flowSection = activeStep === WIZARD_STEP.network || activeStep === WIZARD_STEP.review;
  const canTraceFlows = flowSection && supportsFlowTracing;
  const flowLayer = viewMode === 'diagram' && activeStep >= WIZARD_STEP.network && activeStep !== WIZARD_STEP.governance;
  const chosenOpts = useMemo<DiagramOptions>(
    () => {
      // Hidden flows draw nothing, so their traces cannot keep the route tables open;
      // the picks stay in state and return with Show flows.
      if (routing.pending || !canTraceFlows || !diagramOpts.showFlows) return { ...diagramOpts, activeFlows: [], allFlows: false, focusFlow: undefined };
      // A clicked flow only stays selected while it is still being traced.
      const activeFlows = diagramOpts.activeFlows?.filter((id) => specFromId(renderedModel, id, '', bastion) !== null);
      const traced = diagramOpts.allFlows ? allFlowIds(renderedModel, bastion) : activeFlows ?? [];
      const focusFlow = traced.some((id) => flowGroup(id) === diagramOpts.focusFlow) ? diagramOpts.focusFlow : undefined;
      return { ...diagramOpts, activeFlows, focusFlow };
    },
    [diagramOpts, canTraceFlows, renderedModel, routing.pending, bastion],
  );
  const effectiveOpts = useMemo<DiagramOptions>(() => flowLayer ? chosenOpts : {
    ...chosenOpts, showDots: false, showEndpoints: false, showFlows: false, activeFlows: [], allFlows: false, focusFlow: undefined,
  }, [flowLayer, chosenOpts]);
  // The diagram's layer buttons hand back the rendered options; keep only the layer
  // toggles so flow picks hidden by Hide flows are not overwritten.
  function setDiagramLayers(next: DiagramOptions) {
    setDiagramOpts((o) => ({ ...o, showFlows: next.showFlows, showEndpoints: next.showEndpoints, showDots: next.showDots, openTables: next.openTables }));
  }
  // Clicking a flow path (or its sidebar row in all-flows mode) selects it; clicking it again clears.
  function selectFlow(group: string | null) {
    setDiagramOpts((o) => ({ ...o, focusFlow: group && o.focusFlow !== group ? group : undefined }));
    if (group) setFlowsCollapsed(false);
  }
  const flowsOpen = canTraceFlows && flowLayer && !!effectiveOpts.showFlows;
  function openFlows() {
    setDiagramWorkspace('flows');
    setDiagramOpts((o) => ({ ...o, showFlows: true }));
    setFlowsCollapsed(false);
    setViewMode('diagram');
  }
  const gridCols = viewMode === 'split'
    ? '1fr 1fr'
    : tagsOpen
      ? 'minmax(0, 1fr) minmax(440px, 560px)'
    : flowsOpen
      ? (flowsCollapsed ? '1fr 52px' : '1fr 320px')
      : '1fr';
  const getDiagram = useMemo(() => snapshot ? createDiagramGraph(snapshot.model, snapshot.preview, homeInventory) : undefined, [snapshot, homeInventory]);
  const diagramResult = useMemo(() => {
    if (!getDiagram || !showDiagram) return {};
    try {
      const layers = {
        ...effectiveOpts,
        wizardStep: activeStep,
        showIdentityDomains: activeStep >= WIZARD_STEP.security,
        showSecurityZones: activeStep >= WIZARD_STEP.security,
        showEventsAndAlarms: activeStep >= WIZARD_STEP.governance,
      };
      return { diagram: getDiagram(diagramPhase(activeStep, flowsOpen), layers) };
    } catch (error) {
      return { error: error instanceof Error && error.message ? error.message : 'The diagram layout could not be prepared.' };
    }
  }, [getDiagram, activeStep, flowsOpen, effectiveOpts, showDiagram]);
  const diagram = diagramResult.diagram;
  const tagScope = useMemo(() => diagram && tagsOpen ? costTagScope(diagram, selectedTag, renderedModel) : null, [diagram, tagsOpen, selectedTag, renderedModel]);
  function selectTag(tagName: string) {
    setSelectedTag((previous) => previous === tagName ? null : tagName);
    if (viewMode === 'form') setViewMode('split');
    // On stacked layouts, bring the diagram into view after it has mounted.
    if (window.matchMedia('(max-width: 1100px)').matches) requestAnimationFrame(() => {
      diagramPanel.current?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
  }
  const diagramError = diagramResult.error ?? routing.error ?? (loadHomeInventory ? homePreview.error : undefined);
  const diagramStatus = diagramError ? 'error'
    : routing.deferred || (loadHomeInventory && homePreview.deferred) ? 'editing'
    : routing.status === 'ready' && loadHomeInventory ? homePreview.status : routing.status;
  const previewMessage = diagramError?.split('\n')[0].replace(/^RUNTIME ERROR:\s*/, '');
  const retryPreview = !diagramResult.error && !routing.error && loadHomeInventory && homePreview.error ? homePreview.retry : routing.retry;
  const diagramPending = routing.pending || (loadHomeInventory && homePreview.pending);
  function exportDiagram() {
    if (diagramStatus !== 'ready' || !getDiagram || snapshot?.model !== model) throw new Error('Wait for the current diagram preview before exporting.');
    return getDiagram(diagramPhase(WIZARD_STEPS.length), REVIEW_DIAGRAM_OPTIONS);
  }
  // Flow traces drive the step-by-step hop list in the sidebar (the diagram reads
  // the same traces via buildGraph). Only meaningful in diagram-only mode.
  const flowTraces = useMemo(
    () => {
      if (!flowLayer || !snapshot) return [];
      return effectiveOpts.allFlows
        ? buildFlowTraces(snapshot.model, allFlowIds(snapshot.model, bastion), 'kind', snapshot.preview.tables, bastion)
        : buildFlowTraces(snapshot.model, effectiveOpts.activeFlows ?? [], 'flow', snapshot.preview.tables, bastion);
    },
    [flowLayer, effectiveOpts.activeFlows, effectiveOpts.allFlows, snapshot, bastion],
  );
  // Manual packet stepping: null = auto-play, a number = that 0-based hop.
  function onFlowStep(id: string, action: 'prev' | 'next' | 'play' | 'goto', hop?: number) {
    const grp = flowGroup;
    const n = flowTraces.find((t) => grp(t.id) === id)?.hops.length ?? 0;
    setFlowSteps((prev) => {
      const cur = prev[id];
      const next = action === 'play' ? null
        : action === 'goto' ? Math.max(0, Math.min(hop ?? 0, n - 1))
        : action === 'next' ? (cur == null ? 0 : Math.min(cur + 1, n - 1))
        : (cur == null ? 0 : Math.max(cur - 1, 0));
      return { ...prev, [id]: next };
    });
  }
  const configText = useMemo(() => serializeConfig(model, diagramPhase(activeStep), true), [model, activeStep]);

  function resetWizard() {
    if (!window.confirm('Clear all inputs for this Landing Zone?')) return;
    reset();
  }

  function registerTopBarDebugClick() {
    const result = registerDebugClick(debugClicks.current, Date.now());
    debugClicks.current = result.sequence;
    if (result.activated) setDebugMode(true);
  }

  const previewError = diagramStatus === 'error' && <div style={{ margin: '0 20px 12px' }}>
    <FieldError id="diagram-preview-error" error={previewMessage} />
  </div>;

  // Back / Next live in one full-width footer beneath the workspace so they do
  // not interrupt either column or change position between steps.
  const prevStep = WIZARD_STEPS.find((s) => s.id === activeStep - 1);
  const nextStep = WIZARD_STEPS.find((s) => s.id === activeStep + 1);
  const stepNav = (
    <nav style={layout.stepFooter} className="wizard-footer-nav" aria-label="Step navigation">
      {prevStep ? (
        <button
          type="button"
          style={{ ...layout.secondary, justifySelf: 'start', gridColumn: 1 }}
          className="wizard-prev-button"
          aria-label={`Back to step ${prevStep.id}: ${prevStep.label}`}
          onClick={() => changeStep(prevStep.id)}
        >
          ← Back: {prevStep.label}
        </button>
      ) : <span />}
      <span style={layout.stepPosition}>Step {activeStep} of {WIZARD_STEPS.length}</span>
      {nextStep && (
        <button
          type="button"
          style={{ ...layout.primary, justifySelf: 'end', gridColumn: 3 }}
          className="wizard-next-button"
          aria-label={`Continue to step ${nextStep.id}: ${nextStep.label}`}
          onClick={() => changeStep(nextStep.id)}
        >
          Next: {nextStep.label} →
        </button>
      )}
      {!nextStep && <span />}
    </nav>
  );

  return (
    <div style={layout.app}>
      <TopBar
        onEmptySpaceClick={registerTopBarDebugClick}
        center={<ViewModeToggle mode={viewMode} onChange={changeView} />}
        right={(
          <>
            <span role="status" className="studio-save-status" style={{ ...layout.saveState, color: saveState === 'error' ? '#ffd1cc' : '#dff4df' }}>
              {saveState === 'error' ? 'Not saved' : <span key={saveRevision} className={`studio-save-confirmation${saveRevision ? ' studio-save-confirmation--updated' : ''}`}>
                Saved<span className="studio-save-location"> locally</span>
              </span>}
            </span>
            <button type="button" style={layout.navBtn} onClick={resetWizard} disabled={!!homeSource && !homeSource.model}>Reset</button>
          </>
        )}
      />

      <div style={layout.page} className={`studio-page${showDiagram ? ' studio-page--visual' : ''}`}>
        {showForm && (
          <>
            <div style={layout.header}>
              <div>
                <h1 style={{ ...layout.title, marginTop: 0 }}>{name}</h1>
                <p style={layout.sub}>Step {activeStep} of {WIZARD_STEPS.length}: {activeStepLabel}</p>
              </div>
            </div>

            <WizardStepper active={activeStep} onSelect={changeStep} />
          </>
        )}

        <div
          style={{ ...layout.grid, gridTemplateColumns: gridCols, ...(tagsOpen ? governanceTheme : {}) }}
          className={`studio-workspace${viewMode === 'split' ? ' studio-workspace--split' : ''}${flowsOpen ? ' studio-workspace--flows' : ''}${tagsOpen ? ' studio-workspace--tags' : ''}`}
        >
            {showForm && (
              <div ref={formPanel} className="studio-form-panel" role="region" aria-label="Landing zone configuration" tabIndex={viewMode === 'split' ? 0 : undefined}
                {...editorInputHandlers}
                style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
                {activeStep === WIZARD_STEP.foundation ? (
                  <FoundationStep name={name} onNameChange={onNameChange} onNameBlur={onNameBlur} nameError={nameError}
                    primaryDesigns={primaryDesigns} onUsePrimary={configureSecondary} deploymentError={deploymentError}
                    onConfigureSecondary={designId && secondaryRegion ? () => configureSecondary(designId, secondaryRegion) : undefined} />
                ) : activeStep === WIZARD_STEP.security ? (
                  <>
                    <IamStep
                      identityInventory={identityModel && identityPreview.status === 'ready' && identityPreview.snapshot?.model === identityModel
                        ? identityPreview.snapshot.preview.inventory : undefined}
                      identityDomainsLoading={!!identityModel && identityPreview.status === 'loading'} />
                    <SecurityStep />
                  </>
                ) : activeStep === WIZARD_STEP.network ? (
                  <HubNetworkStep />
                ) : activeStep === WIZARD_STEP.projects ? (
                  <EnvNetworkStep />
                ) : activeStep === WIZARD_STEP.platforms ? (
                  <PlatformsStep />
                ) : activeStep === WIZARD_STEP.governance ? (
                  <>
                    <ObservabilityCostStep selectedTag={selectedTag} onTagSelect={selectTag}
                      tagConfigurationAction={tagsEnabled ? <button ref={tagConfigurationButton} type="button" className="studio-flow-button" style={{ ...layout.flowBtn, minHeight: 44, padding: '8px 10px', fontSize: 13, borderRadius: 6 }}
                        onClick={openTagConfiguration} title="Configure tags alongside the full-width diagram">
                        Show tag configuration ⤢
                      </button> : undefined}
                      uncoveredCostResources={routing.status === 'ready' && snapshot?.model === model ? snapshot.preview.uncoveredCostResources : undefined} />
                    {tagsEnabled && <a className="guide-link" href={finOpsGovernanceImage} target="_blank" rel="noreferrer"
                      aria-label="Open FinOps tagging example at full size">View FinOps tagging example ↗</a>}
                    <NotificationsSection />
                  </>
                ) : activeStep === WIZARD_STEP.review ? (
                  <ReviewStep designName={name} getDiagram={exportDiagram} diagramStatus={diagramStatus}
                    diagramError={previewMessage} onRetryPreview={retryPreview}
                    diagramFields={[...routing.incompleteFields, ...(loadHomeInventory
                      ? homePreview.incompleteFields.map((field) => `Primary · ${field}`) : [])]}
                    generatedFiles={routing.status === 'ready' && routing.snapshot?.model === model ? routing.snapshot.preview.files : undefined}
                    uncoveredCostResources={routing.status === 'ready' && snapshot?.model === model ? snapshot.preview.uncoveredCostResources : undefined} />
                ) : null}
                {activeStep !== WIZARD_STEP.review && previewError}
              </div>
            )}

            {showDiagram && (
              <ReactFlowProvider>
              <section ref={diagramPanel} className="studio-diagram-panel" aria-labelledby="wizard-diagram-title" style={layout.panel}>
                <div style={layout.panelAccent} />
                <div style={layout.diagramHeader}>
                  <div className="studio-info-heading" style={{ marginBottom: 0 }}>
                    <h2 id="wizard-diagram-title" style={layout.diagramTitle}>{diagramTitle}</h2>
                    {flowLayer && <InfoButton title="Routing tables and flows"><p>Tables come from the current Blueprint Factory configuration. Dynamic DRG rows preview the routes allowed by its import distributions. Remote peering routes are expectations based on the remote CIDRs you supplied.</p><p>This is a configuration preview, not live OCI routing state. The packet follows the network connection lines and briefly highlights the rule used at each hop.</p></InfoButton>}
                  </div>
                  {viewMode === 'split' && canTraceFlows && (
                    <button type="button" className="studio-flow-button" style={layout.flowBtn} onClick={openFlows} title="Show network flows in the full-width diagram">
                      Show network flows ⤢
                    </button>
                  )}
                  <DiagramZoomControls disabled={!diagram || diagramPending}
                    observabilityNodes={activeStep === WIZARD_STEP.governance ? diagram?.nodes : undefined} />
                </div>
                {tagScope && <div className="cost-tag-scope-notice" role="status">
                  <div><strong>{tagScope.tagName}</strong>
                    {tagScope.groups ? <>
                      <p style={{ margin: '4px 0' }}>{tagScope.message ?? (tagScope.tagName === 'tag-lz-business-unit'
                        ? 'Business units follow their assigned cost centers on generated resources.'
                        : tagScope.tagName === 'tag-lz-project'
                        ? 'Resources outside project areas use notapplicable. Each project area shows its project tag value.'
                        : 'The colors identify tag values on generated resources.')}</p>
                      <div className="cost-tag-scope-legend" aria-label={tagScope.tagName === 'tag-lz-platform' ? 'Platform tag legend' : tagScope.tagName === 'tag-lz-cost-center' ? 'Cost center tag legend' : tagScope.tagName === 'tag-lz-business-unit' ? 'Business unit tag legend' : tagScope.tagName === 'tag-lz-project' ? 'Project tag legend' : 'Environment tag legend'}>
                        {tagScope.groups.map((group) => <span key={group.id}>
                          <i aria-hidden="true" className={`cost-tag-scope-swatch${group.color ? '' : ` cost-tag-scope-swatch--${group.id}`}`} style={group.color ? { border: `3px solid ${group.color}` } : undefined} />
                          {tagScope.tagName === 'tag-lz-owner' && `${group.label}: `}<code>{group.id}</code>
                        </span>)}
                      </div>
                    </> : <><br />All landing zone: the tag default is inherited by child compartments. Explicit resource values can override it.</>}
                  </div>
                  <button type="button" onClick={() => setSelectedTag(null)}>Clear tag highlight</button>
                </div>}
                {!showForm && previewError}
                {!!diagram?.flowErrors?.length && <div style={{ margin: '0 20px 12px' }}>
                  <ErrorNotice title="Flow preview unavailable">{diagram.flowErrors.map((message) => <div key={message}>{message}</div>)}</ErrorNotice>
                </div>}
                <div className="studio-diagram-canvas" aria-busy={diagramPending} data-preview-state={diagramStatus}
                  style={layout.diagramCanvas}>
                  {diagram ? <div style={{ height: '100%' }} inert={diagramPending || undefined}>
                      <LzDiagram diagram={diagram}
                        tagScope={tagScope} options={effectiveOpts} onOptionsChange={flowLayer ? setDiagramLayers : undefined} flowSteps={flowSteps} showFlowControl={canTraceFlows} showEndpointControl={supportsFlowTracing} flowFocus={flowsOpen ? flowFocus : null}
                        onFlowSelect={flowsOpen ? selectFlow : undefined} onFlowHover={(group) => setFlowFocus(group ? { group } : null)} />
                  </div> : <div role="status" style={{ height: '100%', display: 'grid', placeItems: 'center', color: oracle.textMuted, fontSize: 13 }}>
                    {diagramStatus === 'error' ? 'Diagram unavailable' : diagramStatus === 'editing' ? 'Complete the network fields to prepare the diagram.' : 'Preparing diagram…'}
                  </div>}
                  {diagram && diagramPending && <div style={{ position: 'absolute', inset: 0, zIndex: 3000 }}>
                    <span role="status" style={{ position: 'absolute', top: 12, left: 12, padding: '4px 8px', background: oracle.surface, color: oracle.textMuted, fontSize: 13 }}>{diagramStatus === 'editing' ? 'Finish editing and complete CIDR fields to update the diagram.' : 'Updating diagram…'}</span>
                  </div>}
                </div>
              </section>
              </ReactFlowProvider>
            )}

            {tagsOpen && <div className="studio-tag-sidebar-container" {...editorInputHandlers}>
              <TagConfigurationSidebar selectedTag={selectedTag} onTagSelect={selectTag} onClose={closeTagConfiguration}
                uncoveredCostResources={routing.status === 'ready' && snapshot?.model === model ? snapshot.preview.uncoveredCostResources : undefined} />
            </div>}

            {flowsOpen && (
              <div className="studio-flow-sidebar" style={{ height: 'calc(100vh - 185px)' }} inert={routing.pending || undefined}>
                <FlowSidebar
                  bastionAvailable={!!bastion?.targets.length}
                  externalConnections={hybridRoutes(renderedModel)}
                  ingressAvailable={hasHubLoadBalancer(renderedModel)}
                  environments={flowEnvironments}
                  active={effectiveOpts.activeFlows ?? []}
                  traces={flowTraces}
                  steps={flowSteps}
                  onStep={onFlowStep}
                  onChange={(next) => setDiagramOpts((o) => ({ ...o, activeFlows: next }))}
                  collapsed={flowsCollapsed}
                  onToggleCollapse={() => setFlowsCollapsed((c) => !c)}
                  onFocusChange={setFlowFocus}
                  allFlows={!!effectiveOpts.allFlows}
                  onAllFlowsChange={(allFlows) => setDiagramOpts((o) => ({ ...o, allFlows, focusFlow: undefined }))}
                  selected={effectiveOpts.focusFlow ?? null}
                  onSelect={selectFlow}
                />
              </div>
            )}
        </div>

        {stepNav}

        {debugMode && (
          <JsonViewer title="Landing Zone Config" value={configText} onClose={() => setDebugMode(false)} />
        )}
      </div>
    </div>
  );
}

function WizardEditor({ id, initialName, initialModel, homeLzId }: { id: string; initialName: string; initialModel: LzModel; homeLzId?: string }) {
  const [name, setName] = React.useState(initialName);
  const lastSavedName = React.useRef(initialName);
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [storageError, setStorageError] = React.useState<string | null>(null);
  const [saveState, setSaveState] = React.useState<'saved' | 'error'>('saved');
  const [saveRevision, setSaveRevision] = React.useState(0);
  const readHome = (): HomeRegionSource | undefined => {
    if (!homeLzId) return undefined;
    const record = getLZ(id);
    const home = record ? linkedHomeRecord(record) : null;
    return { id: homeLzId, name: home?.name, model: home?.model };
  };
  const [homeSource, setHomeSource] = React.useState(readHome);
  React.useEffect(() => {
    if (!homeLzId) return;
    const refresh = () => {
      const record = getLZ(id);
      const home = record ? linkedHomeRecord(record) : null;
      const next = { id: homeLzId, name: home?.name, model: home?.model };
      setHomeSource((previous) => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
    };
    window.addEventListener('storage', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [id, homeLzId]);

  function onNameChange(value: string) {
    setName(value);
    if (!value.trim()) {
      setNameError('Name cannot be empty. The last saved name will be restored.');
      return;
    }
    const result = renameLZ(id, value);
    if (!result.ok) {
      setStorageError(result.message ?? 'Could not save the new Landing Zone name.');
      setSaveState('error');
      return;
    }
    lastSavedName.current = value.trim();
    setNameError(null);
    setStorageError(null);
    setSaveState('saved');
    setSaveRevision((revision) => revision + 1);
  }

  function onNameBlur() {
    if (!name.trim()) {
      setName(lastSavedName.current);
      setNameError(null);
      return;
    }
    if (name !== name.trim()) onNameChange(name.trim());
  }

  return (
    <WizardProvider initialModel={initialModel} homeSource={homeSource} onChange={(model) => {
      const result = saveLZ(id, model);
      setStorageError(result.ok ? null : result.message ?? 'Could not save changes to this browser.');
      setSaveState(result.ok ? 'saved' : 'error');
      if (result.ok) setSaveRevision((revision) => revision + 1);
    }}>
      {storageError && <div style={{ position: 'sticky', top: 0, zIndex: 20, padding: '0 24px', background: oracle.surface, fontFamily: FONT }}><ErrorNotice title="Changes could not be saved">{storageError}</ErrorNotice></div>}
      <WizardBody name={name} onNameChange={onNameChange} onNameBlur={onNameBlur} nameError={nameError} saveState={saveState} saveRevision={saveRevision} />
    </WizardProvider>
  );
}

export default function WizardShell() {
  const { id } = useParams();
  const record = id ? getLZ(id) : null;
  if (!record) return <Navigate to="/" replace />;
  // key by id so the provider re-initialises cleanly when switching LZs.
  let model: LzModel;
  try { model = record.disasterRecovery ? legacyRegionalModel(record.model, record.disasterRecovery.draft) : normalizeModel(record.model); }
  catch (error) {
    return <main style={{ padding: 32, fontFamily: FONT, color: oracle.text, background: oracle.surface }}>
      <h1>This saved DR design needs review</h1>
      <ErrorNotice>{error instanceof Error ? error.message : 'This combined design cannot be represented by the standard editor.'}</ErrorNotice>
      <p>The original Home and DR source and its existing downloads remain saved. Return home to download its files before creating a new regional design.</p>
      <a href={import.meta.env.BASE_URL}>Return to Landing Zones</a>
    </main>;
  }
  return <WizardEditor key={record.id} id={record.id} initialName={record.name} initialModel={model} homeLzId={record.homeLzId} />;
}
