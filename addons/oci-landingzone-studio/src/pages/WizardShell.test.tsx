import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { emptyLzModel } from '../model/defaults';
import { findLinkedSecondary, getLZ, linkedHomeRecord } from '../services/lzStore';
import { buildGraph } from '../diagram/buildGraph';
import { useDiagramPreview } from '../wizard/useDiagramPreview';
import WizardShell from './WizardShell';
import { WIZARD_STEP } from '../wizard/wizardSteps';
import { defaultCostGovernance } from '../services/costGovernance';

vi.mock('../services/lzStore', async (original) => ({
  ...await original<typeof import('../services/lzStore')>(), getLZ: vi.fn(), linkedHomeRecord: vi.fn(), findLinkedSecondary: vi.fn(),
}));
vi.mock('../diagram/buildGraph', () => ({ buildGraph: vi.fn() }));
vi.mock('../wizard/useDiagramPreview', () => ({ useDiagramPreview: vi.fn() }));

beforeEach(() => {
  const model = emptyLzModel();
  vi.mocked(findLinkedSecondary).mockReturnValue(null);
  vi.mocked(getLZ).mockReturnValue({ id: 'test', name: 'Preserved design', createdAt: '', updatedAt: '', model });
  vi.mocked(useDiagramPreview).mockImplementation((current) => ({
    snapshot: { model: current, preview: { tables: [], inventory: { compartments: [], groups: [] }, files: ['network.json'] } },
    incompleteFields: [], pending: false, deferred: false, tables: [], inventory: { compartments: [], groups: [] }, status: 'ready', error: undefined, retry: vi.fn(),
  }));
});

// Server rendering cannot click a disclosure. Start from the normal wizard
// route and seed only the state the requested disclosure would select.
function renderExpandedSection(section: 'Foundation' | 'Deployment' | 'IAM' | 'Security' | 'Governance' | 'Observability', mode: 'form' | 'diagram' | 'split' = 'split') {
  if (section === 'Deployment') {
    vi.mocked(buildGraph).mockReturnValue({
      nodes: [{ id: 'tenancy', kind: 'tenancy', label: 'OCI Tenancy', x: 0, y: 0, width: 300, height: 200 }],
      edges: [],
    });
  }
  const useState = React.useState;
  let selected = false;
  const initialStep = vi.spyOn(React, 'useState').mockImplementation((initial?: unknown) => {
    if (initial === 'split') return useState<unknown>(mode);
    if (!selected && (section === 'Foundation' || section === 'Deployment') && initial === 'collapsed') {
      selected = true;
      return useState<unknown>(section.toLowerCase());
    }
    return useState(typeof initial === 'function' ? () => {
      const value = initial();
      if (selected || section === 'Foundation' || section === 'Deployment' || value !== WIZARD_STEP.foundation) return value;
      selected = true;
      if (section === 'IAM') return WIZARD_STEP.iam;
      if (section === 'Observability') return WIZARD_STEP.observability;
      return section === 'Security' ? WIZARD_STEP.security : WIZARD_STEP.governance;
    } : initial);
  });
  try {
    return renderToStaticMarkup(<MemoryRouter initialEntries={['/lz/test']}>
      <Routes><Route path="/lz/:id" element={<WizardShell />} /></Routes>
    </MemoryRouter>);
  } finally {
    initialStep.mockRestore();
  }
}

function foundationSections(html: string) {
  return [...html.matchAll(/<button[^>]* id="foundation-([a-z]+)"/g)].map((match) => match[1]);
}

