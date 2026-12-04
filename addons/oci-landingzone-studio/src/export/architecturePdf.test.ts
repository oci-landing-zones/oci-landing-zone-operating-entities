import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { emptyLzModel } from '../model/defaults';
import { architectureReport, createArchitecturePdf, TEMPLATE_VERSION } from './architecturePdf';

const model = emptyLzModel();
const diagram = { nodes: [], edges: [] };
const generatedAt = new Date('2026-12-04T12:00:00Z');
const files = {
  'iam.json': '{}',
  'governance.json': '{}',
  'network.json': '{"shared_secret":"secret-example-value"}',
  'security_cis2.json': '{}',
  'observability_cis2.json': '{}',
};

describe('architecture PDF', () => {
  it('uses the One-OE template version and product author', async () => {
    const report = architectureReport('Diseño de prueba', model, diagram, files, generatedAt);
    expect(report.metadata).toBe(`One-OE template v${TEMPLATE_VERSION} | 2026-12-04`);
    const pdf = await PDFDocument.load(await createArchitecturePdf(report));
    expect(pdf.getTitle()).toBe('Diseño de prueba');
    expect(pdf.getAuthor()).toBe('OCI Landing Zone Studio');
    expect(pdf.getPageCount()).toBeGreaterThan(0);
  });

  it('describes a hub-only design without including raw artifacts', () => {
    const hubOnly = { ...model, environments: [], projects: [] };
    const report = JSON.stringify(architectureReport('Hub only', hubOnly, diagram, files, generatedAt));
    expect(report).toContain('Hub and shared services');
    expect(report).not.toContain('secret-example-value');
    expect(report).not.toContain('third-party firewall');
  });

  it('adds external backend steps and files for Hub C', () => {
    const hubC = { ...model, network: { ...model.network, hubKind: 'hub_c' as const } };
    const report = JSON.stringify(architectureReport('Hub C', hubC, diagram, { ...files, 'network_backends.json': '{}' }, generatedAt));
    expect(report).toContain('third-party firewall');
    expect(report).toContain('network_backends.json');
  });

  it('describes Home dependencies for DR without claiming that IAM is deployed there', () => {
    const regional = { ...model, foundation: { ...model.foundation, stackScope: 'regional' as const, homeRegion: 'eu-frankfurt-1', region: 'eu-amsterdam-1' } };
    const report = JSON.stringify(architectureReport('DR', regional, diagram, {
      'network.json': '{}', 'security_cis2.json': '{}', 'observability_cis2.json': '{}',
    }, generatedAt));
    expect(report).toContain('eu-frankfurt-1');
    expect(report).toContain('compartments_output.json');
    expect(report).toContain('reuses');
    expect(report).not.toContain('iam.json');
  });
});
