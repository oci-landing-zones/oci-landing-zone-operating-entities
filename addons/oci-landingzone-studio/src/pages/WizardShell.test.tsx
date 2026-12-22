import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { emptyLzModel } from '../model/defaults';
import { defaultCostGovernance } from '../services/costGovernance';
import { getLZ } from '../services/lzStore';
import { buildGraph } from '../diagram/buildGraph';
import { useDiagramPreview } from '../wizard/useDiagramPreview';
import WizardShell from './WizardShell';

vi.mock('../services/lzStore', async (original) => ({
  ...await original<typeof import('../services/lzStore')>(), getLZ: vi.fn(),
}));
vi.mock('../diagram/buildGraph', () => ({ buildGraph: vi.fn() }));
vi.mock('../wizard/useDiagramPreview', () => ({ useDiagramPreview: vi.fn() }));

beforeEach(() => {
  const model = emptyLzModel();
  vi.mocked(getLZ).mockReturnValue({ id: 'test', name: 'Preserved design', createdAt: '', updatedAt: '', model });
  vi.mocked(useDiagramPreview).mockImplementation((current) => ({
    snapshot: { model: current, preview: { tables: [], inventory: { compartments: [], groups: [] }, files: ['network.json'] } },
    pending: false, deferred: false, tables: [], inventory: { compartments: [], groups: [] }, status: 'ready', error: undefined, retry: vi.fn(),
  }));
});

describe('Foundation governance section', () => {
  function renderFoundation(model: ReturnType<typeof emptyLzModel>) {
    vi.mocked(getLZ).mockReturnValue({ id: 'test', name: 'Test design', createdAt: '', updatedAt: '', model });
    vi.mocked(buildGraph).mockReturnValue({ nodes: [], edges: [] });
    return renderToStaticMarkup(<MemoryRouter initialEntries={['/lz/test']}>
      <Routes><Route path="/lz/:id" element={<WizardShell />} /></Routes>
    </MemoryRouter>);
  }

  it.each([false, true])('shows governance before Bastion with its controls enabled: %s', (enabled) => {
    const model = emptyLzModel();
    if (enabled) model.foundation.costGovernance = defaultCostGovernance();
    const html = renderFoundation(model);
    expect(html).toContain('>Foundation diagram</h2>');
    const bastion = html.indexOf('id="foundation-bastion-title"');
    expect(bastion).toBeGreaterThan(-1);
    const governance = html.indexOf('id="foundation-governance-title"');
    expect(governance).toBeGreaterThan(-1);
    expect(bastion).toBeGreaterThan(governance);
    const toggle = html.match(/<button[^>]*aria-label="Enable Governance"[^>]*>/)?.[0];
    expect(toggle).toContain('role="switch"');
    expect(toggle).toContain(`aria-checked="${enabled}"`);
    expect(html.includes('aria-label="Configure and enforce FinOps tags"')).toBe(enabled);
    expect(html.includes('id="cost-budgets-title"')).toBe(enabled);
  });

  it('omits the Home-owned governance panel for a regional design', () => {
    const model = emptyLzModel();
    model.foundation.stackScope = 'regional';
    model.foundation.costGovernance = defaultCostGovernance();
    const html = renderFoundation(model);
    expect(html).toContain('id="lz-region-short-name"');
    expect(html).not.toContain('id="foundation-governance-title"');
    expect(html).not.toContain('aria-label="Enable Governance"');
    expect(html).not.toContain('id="cost-budgets-title"');
    expect(html).not.toContain('aria-label="Configure and enforce FinOps tags"');
  });
});

describe('diagram layout error recovery', () => {
  it('shows generation errors in the form while rendering the previous complete diagram', () => {
    const previous = emptyLzModel();
    vi.mocked(buildGraph).mockReturnValue({ nodes: [], edges: [] });
    vi.mocked(useDiagramPreview).mockReturnValue({
      snapshot: { model: previous, preview: { tables: [], inventory: { compartments: [], groups: [] }, files: ['network.json'] } },
      pending: false, deferred: false, tables: [], inventory: { compartments: [], groups: [] }, status: 'error',
      error: 'RUNTIME ERROR: Remote networks are required.\n  at generator.libsonnet:1', retry: vi.fn(),
    });
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/lz/test']}>
      <Routes><Route path="/lz/:id" element={<WizardShell />} /></Routes>
    </MemoryRouter>);
    expect(buildGraph).toHaveBeenLastCalledWith(previous, 1, expect.anything(), { foundation: true }, [], { compartments: [], groups: [] });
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

  it('opens a Home Review deep link and supplies current factory filenames without downloading', () => {
    vi.mocked(buildGraph).mockReturnValue({ nodes: [], edges: [] });
    vi.mocked(useDiagramPreview).mockImplementation((current) => ({
      snapshot: { model: current, preview: { tables: [], inventory: { compartments: [], groups: [] }, files: ['network.json', 'new_extension.json'] } },
      pending: false, deferred: false, tables: [], inventory: { compartments: [], groups: [] }, status: 'ready', error: undefined, retry: vi.fn(),
    }));
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/lz/test?step=review']}>
      <Routes><Route path="/lz/:id" element={<WizardShell />} /></Routes>
    </MemoryRouter>);
    expect(html).toContain('Review your landing zone');
    expect(html).toContain('>Review diagram</h2>');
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