function expectFoundationSection(html: string, name: 'Foundation' | 'Deployment' | 'IAM' | 'Security' | 'Governance' | 'Observability', expanded: boolean) {
  if (expanded && name === 'Deployment') {
    expect(html).toContain('aria-label="Diagram zoom percentage"');
    expect(html).toContain('aria-label="Fit all objects"');
  } else if (expanded) {
    expect(html).not.toContain('diagram-zoom-controls');
    expect(html).not.toContain('aria-label="Fit all objects"');
    expect(html).not.toContain('View alarms');
    expect(html).not.toContain('react-flow__minimap');
  }
  const buttons = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? [];
  const disclosure = buttons.find((button) => button.includes('aria-controls=') && button.includes(name));
  expect(disclosure).toBeDefined();
  expect(disclosure).toContain(`aria-expanded="${expanded}"`);
  const id = `foundation-${name.toLowerCase()}`;
  expect(disclosure).toContain(`aria-controls="${id}-panel"`);
  expect(disclosure).toMatch(new RegExp(`aria-describedby="[^"]*\\b${id}-hint\\b[^"]*"`));
  const tooltip = html.match(new RegExp(`<span[^>]*id="${id}-hint"[^>]*>[^<]*</span>`))?.[0];
  expect(tooltip).toContain('role="tooltip"');
  expect(tooltip).toContain(expanded ? 'Close advanced configuration' : 'Open for advanced configuration');

  const summary = html.match(new RegExp(`<div[^>]*id="${id}-summary"[^>]*>`))?.[0];
  const panel = html.match(new RegExp(`<div[^>]*id="${id}-panel"[^>]*>`))?.[0];
  expect(summary).toBeDefined();
  expect(summary).not.toContain('hidden=""');
  expect(panel).toBeDefined();
  expect(panel?.includes('hidden=""')).toBe(!expanded);
  expect(html.indexOf(summary!)).toBeLessThan(html.indexOf(panel!));
}

