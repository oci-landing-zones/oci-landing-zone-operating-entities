import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { emptyLzModel } from '../model/defaults';
import { configureSecondaryLZ, createLZ, deleteLZ, renameLZ, saveLZ, saveDisasterRecoveryLZ, saveOutputs } from '../services/lzStore';
import { createDrDraft } from '../services/disasterRecoveryDesign';
import { drDesignFingerprint } from '../services/disasterRecoverySavedDesign';
import SavedLzList from './SavedLzList';
import { defaultCostGovernance } from '../services/costGovernance';
import { serializeConfig } from '../services/lzConfig';

beforeEach(() => {
  const data = new Map<string, string>();
  Object.assign(globalThis, { window: { localStorage: {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  } } });
});

afterEach(() => vi.useRealTimers());

describe('saved combined Landing Zone cards', () => {
  it('renders a saved design with cached outputs and a deleted cost-center reference', () => {
    const model = emptyLzModel();
    model.foundation.costGovernance = { ...defaultCostGovernance(), costCenterFilters: {
      CC12345: { platform: null, environment: [`environment:${model.environments[0].id}`], project: null },
    } };
    const previous = serializeConfig(model);
    model.environments = model.environments.slice(1);
    const record = createLZ('Needs filter review', model).record!;
    saveOutputs(record.id, { config: previous, files: { 'network.json': '{}' } });
    const html = renderToStaticMarkup(<MemoryRouter><SavedLzList /></MemoryRouter>);
    expect(html).toContain('Needs filter review');
    expect(html).toContain('>Open</button>');
  });
  it('offers Add Secondary only for complete designs and removes Duplicate from all cards', () => {
    createLZ('Home', emptyLzModel());
    const regional = emptyLzModel();
    regional.foundation.stackScope = 'regional';
    createLZ('DR', regional);
    const home = emptyLzModel();
    saveDisasterRecoveryLZ({ name: 'Legacy combined', model: home, draft: createDrDraft(home), sourceLabel: 'Saved Landing Zone' });
    const html = renderToStaticMarkup(<MemoryRouter><SavedLzList /></MemoryRouter>);
    expect(html.match(/>Add Secondary<\/button>/g)).toHaveLength(1);
    expect(html).toMatch(/<button[^>]*class="saved-lz-action"[^>]*>Add Secondary<\/button>/);
    expect(html).not.toContain('Duplicate');
    expect(html.match(/>Open<\/button>/g)).toHaveLength(3);
    expect(html.match(/>Delete<\/button>/g)).toHaveLength(3);
  });

  it('opens linked Secondaries from their own cards without duplicate actions', () => {
    const primary = createLZ('Primary', emptyLzModel()).record!;
    configureSecondaryLZ(primary.id, 'eu-amsterdam-1');
    configureSecondaryLZ(primary.id, 'eu-madrid-1');
    const html = renderToStaticMarkup(<MemoryRouter><SavedLzList /></MemoryRouter>);
    expect(html.match(/>Open<\/button>/g)).toHaveLength(3);
    expect(html).not.toContain('Edit DR');
    expect(html).not.toContain('Add Secondary');
  });

  it('keeps a saved Secondary available without offering to add another in Only Primary', () => {
    const primary = createLZ('Primary', emptyLzModel()).record!;
    configureSecondaryLZ(primary.id, 'ca-toronto-1');
    saveLZ(primary.id, primary.model);
    const html = renderToStaticMarkup(<MemoryRouter><SavedLzList /></MemoryRouter>);
    expect(html).toContain('>Secondary deployment<');
    expect(html.match(/>Open<\/button>/g)).toHaveLength(2);
    expect(html).not.toContain('Add Secondary');
  });

  it('groups renamed linked records under their Primary and orders families by their most recent edit', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2020-02-01'));
    const primary = createLZ('Operations', emptyLzModel()).record!;
    const linked = configureSecondaryLZ(primary.id, 'eu-amsterdam-1').record!;
    configureSecondaryLZ(primary.id, 'eu-madrid-1');
    renameLZ(primary.id, 'Production estate');
    vi.setSystemTime(new Date('2020-03-01'));
    createLZ('Independent', emptyLzModel());
    vi.setSystemTime(new Date('2020-04-01'));
    renameLZ(linked.id, 'Renamed recovery');
    const html = renderToStaticMarkup(<MemoryRouter><SavedLzList currentId={linked.id} /></MemoryRouter>);
    const family = html.match(/<section[^>]*aria-labelledby="([^"]+)"[^>]*><h3[^>]*id="\1"[^>]*>Production estate deployments<\/h3>[\s\S]*?<\/section>/)?.[0] ?? '';
    expect(family).toContain('>Production estate<');
    expect(family).toContain('>Renamed recovery<');
    expect(family.indexOf('>Production estate<')).toBeLessThan(family.indexOf('>Renamed recovery<'));
    expect(family.match(/>Secondary deployment</g)).toHaveLength(2);
    expect(family.match(/>Primary deployment</g)).toHaveLength(1);
    expect(family).toContain('>This one<');
    expect(html.indexOf(family)).toBeLessThan(html.indexOf('>Independent<'));
    expect(html.match(/>Delete<\/button>/g)).toHaveLength(4);
    expect(html.match(/>Open<\/button>/g)).toHaveLength(3);
  });

  it('keeps an orphaned Secondary and an independent regional design visible as separate cards', () => {
    const primary = createLZ('Deleted primary', emptyLzModel()).record!;
    const child = configureSecondaryLZ(primary.id, 'eu-amsterdam-1').record!;
    renameLZ(child.id, 'Orphan');
    deleteLZ(primary.id);
    const regional = emptyLzModel();
    regional.foundation.stackScope = 'regional';
    createLZ('Independent region', regional);
    const html = renderToStaticMarkup(<MemoryRouter><SavedLzList /></MemoryRouter>);
    expect(html).not.toContain('class="saved-lz-family-heading"');
    expect(html.match(/>Secondary deployment</g)).toHaveLength(2);
    expect(html.match(/>Linked Primary unavailable</g)).toHaveLength(1);
    expect(html.match(/>Open<\/button>/g)).toHaveLength(2);
  });

  it('keeps Add Secondary available on the current complete design without reopening it', () => {
    const saved = createLZ('Current Home', emptyLzModel()).record!;
    const html = renderToStaticMarkup(<MemoryRouter><SavedLzList currentId={saved.id} /></MemoryRouter>);
    expect(html).toContain('>Add Secondary</button>');
    expect(html).not.toContain('>Open</button>');
    expect(html).toContain('>Delete</button>');
  });

  it('labels a regional design and keeps diagram download in Review only', () => {
    const model = emptyLzModel();
    model.foundation.stackScope = 'regional';
    createLZ('Regional', model);
    const html = renderToStaticMarkup(<MemoryRouter><SavedLzList /></MemoryRouter>);
    expect(html).toContain('>Secondary deployment<');
    expect(html).not.toContain('>DR<');
    expect(html).not.toContain('DR LZ');
    expect(html).not.toContain('Download draw.io');
  });
  it('shows both regions and separate downloads without a redundant topology badge', () => {
    const model = emptyLzModel();
    const draft = { ...createDrDraft(model), region: 'eu-amsterdam-1', rpcEnabled: true };
    const saved = saveDisasterRecoveryLZ({ name: 'Combined', model, draft, sourceLabel: 'Saved Landing Zone' }).record!;
    saveOutputs(saved.id, { config: drDesignFingerprint(model, draft), files: {
      'Home/config.jsonnet': '{}', 'Home/network.json': '{}', 'DR/config.jsonnet': '{}', 'DR/network.json': '{}',
    } });
    const html = renderToStaticMarkup(<MemoryRouter><SavedLzList /></MemoryRouter>);
    expect(html).not.toContain('>Home + DR + RPC<');
    expect(html).toContain('>Secondary deployment<');
    expect(html).toContain('Home: fra');
    expect(html).toContain('DR: ams');
    expect(html).toContain('Download LZ config');
    expect(html).toContain('Download LZ DR config');
    expect(html).toMatch(/<button[^>]*class="saved-lz-action saved-lz-action--download"[^>]*>Download LZ DR config<\/button>/);
    expect(html).not.toContain('Download Home + DR config');
    expect(html).not.toContain('>Stale<');
  });

  it('keeps Home-only cards and designs without RPC distinct', () => {
    const model = emptyLzModel();
    createLZ('Original Home', model);
    saveDisasterRecoveryLZ({ name: 'Combined', model, draft: { ...createDrDraft(model), region: 'eu-amsterdam-1', rpcEnabled: false }, sourceLabel: 'Saved Landing Zone' });
    const html = renderToStaticMarkup(<MemoryRouter><SavedLzList /></MemoryRouter>);
    expect(html).toContain('Original Home');
    expect(html).not.toContain('>Home + DR<');
    expect(html).not.toContain('Home + DR + RPC');
    expect(html).toContain('Download LZ DR config');
    expect(html).toContain('2 saved');
  });
});
