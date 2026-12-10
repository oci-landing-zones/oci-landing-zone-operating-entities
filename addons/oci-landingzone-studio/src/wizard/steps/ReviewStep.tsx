/**
 * ReviewStep — summarises the model, then runs the *real* OCI
 * landing-zone jsonnet generator over the config the wizard has been building and
 * packages the resulting artifacts as one complete ZIP download.
 *
 * The generator is upstream's own `gen/` jsonnet, evaluated by go-jsonnet compiled
 * to WebAssembly — the same computation `gen/generate.sh` runs on the command line,
 * just in the browser. Nothing here reimplements it, so the outputs are the outputs.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useWizard } from '../wizardContext';
import { containsInlineSecrets, validateHybridConnectivity } from '../../services/hybridConnectivity';
import { oracle } from '../../theme';
import { s } from './networkEditorStyles';
import { buildConfig, serializeConfig } from '../../services/lzConfig';
import { getHubKind } from '../../services/hubKinds';
import { getOutputs, saveOutputs } from '../../services/lzStore';
import { CONFIG_FILENAME, isCurrentOutputSet } from '../../generator/outputNames';
import { generateDeploymentFiles } from '../../services/deploymentGeneration';
import { bundleFilename, downloadBlob, zipTextFiles } from '../../export/zip';
import { toDrawioPagesXml, toDrawioXml } from '../../export/toDrawio';
import { createDiagramGraph, REVIEW_DIAGRAM_OPTIONS } from '../diagramGraph';
import { loadDiagramPreview } from '../../services/diagramPreview';
import { downloadTextFile } from '../../export/download';
import { validatePlatformContracts } from '../../services/platformValidation';
import { reconcileExadata, validateExadataModel } from '../../services/exadata';
import { exadataReadiness, platformReadiness } from '../../services/platformReadiness';
import { DEFAULT_IDENTITY_DOMAIN_NAME, validateIdentityDomain } from '../../services/identityDomains';
import { validateCloudGuard } from '../../services/cloudGuard';
import { deploymentNotificationErrors } from '../../services/notificationEmails';
import { validateCostGovernance } from '../../services/costGovernance';
import { costCenterCoverageError, type UncoveredCostResource } from '../../services/costCenterCoverage';
import { validateRemotePeering } from '../../services/remotePeering';
import { tenancyHomeRegionFor } from '../../services/deploymentTopology';
import { validateRegionalDeployment } from '../../services/regionalDeployment';
import { BASTION_DOCUMENTATION_URL, validateBastion } from '../../services/bastion';
import { regionShortNameError } from '../../services/regions';
import {
  APPLY_STEP, DEPLOY_TO_OCI_URL, EXISTING_DEPLOYMENT_STEP, HUB_C_BACKEND_STEPS, ORCHESTRATOR_VERSION, UPDATE_STEP,
  ORCHESTRATOR_URL as LANDING_ZONE_ORCHESTRATOR_URL,
  ORCHESTRATOR_RELEASE_URL as LANDING_ZONE_ORCHESTRATOR_RELEASE_URL,
  PRIVATE_SOURCE_STEP, RESOURCE_MANAGER_STACKS_URL, completionNetwork, ENVIRONMENT_SECURITY_ZONES_GUIDE, environmentSecurityZonesSteps,
  deploymentCliSteps, deploymentFollowUpHeadings, deploymentHandover, deploymentOutputs, deploymentPrerequisites, deploymentReadme, deploymentSettings, expectedDeploymentFiles, plannedDeploymentStages,
} from '../../services/deployment';
import { ErrorNotice } from '../../components/FieldError';
import type { DiagramModel, LzModel } from '../../model/types';

interface RunResult {
  config: string;
  files: Record<string, string>;
}

function splitOutputs(config: string, files: Record<string, string>): RunResult {
  return { config, files };
}

const local: Record<string, CSSProperties> = {
  note:      { ...s.intro, lineHeight: 1.6, marginBottom: 16 },
  sumGrid:   { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '0 24px', margin: '8px 0 12px' },
  sumCell:   { padding: '10px 0', borderBottom: `1px solid ${oracle.border}`, minWidth: 0 },
  sumLabel:  { fontSize: 13, color: oracle.textMuted, marginBottom: 3 },
  sumValue:  { fontSize: 15, fontWeight: 600, color: oracle.ink, margin: 0, overflowWrap: 'anywhere' },
  counts:    { display: 'flex', flexWrap: 'wrap', gap: '6px 20px', padding: 0, margin: '0 0 24px', listStyle: 'none', fontSize: 13, lineHeight: 1.5, color: oracle.textMuted },

  runRow:    { display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginTop: 18, marginBottom: 8 },
  primary:   { padding: '11px 20px', fontSize: 13.5, fontWeight: 800, border: `1px solid ${oracle.redDark}`, borderRadius: 4, background: oracle.red, color: '#fff', cursor: 'pointer', fontFamily: 'inherit' },
  primaryOff:{ opacity: 0.55 },
  secondary: { padding: '11px 20px', fontSize: 13.5, fontWeight: 700, border: `1px solid ${oracle.borderStrong}`, borderRadius: 4, background: oracle.surface, color: oracle.text, cursor: 'pointer', fontFamily: 'inherit' },
  stale:     { display: 'flex', gap: 8, alignItems: 'center', padding: '9px 12px', border: `1px solid ${oracle.borderStrong}`, background: oracle.surfaceAlt, borderRadius: 6, fontSize: 12.5, color: oracle.text, margin: '14px 0 0' },


  links: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginTop: 8, fontSize: 12.5 },
};

const RESOURCE_MANAGER_CREATE_STACK_GUIDE_URL = 'https://docs.oracle.com/en-us/iaas/Content/ResourceManager/Tasks/create-stack.htm';
const RESOURCE_MANAGER_PLAN_GUIDE_URL = 'https://docs.oracle.com/en-us/iaas/Content/ResourceManager/Tasks/create-job-plan.htm';
const RESOURCE_MANAGER_APPLY_GUIDE_URL = 'https://docs.oracle.com/en-us/iaas/Content/ResourceManager/Tasks/create-job-apply.htm';

function Setting({ name, value }: { name: string; value?: string | boolean }) {
  return (
    <code className="required-setting">
      <span className="required-setting-name">{name}</span>
      {value !== undefined && <><span className="required-setting-equals"> = </span><span className="required-setting-value">{typeof value === 'boolean' ? String(value) : <>&quot;{value}&quot;</>}</span></>}
    </code>
  );
}

function DeploymentText({ text }: { text: string }) {
  return <>{text.split(/`([^`]+)`/g).map((part, index) => {
    if (index % 2 === 0) return part;
    if (/^[\w./-]+\.(?:json|jsonnet|tfvars|tfplan|txt)$/.test(part)) {
      return <code className="deployment-file" key={index}>{part}</code>;
    }
    const setting = /^([a-z][a-z0-9_]*)(?: = ("[^"]*"|true|false))?$/.exec(part);
    if (setting) {
      const raw = setting[2];
      const value = raw === undefined ? undefined : raw.startsWith('"') ? raw.slice(1, -1) : raw === 'true';
      return <Setting key={index} name={setting[1]} value={value} />;
    }
    return <code className="deployment-code" key={index}>{part}</code>;
  })}</>;
}

interface ReviewProps {
  designName: string;
  getDiagram?: () => DiagramModel;
  diagramStatus?: 'ready' | 'editing' | 'loading' | 'error';
  diagramFields?: readonly string[];
  diagramError?: string;
  onRetryPreview?: () => void;
  generatedFiles?: readonly string[];
  uncoveredCostResources?: readonly UncoveredCostResource[];
}

export default function ReviewStep({ designName, getDiagram, diagramStatus = 'ready', diagramFields = [], diagramError, onRetryPreview,
  generatedFiles, uncoveredCostResources }: ReviewProps) {
  const { model, homeSource } = useWizard();
  const regional = model.foundation.stackScope === 'regional';
  const { id } = useParams();
  const [busy, setBusy] = useState(false);
  const [diagramBusy, setDiagramBusy] = useState(false);
  const [exportFailure, setExportFailure] = useState<{ model: LzModel; message: string }>();
  const generationRequest = useRef<AbortController | null>(null);
  const diagramRequest = useRef<AbortController | null>(null);
  useEffect(() => () => { generationRequest.current?.abort(); }, []);
  useEffect(() => () => { diagramRequest.current?.abort(); }, [model, homeSource]);
  const [error, setError] = useState<string | null>(null);
  // Show the last generated file list when returning to Review.
  const [result, setResult] = useState<RunResult | null>(() => {
    const saved = id ? getOutputs(id) : null;
    return saved ? splitOutputs(saved.config, saved.files) : null;
  });

  const configText = useMemo(() => serializeConfig(model), [model]);
  const deploymentConfig = useMemo(() => buildConfig(model), [model]);
  const hub = getHubKind(model.network.hubKind);
  const exacc = exadataReadiness(model, 'exacc');
  const exacs = exadataReadiness(model, 'exacs');
  const contractErrors = useMemo(() => {
    const shortNameError = regionShortNameError(model.foundation.regionShortName);
    const coverageError = costCenterCoverageError(uncoveredCostResources ?? [], model);
    return [...new Set([
      ...(shortNameError ? [shortNameError] : []),
      ...validatePlatformContracts(model), ...validateExadataModel(model),
      ...validateIdentityDomain(model),
      ...validateBastion(model),
      ...validateCloudGuard(model),
      ...deploymentNotificationErrors(model),
      ...validateCostGovernance(model),
      ...(coverageError ? [coverageError] : []),
      ...validateHybridConnectivity(model), ...validateRemotePeering(model), ...validateRegionalDeployment(model, homeSource?.model),
      ...platformReadiness(model, 'oke_simple').errors,
    ])];
  }, [model, homeSource?.model, uncoveredCostResources]);
  const currentReview = useRef({ configText, contractErrors });
  useLayoutEffect(() => { currentReview.current = { configText, contractErrors }; }, [configText, contractErrors]);
  const hasSecrets = containsInlineSecrets(model.hybridConnectivity);
  const prerequisites = deploymentPrerequisites(deploymentConfig);
  const handover = deploymentHandover(deploymentConfig);
  const stale = result !== null && (!isCurrentOutputSet(result, configText)
    || !Object.hasOwn(result.files, completionNetwork(deploymentConfig)));
  const deployFiles = generatedFiles ? [...generatedFiles] : result && !stale
    ? Object.keys(result.files)
    : expectedDeploymentFiles(deploymentConfig);
  const [firstStage, secondStage] = plannedDeploymentStages(deploymentConfig, deployFiles);
  const zoneSteps = environmentSecurityZonesSteps(deploymentConfig, deployFiles);
  const followUpHeadings = deploymentFollowUpHeadings(Boolean(secondStage), zoneSteps.length > 0);
  const outputSteps = deploymentOutputs(deploymentConfig, deployFiles).map((step) => <p key={step}><DeploymentText text={step} /></p>);

  function downloadResult(runResult: RunResult) {
    downloadBlob(
      bundleFilename(designName),
      zipTextFiles({ [CONFIG_FILENAME]: runResult.config, ...runResult.files,
        'README.txt': deploymentReadme(buildConfig(model), Object.keys(runResult.files)) }),
    );
  }

  async function run(): Promise<RunResult | null> {
    const controller = new AbortController();
    generationRequest.current = controller;
    setBusy(true);
    setError(null);
    try {
      const out = await generateDeploymentFiles({ model }, controller.signal);
      if (controller.signal.aborted) return null;
      if (currentReview.current.contractErrors.length) throw new Error(currentReview.current.contractErrors.join('\n'));
      if (out.config !== currentReview.current.configText) {
        throw new Error('The model changed while generating. Review the updated design and try again.');
      }
      setResult(out);
      // Persist so the saved-builds overview can offer the artifacts too.
      if (id) {
        const persisted = saveOutputs(id, { config: out.config, files: out.files });
        if (!persisted.ok) setError(persisted.message ?? 'The ZIP was downloaded, but could not be retained in this browser.');
      }
      return out;
    } catch (err) {
      if (controller.signal.aborted) return null;
      // Keep the previous snapshot; download eligibility still checks config and output format.
      setError(hasSecrets ? 'Generation failed. Check connectivity settings and required fields; secret values are omitted from diagnostics.' : err instanceof Error ? err.message : String(err));
      return null;
    } finally {
      generationRequest.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function generateAndDownload() {
    if (generationRequest.current) return;
    if (contractErrors.length > 0) {
      setError(contractErrors.join('\n'));
      return;
    }
    const generated = await run();
    if (generated && isCurrentOutputSet(generated, currentReview.current.configText)) downloadResult(generated);
  }

  async function downloadDrawio() {
    const filename = bundleFilename(designName).replace(/-lz-outputs\.zip$/, '.drawio');
    const controller = new AbortController();
    diagramRequest.current?.abort();
    diagramRequest.current = controller;
    setDiagramBusy(true);
    setExportFailure(undefined);
    try {
      if (!getDiagram) throw new Error('Wait for the current diagram preview before exporting.');
      const diagram = getDiagram();
      let xml: string;
      if (regional && homeSource) {
        if (!homeSource.model) throw new Error('The linked Primary configuration is unavailable. Restore it before exporting both diagrams.');
        const homeModel = reconcileExadata(homeSource.model);
        const preview = await loadDiagramPreview(homeModel, controller.signal);
        if (controller.signal.aborted) return;
        const homeDiagram = createDiagramGraph(homeModel, preview)(5, REVIEW_DIAGRAM_OPTIONS);
        xml = toDrawioPagesXml([{ name: 'DR', diagram }, { name: 'Primary', diagram: homeDiagram }]);
      } else {
        xml = toDrawioXml(diagram, regional ? 'DR' : 'Landing Zone');
      }
      if (!controller.signal.aborted) downloadTextFile(filename, xml, 'application/xml');
    } catch (error) {
      if (!controller.signal.aborted) setExportFailure({ model, message: error instanceof Error ? error.message : String(error) });
    } finally {
      if (diagramRequest.current === controller) {
        diagramRequest.current = null;
        setDiagramBusy(false);
      }
    }
  }

  const envCount = model.environments.filter((e) => e.name.trim()).length;

  const hasSecondary = regional || (model.foundation.deploymentMode
    ? model.foundation.deploymentMode === 'primary-secondary' : Boolean(model.foundation.drRegion));
  return (
    <div style={s.col}>
      <section style={s.panel}>
        <div style={s.accent} />
        <div style={s.body}>
          <h2 style={s.title}>Review your landing zone</h2>
          {regional && <p style={local.note}><strong>DR regional stack.</strong> IAM, governance, Cloud Guard and Security Zones are excluded from this download.</p>}
          <dl className="review-summary-grid" style={local.sumGrid}>
            {[
              ['Deployment', regional ? 'Secondary (DR)' : hasSecondary ? 'Primary + Secondary' : 'Only Primary'],
              ['Tenancy home region', tenancyHomeRegionFor(model.foundation) || 'Select in Foundations'],
              ['Primary region', (regional ? model.foundation.homeRegion : model.foundation.region) || 'Select in Foundations'],
              ...(hasSecondary
                ? [['Secondary region', (regional ? model.foundation.region : model.foundation.drRegion) || 'Select in Foundations']] : []),
              ['Identity domain', model.foundation.identityDomainName ?? DEFAULT_IDENTITY_DOMAIN_NAME],
              ['CIS benchmark', `Level ${model.foundation.cisLevel}`],
              ['Hub', hub?.label ?? model.network.hubKind],
              ...(!regional ? [
                ['Cloud Guard', model.foundation.cloudGuardEnabled !== false ? 'Managed by this stack' : 'Managed externally'],
                ['Landing zone Security Zone', model.foundation.landingZoneSecurityZone !== false ? 'Recipe 01' : 'Off'],
                ['Environment Security Zones', model.environments.filter((env) => env.securityZone).map((env) => env.name).join(', ') || 'Off'],
              ] : []),
              ['Vulnerability Scanning', model.foundation.vulnerabilityScanningEnabled !== false ? 'On' : 'Off'],
              ['OCI Bastion', model.bastion?.enabled ? 'Hub management subnet' : 'Off'],
            ].map(([label, value]) => (
              <div key={label} style={local.sumCell}>
                <dt style={local.sumLabel}>{label}</dt>
                <dd style={local.sumValue}>{value}</dd>
              </div>
            ))}
          </dl>
          <ul style={local.counts} aria-label="Workloads and realm">
            <li>Realm {model.foundation.realm.toUpperCase()}</li>
            <li>{envCount} {envCount === 1 ? 'environment' : 'environments'}</li>
            <li>{model.projects.length} {model.projects.length === 1 ? 'project' : 'projects'}</li>
            {model.platforms.length > 0 && <li>{model.platforms.length} environment platforms</li>}
            {model.sharedPlatforms.length > 0 && <li>{model.sharedPlatforms.length} shared platforms</li>}
            {model.exadata.exacc.enabled && <li>EXACC: {exacc.status}</li>}
            {model.exadata.exacs.enabled && <li>EXACS: {exacs.status}</li>}
          </ul>

          <h3 style={{ ...s.title, fontSize: 16 }}>Download deployment files</h3>
          {hasSecrets && <p role="note">This download contains the secret values entered in this session. Store it privately. Secret values and these generated files are not retained in browser storage.</p>}
          <div style={local.note}>
            Download this design and its deployment files as a ZIP. Review the files and replace placeholders before deploying.
          </div>
          {contractErrors.length > 0 && (
            <ErrorNotice title="Complete these settings before downloading">
              <ul>{contractErrors.map((message) => <li key={message}>{message}</li>)}</ul>
            </ErrorNotice>
          )}

          <div style={local.runRow}>
            <button
              type="button"
              style={busy || contractErrors.length > 0 ? { ...local.primary, ...local.primaryOff, cursor: busy ? 'progress' : 'not-allowed' } : local.primary}
              onClick={generateAndDownload}
              disabled={busy || contractErrors.length > 0}
            >
              {busy ? 'Preparing download…' : 'Download files'}
            </button>
            <button type="button" style={local.secondary} onClick={downloadDrawio} disabled={diagramStatus !== 'ready' || !getDiagram || diagramBusy}>
              {diagramBusy ? 'Preparing diagram…' : 'Export diagram (.drawio)'}
            </button>
          </div>

          {diagramStatus === 'editing' && <ErrorNotice title="Complete these settings before exporting the diagram">
            {diagramFields.length ? <><p>Enter a complete CIDR in each field listed below.</p>
              <ul>{diagramFields.map((field, index) => <li key={index}>{field}</li>)}</ul></>
              : <p>Finish editing the active field to update the preview.</p>}
          </ErrorNotice>}
          {diagramStatus === 'loading' && <p role="status" style={local.note}>Preparing the diagram preview…</p>}
          {diagramStatus === 'error' && <ErrorNotice title="Could not prepare the diagram preview">
            <p>{diagramError || 'The diagram preview could not be generated.'}</p>
            {onRetryPreview && <button type="button" style={local.secondary} onClick={onRetryPreview}>Retry preview</button>}
          </ErrorNotice>}
          {diagramStatus === 'ready' && exportFailure?.model === model &&
            <ErrorNotice title="Could not export the diagram">{exportFailure.message}</ErrorNotice>}

          {regional && <p style={s.help}>{homeSource
            ? 'The .drawio file includes separate DR and Primary pages. The linked Primary configuration must be available.'
            : 'This standalone DR design has no linked Primary configuration. Its export contains only the DR diagram.'}</p>}

          {error && (
            <ErrorNotice title="Could not prepare the download">{error}</ErrorNotice>
          )}
        </div>
      </section>

      <section className="deployment-guide" style={s.panel}>
        <div style={s.accent} />
        <div style={s.body}>
          <h2 style={s.title}>Deploy with OCI Resource Manager</h2>
          <div style={local.note}>
            Resource Manager runs the <a className="guide-link" href={LANDING_ZONE_ORCHESTRATOR_RELEASE_URL} target="_blank" rel="noreferrer">Landing Zone Orchestrator {ORCHESTRATOR_VERSION} ↗</a> with your generated JSON files. {secondStage ? 'Use the same stack for both phases.' : 'Deploy these files in one stack with one plan and apply.'}
          </div>
          {(!result || stale) && <p style={local.note}>File lists are a preview of this design. Download the current files before deployment.</p>}
          <div className="deployment-step">
            <h3>1. Prepare the files</h3>
            {regional && homeSource && <p><Link className="guide-link" to={`/lz/${homeSource.id}?step=review`} target="_blank" rel="noreferrer">Open Primary deployment Review ↗</Link> to follow its deployment steps.</p>}
            <ul className="deployment-list">
              {prerequisites.map((step) => <li key={step}><DeploymentText text={step} /></li>)}
              <li>{PRIVATE_SOURCE_STEP}</li>
              <li>Upload only the generated deployment JSON files; do not mix them with published blueprint files.</li>
            </ul>
          </div>
          <div className="deployment-step">
            <h3>{secondStage ? '2. Create and apply phase 1' : '2. Create and apply'}</h3>
            <p>Open <a className="guide-link" href={DEPLOY_TO_OCI_URL} target="_blank" rel="noreferrer">Deploy to OCI ↗</a> for a prefilled <strong>Create Stack</strong> wizard using the Landing Zone Orchestrator and private Object Storage configuration source. Select <code className="deployment-code">rms-facade</code> as the working directory.</p>
            <p>In the stack variables, confirm <Setting name="configuration_source" value="ocibucket" />. Enter your bucket name in <Setting name="oci_configuration_bucket" /> and set <Setting name="oci_configuration_objects" /> to exactly these {secondStage ? 'phase 1' : 'deployment'} files:</p>
            <ul className="deployment-files" aria-label={secondStage ? 'Phase 1 files' : 'Deployment files'}>{firstStage.files.map((file) => <li key={file}><code className="deployment-file">{file}</code></li>)}</ul>
            {deploymentSettings(deploymentConfig, deployFiles).map((step) => <p key={step}><DeploymentText text={step} /></p>)}
            <p>{APPLY_STEP}</p>
            {!secondStage && outputSteps}
          </div>
          {secondStage && <div className="deployment-step">
            <h3>3. Update and apply phase 2</h3>
            {model.network.hubKind === 'hub_c' && <ul className="deployment-list">
              {HUB_C_BACKEND_STEPS.map((step) => <li key={step}><DeploymentText text={step} /></li>)}
            </ul>}
            <p>In the same stack, edit the variables. Replace <Setting name="oci_configuration_objects" /> with exactly these phase 2 files. Keep the files listed again and include the remaining controls and workloads:</p>
            <ul className="deployment-files" aria-label="Phase 2 files">{secondStage.files.map((file) => <li key={file}><code className="deployment-file">{file}</code></li>)}</ul>
            <p>{UPDATE_STEP}</p>
            {outputSteps}
          </div>}
          {zoneSteps.length > 0 && <div className="deployment-step">
            <h3>{followUpHeadings.securityZones}</h3>
            <ol className="deployment-list">{zoneSteps.map((step) => <li key={step}><DeploymentText text={step} /></li>)}</ol>
            <a className="guide-link" href={ENVIRONMENT_SECURITY_ZONES_GUIDE} target="_blank" rel="noreferrer">Security Zones add-on deployment guide ↗</a>
          </div>}
          {handover.length > 0 && <div className="deployment-step">
            <h3>{followUpHeadings.externalSetup}</h3>
            <ul className="deployment-list">{handover.map((step) => <li key={step}>{step}</li>)}</ul>
            {Object.keys(model.hybridConnectivity?.ipsecs ?? {}).length > 0 && <p><a className="guide-link" href="https://docs.oracle.com/en-us/iaas/Content/Network/Tasks/settingupIPsec.htm" target="_blank" rel="noreferrer">Oracle VPN setup</a></p>}
            {(Object.values(model.hybridConnectivity?.fast_connect_virtual_circuits ?? {}).some((circuit) => circuit.provision_fc_virtual_circuit !== false) || Object.keys(model.hybridConnectivity?.cross_connect_groups ?? {}).length > 0) && <p><a className="guide-link" href="https://docs.oracle.com/en-us/iaas/Content/Network/Concepts/fastconnectoverview.htm" target="_blank" rel="noreferrer">Oracle FastConnect setup</a></p>}
          </div>}
          {model.bastion?.enabled && <div style={local.guide}>
            <h3 style={local.guideTitle}>After deployment</h3>
            <p>Use a temporary access session to open a private database web interface or connect to a virtual machine. Follow the{' '}
              <a className="guide-link" href={BASTION_DOCUMENTATION_URL} target="_blank" rel="noreferrer">Connect through OCI Bastion</a> guide to create a session and set up your client.
            </p>
          </div>}
          <details className="deployment-step deployment-alternative">
            <summary>Updating an existing landing zone</summary>
            <p>{EXISTING_DEPLOYMENT_STEP}</p>
          </details>
          <details className="deployment-step deployment-alternative">
            <summary>Terraform CLI or CI/CD alternative</summary>
            <p>Use the files and prerequisites listed above. Replace the Resource Manager actions with this sequence:</p>
            <ol className="deployment-list">{deploymentCliSteps(deploymentConfig, !!secondStage, deployFiles).map((step) => <li key={step}><DeploymentText text={step} /></li>)}</ol>
          </details>
          <div className="deployment-links-heading">OCI Resource Manager resources</div>
          <div className="deployment-links" style={local.links} aria-label="OCI Resource Manager resources">
            <a href={RESOURCE_MANAGER_STACKS_URL} target="_blank" rel="noreferrer"><span>Open Resource Manager stacks</span><span aria-hidden="true">↗</span></a>
            <a href={RESOURCE_MANAGER_CREATE_STACK_GUIDE_URL} target="_blank" rel="noreferrer"><span>Read: create a stack</span><span aria-hidden="true">↗</span></a>
            <a href={RESOURCE_MANAGER_PLAN_GUIDE_URL} target="_blank" rel="noreferrer"><span>Read: plan a deployment</span><span aria-hidden="true">↗</span></a>
            <a href={RESOURCE_MANAGER_APPLY_GUIDE_URL} target="_blank" rel="noreferrer"><span>Read: apply a deployment</span><span aria-hidden="true">↗</span></a>
            <a href={LANDING_ZONE_ORCHESTRATOR_URL} target="_blank" rel="noreferrer"><span>Landing Zone Orchestrator source</span><span aria-hidden="true">↗</span></a>
            <a href="https://docs.oracle.com/en-us/iaas/Content/ResourceManager/Tasks/managingconfigurationsourceproviders.htm" target="_blank" rel="noreferrer"><span>Read: private configuration sources</span><span aria-hidden="true">↗</span></a>
          </div>
        </div>
      </section>
    </div>
  );
}