describe('wizard navigation and diagram preview', () => {
  it.each(['environment', 'project'] as const)('keeps the wizard editable with a deleted cost-center %s filter', (dimension) => {
    const model = emptyLzModel();
    model.foundation.costGovernance = { ...defaultCostGovernance(), costCenterFilters: {
      CC12345: { platform: null, environment: null, project: null, [dimension]: [`${dimension}:deleted`] },
    } };
    vi.mocked(getLZ).mockReturnValue({ id: 'test', name: 'Preserved design', createdAt: '', updatedAt: '', model });
    vi.mocked(buildGraph).mockReturnValue({ nodes: [], edges: [] });
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/lz/test']}><Routes><Route path="/lz/:id" element={<WizardShell />} /></Routes></MemoryRouter>);
    expect(html).toContain('Preserved design');
    expect(renderExpandedSection('Foundation')).toContain('id="lz-realm"');
  });
  it('starts with all six summaries visible and the Foundation diagram', () => {
    vi.mocked(buildGraph).mockReturnValue({ nodes: [], edges: [] });
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/lz/test']}><Routes><Route path="/lz/:id" element={<WizardShell />} /></Routes></MemoryRouter>);
    expect(foundationSections(html))
      .toEqual(['foundation', 'iam', 'security', 'governance', 'observability', 'deployment']);
    for (const section of ['Foundation', 'IAM', 'Security', 'Governance', 'Observability', 'Deployment'] as const) {
      expectFoundationSection(html, section, false);
    }
    expect(html).not.toContain('id="lz-general-title"');
    expect(html).not.toContain('id="foundation-environments-title"');
    expect(html).toContain('Foundation diagram');
    expect(html).toContain('Continue to step 2: Hub Network');
    expect(html).toContain('Only Primary (default)');
    expect(html).toContain('Not included');
    expect(html).not.toContain('id="lz-deployment-type"');
    expect(html).toContain('aria-label="Security summary"');
    expect(html).toMatch(/Recipe 01[^<]*CIS Level 2/);
    expect(html).toContain('<dt>FinOps tags</dt><dd>Disabled</dd>');
    expect(html).not.toContain('id="iam-identity-domain-name"');
    expect(buildGraph).toHaveBeenLastCalledWith(expect.anything(), 1, expect.objectContaining({ showIdentityDomains: false, showSecurityZones: false, showEventsAndAlarms: false }), undefined, [], expect.anything());
    expect(html).not.toContain('id="lz-observability-default"');
    expect(html).not.toContain('id="cost-budgets-title"');
    expect(html).not.toContain('id="cost-governance-tags-title"');
  });
  it.each(['linked', 'standalone'] as const)('shows only the three regional Foundations sections in a %s Secondary', (source) => {
    const primary = { id: 'primary', name: 'Primary', createdAt: '', updatedAt: '', model: emptyLzModel() };
    const secondary = emptyLzModel();
    Object.assign(secondary.foundation, { stackScope: 'regional', homeRegion: 'eu-frankfurt-1', region: 'eu-amsterdam-1' });
    vi.mocked(getLZ).mockReturnValue({ ...primary, id: 'test', name: 'Recovery', model: secondary,
      homeLzId: source === 'linked' ? primary.id : undefined });
    vi.mocked(linkedHomeRecord).mockReturnValue(source === 'linked' ? primary : null);
    const initial = renderToStaticMarkup(<MemoryRouter initialEntries={['/lz/test']}><Routes><Route path="/lz/:id" element={<WizardShell />} /></Routes></MemoryRouter>);
    for (const section of ['Foundation', 'Observability', 'Deployment'] as const) {
      expectFoundationSection(initial, section, false);
    }
    for (const section of ['Observability', 'Deployment'] as const) {
      const html = renderExpandedSection(section, 'form');
      expect(foundationSections(html)).toEqual(['foundation', 'observability', 'deployment']);
      expect(html).toContain(`id="foundation-${section.toLowerCase()}" type="button" aria-expanded="true"`);
      expect(html).toContain(section === 'Observability' ? 'id="lz-observability-default"' : 'id="lz-deployment-type"');
      expect(html).toContain('Continue to step 2: Hub Network');
    }
  });

  it.each([1, 2] as const)('keeps CIS Level %i visible in the collapsed Foundation summary', (cisLevel) => {
    const model = emptyLzModel();
    model.foundation.cisLevel = cisLevel;
    vi.mocked(getLZ).mockReturnValue({ id: 'test', name: 'CIS design', createdAt: '', updatedAt: '', model });
    const html = renderExpandedSection('Deployment');
    expectFoundationSection(html, 'Foundation', false);
    expectFoundationSection(html, 'Deployment', true);
    expectFoundationSection(html, 'Security', false);
    expectFoundationSection(html, 'Governance', false);
    expect(html).toContain('id="lz-region-short-name"');
    expect(html).toContain('<dt>Realm</dt><dd>oc1</dd>');
    expect(html).toContain('<dt>Environments</dt><dd>prod, preprod</dd>');
    expect(html).toContain(`<dt>CIS benchmark</dt><dd>CIS Level ${cisLevel}</dd>`);
    expect(html).not.toContain('id="lz-general-title"');
    expect(html).not.toContain('id="foundation-environments-title"');
    expect(html).toContain('data-preview-state="ready"');
    expect(html).toMatch(/<h2[^>]*id="wizard-diagram-title"[^>]*>Deployment diagram<\/h2>/);
    expect(html).toContain('Continue to step 2: Hub Network');
  });

  it('opens the matching Secondary in form-only view without a diagram preview', () => {
    const primary = vi.mocked(getLZ)('test')!;
    primary.model.foundation.drRegion = 'eu-amsterdam-1';
    vi.mocked(findLinkedSecondary).mockImplementation((id, region) =>
      id === 'test' && region === 'eu-amsterdam-1' ? { ...primary, id: 'linked' } : null);
    const form = () => renderExpandedSection('Deployment', 'form');
    const saved = form();
    expect(foundationSections(saved)).toEqual(['foundation', 'iam', 'security', 'governance', 'observability', 'deployment']);
    expect(saved).not.toContain('id="wizard-diagram-title"');
    expect(saved).toContain('aria-label="DR deployment: Open Secondary configuration"');
    expect(saved).toContain('>DR deployment</button>');
    primary.model.foundation.drRegion = 'eu-paris-1';
    expect(form()).toContain('aria-label="DR deployment: Configure secondary deployment"');
  });

  it('keeps the Deployment diagram heading in diagram-only view', () => {
    const html = renderExpandedSection('Deployment', 'diagram');
    expect(html).toContain('data-preview-state="ready"');
    expect(html).toMatch(/<h2[^>]*id="wizard-diagram-title"[^>]*>Deployment diagram<\/h2>/);
    expect(html).not.toContain('id="foundation-deployment-panel"');
    expect(html).toContain('aria-label="Diagram zoom percentage"');
    expect(html).toContain('aria-label="Fit all objects"');
  });

  it('opens IAM between Foundation and Security with its own diagram', () => {
    vi.mocked(buildGraph).mockReturnValue({ nodes: [], edges: [] });
    const html = renderExpandedSection('IAM');
    expectFoundationSection(html, 'IAM', true);
    expectFoundationSection(html, 'Security', false);
    expect(html).toContain('IAM diagram');
    expect(html).toContain('id="iam-identity-domain-name"');
    expect(html).not.toContain('id="security-zones-title"');
    expect(buildGraph).toHaveBeenLastCalledWith(expect.anything(), 1,
      expect.objectContaining({ showIdentityDomains: true, showSecurityZones: false }),
      undefined, [], expect.anything());
  });
  it('opens Security inside Foundations with its own diagram', () => {
    vi.mocked(buildGraph).mockReturnValue({ nodes: [], edges: [] });
    const html = renderExpandedSection('Security');
    expectFoundationSection(html, 'Foundation', false);
    expectFoundationSection(html, 'Deployment', false);
    expectFoundationSection(html, 'Security', true);
    expectFoundationSection(html, 'Governance', false);
    expect(html).not.toContain('id="lz-general-title"');
    expect(html).not.toContain('id="foundation-environments-title"');
    expect(html).not.toContain('id="cost-budgets-title"');
    expect(html).toContain('Security diagram');
    expect(html).toContain('aria-label="Security summary"');
    expect(html).not.toContain('id="iam-identity-domain-name"');
    expect(html).not.toContain('id="lz-cis-level"');
    expect(html).toContain('Recipe 01 — CIS Level');
    expect(html).toContain('id="security-zones-title"');
    expect(html).toContain('id="security-zones-title"');
    expect(html).not.toContain('id="security-cloud-guard-title"');
    expect(html).toContain('<dt>Cloud Guard</dt><dd>Enabled</dd>');
    expect(html).toContain('Continue to step 2: Hub Network');
  });

  it.each([false, true])('keeps cost settings in Governance (FinOps tags enabled: %s)', (enabled) => {
    const model = emptyLzModel();
    model.foundation.costGovernance = { ...defaultCostGovernance(), tagsEnabled: enabled };
    vi.mocked(getLZ).mockReturnValue({ id: 'test', name: 'Governance design', createdAt: '', updatedAt: '', model });
    vi.mocked(buildGraph).mockReturnValue({ nodes: [
      { id: 'alarm-card', parentId: 'cmp-security', kind: 'resourcegroup', resourceKind: 'alarms', x: 0, y: 0, width: 500, height: 800, label: 'Alarms' },
    ], edges: [] });
    const html = renderExpandedSection('Governance');
    expectFoundationSection(html, 'Foundation', false);
    expectFoundationSection(html, 'Deployment', false);
    expectFoundationSection(html, 'Security', false);
    expectFoundationSection(html, 'Governance', true);
    expect(html).not.toContain('id="lz-general-title"');
    expect(html).not.toContain('id="foundation-environments-title"');
    expect(html).not.toContain('id="iam-identity-domain-name"');
    expect(html).toContain('id="cost-governance-tags-title"');
    expect(html).toContain('id="cost-budgets-title"');
    expect(html).not.toContain('id="lz-observability-default"');
    expect(html).toContain('Governance diagram');
    expect(html).not.toContain('View alarms');
    expect(html.includes('Show tag configuration')).toBe(enabled);
    expect(html.includes('aria-label="Open FinOps tagging example at full size"')).toBe(enabled);
    expect(html).toContain('Continue to step 2: Hub Network');
  });

  it('opens the notifications form and diagram in Observability', () => {
    vi.mocked(buildGraph).mockReturnValue({ nodes: [
      { id: 'alarm-card', parentId: 'cmp-security', kind: 'resourcegroup', resourceKind: 'alarms', x: 0, y: 0, width: 500, height: 800, label: 'Alarms' },
    ], edges: [] });
    const html = renderExpandedSection('Observability');
    expectFoundationSection(html, 'Observability', true);
    expectFoundationSection(html, 'Governance', false);
    expect(html).toContain('Observability diagram');
    expect(html).toContain('id="lz-observability-default"');
    expect(html).not.toContain('id="cost-budgets-title"');
  });

  it('shows generation errors in the form while rendering the previous complete diagram', () => {
    const previous = emptyLzModel();
    vi.mocked(buildGraph).mockReturnValue({ nodes: [], edges: [] });
    vi.mocked(useDiagramPreview).mockReturnValue({
      snapshot: { model: previous, preview: { tables: [], inventory: { compartments: [], groups: [] }, files: ['network.json'] } },
      incompleteFields: [], pending: false, deferred: false, tables: [], inventory: { compartments: [], groups: [] }, status: 'error',
      error: 'RUNTIME ERROR: Remote networks are required.\n  at generator.libsonnet:1', retry: vi.fn(),
    });
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/lz/test']}>
      <Routes><Route path="/lz/:id" element={<WizardShell />} /></Routes>
    </MemoryRouter>);
    expect(buildGraph).toHaveBeenLastCalledWith(previous, expect.anything(), expect.anything(), undefined, [], { compartments: [], groups: [] });
    expect(html).toContain('Remote networks are required.');
    expect(html).toContain('react-flow');
    expect(html).toContain('id="diagram-preview-error" class="field-error" aria-live="polite"');
    expect(html.indexOf('id="diagram-preview-error"')).toBeGreaterThan(html.indexOf('id="lz-realm"'));
    expect(html.indexOf('id="diagram-preview-error"')).toBeLessThan(html.indexOf('class="studio-diagram-panel"'));
    expect(html).not.toContain('Configuration error');
    expect(html).not.toContain('Retry diagram preview');
    expect(html).not.toContain('RUNTIME ERROR:');
    expect(html).not.toContain('generator.libsonnet');
    expect(html).not.toMatch(/out.of.sync/i);
    expect(html).not.toContain('Diagram unavailable');
  });

  it('identifies a blocked Home field in DR Review even while its own preview loads', () => {
    const home = { id: 'home', name: 'Home', createdAt: '', updatedAt: '', model: emptyLzModel() };
    const regional = emptyLzModel();
    regional.foundation.stackScope = 'regional';
    vi.mocked(getLZ).mockReturnValue({ ...home, id: 'test', name: 'DR', homeLzId: home.id, model: regional });
    vi.mocked(linkedHomeRecord).mockReturnValue(home);
    vi.mocked(useDiagramPreview).mockImplementation((model) => {
      const isHome = model.foundation.stackScope !== 'regional';
      return { incompleteFields: isHome ? ['Hub Network · Hub · VCN CIDR'] : [], pending: true, deferred: isHome,
        status: isHome ? 'editing' : 'loading', snapshot: undefined, tables: [], inventory: undefined, error: undefined, retry: vi.fn() };
    });
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/lz/test?step=review']}>
      <Routes><Route path="/lz/:id" element={<WizardShell />} /></Routes>
    </MemoryRouter>);
    expect(html).toContain('<span class="studio-deployment-role">Secondary deployment</span>');
    expect(html).toContain('Primary · Hub Network · Hub · VCN CIDR');
    expect(html).toContain('data-preview-state="editing"');
    expect(html).not.toContain('Preparing the diagram preview…');
  });

  it('opens a Home Review deep link and supplies current factory filenames without downloading', () => {
    vi.mocked(buildGraph).mockReturnValue({ nodes: [], edges: [] });
    vi.mocked(useDiagramPreview).mockImplementation((current) => ({
      snapshot: { model: current, preview: { tables: [], inventory: { compartments: [], groups: [] }, files: ['network.json', 'new_extension.json'] } },
      incompleteFields: [], pending: false, deferred: false, tables: [], inventory: { compartments: [], groups: [] }, status: 'ready', error: undefined, retry: vi.fn(),
    }));
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/lz/test?step=review']}>
      <Routes><Route path="/lz/:id" element={<WizardShell />} /></Routes>
    </MemoryRouter>);
    expect(html).toContain('<span class="studio-deployment-role">Primary deployment</span>');
    expect(html).toContain('Review your landing zone');
    expect(html).toContain('Review diagram');
    expect(html).toContain('aria-label="Diagram zoom percentage"');
    expect(html).toContain('aria-label="Fit all objects"');
    expect(html).toContain('react-flow__minimap');
    expect(html).toContain('Back to step 4: Platforms');
    expect(html).not.toContain('Continue to step');
    expect(html).toContain('new_extension.json');
    expect(html).not.toContain('id="lz-realm"');
  });

  it.each([
    [new Error('A connector has invalid coordinates.'), 'A connector has invalid coordinates.'],
    [new Error(''), 'The diagram layout could not be prepared.'],
  ])('keeps the editable design and inline error visible when layout fails: %s', (error, message) => {
    vi.mocked(buildGraph).mockImplementation(() => { throw error; });
    const html = renderExpandedSection('Foundation');
    expect(html).toContain('Preserved design');
    expect(html).toContain('id="lz-realm"');
    expect(html).toContain(message);
    expect(html).toContain('id="diagram-preview-error" class="field-error"');
    expect(html).not.toContain('Retry diagram preview');
    expect(html).not.toContain('Configuration error');
    expect(html).toContain('data-preview-state="error"');
    expect(html).not.toContain('Preparing diagram');
  });
});
