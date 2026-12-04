import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { emptyLzModel } from '../model/defaults';
import { getLZ, linkedHomeRecord } from '../services/lzStore';
import { buildGraph } from '../diagram/buildGraph';
import { useDiagramPreview } from '../wizard/useDiagramPreview';
import WizardShell from './WizardShell';
import { WIZARD_STEP } from '../wizard/wizardSteps';
import { defaultCostGovernance } from '../services/costGovernance';

vi.mock('../services/lzStore', async (original) => ({
  ...await original<typeof import('../services/lzStore')>(), getLZ: vi.fn(), linkedHomeRecord: vi.fn(),
}));
vi.mock('../diagram/buildGraph', () => ({ buildGraph: vi.fn() }));
vi.mock('../wizard/useDiagramPreview', () => ({ useDiagramPreview: vi.fn() }));

beforeEach(() => {
  const model = emptyLzModel();
  vi.mocked(getLZ).mockReturnValue({ id: 'test', name: 'Preserved design', createdAt: '', updatedAt: '', model });
  vi.mocked(useDiagramPreview).mockImplementation((current) => ({
    snapshot: { model: current, preview: { tables: [], inventory: { compartments: [], groups: [] }, files: ['network.json'] } },
    incompleteFields: [], pending: false, deferred: false, tables: [], inventory: { compartments: [], groups: [] }, status: 'ready', error: undefined, retry: vi.fn(),
  }));
});

// Static rendering cannot click a step. Start from the Review deep link and
// replace only its initial step, leaving all subsequent React state untouched.
function renderSelectedStep(step: typeof WIZARD_STEP.security | typeof WIZARD_STEP.governance) {
  const useState = React.useState;
  let selected = false;
  const initialStep = vi.spyOn(React, 'useState').mockImplementation((initial?: unknown) => useState(
    typeof initial === 'function' ? () => {
      const value = initial();
      if (selected || value !== WIZARD_STEP.review) return value;
      selected = true;
      return step;
    } : initial,
  ));
  try {
    return renderToStaticMarkup(<MemoryRouter initialEntries={['/lz/test?step=review']}>
      <Routes><Route path="/lz/:id" element={<WizardShell />} /></Routes>
    </MemoryRouter>);
  } finally {
    initialStep.mockRestore();
  }
}

describe('diagram layout error recovery', () => {
  it.each(['environment', 'project'] as const)('keeps the wizard editable with a deleted cost-center %s filter', (dimension) => {
    const model = emptyLzModel();
    model.foundation.costGovernance = { ...defaultCostGovernance(), costCenterFilters: {
      CC12345: { platform: null, environment: null, project: null, [dimension]: [`${dimension}:deleted`] },
    } };
    vi.mocked(getLZ).mockReturnValue({ id: 'test', name: 'Preserved design', createdAt: '', updatedAt: '', model });
    vi.mocked(buildGraph).mockReturnValue({ nodes: [], edges: [] });
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/lz/test']}><Routes><Route path="/lz/:id" element={<WizardShell />} /></Routes></MemoryRouter>);
    expect(html).toContain('Preserved design');
    expect(html).toContain('id="lz-region-short-name"');
  });
  it('starts in Foundation and continues directly to Security', () => {
    vi.mocked(buildGraph).mockReturnValue({ nodes: [], edges: [] });
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/lz/test']}><Routes><Route path="/lz/:id" element={<WizardShell />} /></Routes></MemoryRouter>);
    expect(html).toContain('Governance');
    expect(html).toContain('Foundation diagram');
    expect(html).toContain('Continue to step 2: Security');
    expect(html).not.toContain('Identity domain name');
    expect(buildGraph).toHaveBeenLastCalledWith(expect.anything(), 1, expect.objectContaining({ showIdentityDomains: false, showSecurityZones: false, showEventsAndAlarms: false }), undefined, [], expect.anything());
    expect(html).not.toContain('id="lz-observability-default"');
    expect(html).not.toContain('id="cost-budgets-title"');
    expect(html).not.toContain('id="cost-governance-tags-title"');
  });
  it('shows identity domains before security services in step 2', () => {
    vi.mocked(buildGraph).mockReturnValue({ nodes: [], edges: [] });
    const html = renderSelectedStep(WIZARD_STEP.security);
    expect(html).toContain('Security diagram');
    expect(html).toContain('id="iam-identity-domain-name"');
    expect(html.indexOf('id="security-baseline-title"')).toBeGreaterThan(html.indexOf('id="iam-identity-domain-name"'));
    expect(html).toContain('id="security-zones-title"');
    expect(html).toContain('id="security-cloud-guard-title"');
    expect(html).toContain('Continue to step 3: Hub Network');
  });

  it.each([false, true])('shows governance, notifications and the alarm diagram together (FinOps tags enabled: %s)', (enabled) => {
    const model = emptyLzModel();
    model.foundation.costGovernance = { ...defaultCostGovernance(), tagsEnabled: enabled };
    vi.mocked(getLZ).mockReturnValue({ id: 'test', name: 'Governance design', createdAt: '', updatedAt: '', model });
    vi.mocked(buildGraph).mockReturnValue({ nodes: [
      { id: 'alarm-card', parentId: 'cmp-security', kind: 'resourcegroup', resourceKind: 'alarms', x: 0, y: 0, width: 500, height: 800, label: 'Alarms' },
    ], edges: [] });
    const html = renderSelectedStep(WIZARD_STEP.governance);
    expect(html).toContain('id="cost-governance-tags-title"');
    expect(html).toContain('id="cost-budgets-title"');
    expect(html).toContain('id="lz-observability-default"');
    expect(html).toContain('Governance diagram');
    expect(html).toContain('View alarms');
    expect(html.includes('Show tag configuration')).toBe(enabled);
    expect(html.includes('aria-label="Open FinOps tagging example at full size"')).toBe(enabled);
    expect(html).toContain('Continue to step 7: Review');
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
    expect(html.indexOf('id="diagram-preview-error"')).toBeGreaterThan(html.indexOf('id="lz-region-short-name"'));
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
    expect(html).toContain('Review your landing zone');
    expect(html).toContain('Review diagram');
    expect(html).toContain('Back to step 6: Governance');
    expect(html).not.toContain('Continue to step');
    expect(html).toContain('new_extension.json');
    expect(html).not.toContain('id="lz-region-short-name"');
  });

  it.each([
    [new Error('A connector has invalid coordinates.'), 'A connector has invalid coordinates.'],
    [new Error(''), 'The diagram layout could not be prepared.'],
  ])('keeps the editable design and inline error visible when layout fails: %s', (error, message) => {
    vi.mocked(buildGraph).mockImplementation(() => { throw error; });
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/lz/test']}>
      <Routes><Route path="/lz/:id" element={<WizardShell />} /></Routes>
    </MemoryRouter>);
    expect(html).toContain('Preserved design');
    expect(html).toContain('id="lz-region-short-name"');
    expect(html).toContain(message);
    expect(html).toContain('id="diagram-preview-error" class="field-error"');
    expect(html).not.toContain('Retry diagram preview');
    expect(html).not.toContain('Configuration error');
    expect(html).toContain('data-preview-state="error"');
    expect(html).not.toContain('Preparing diagram');
  });
});
