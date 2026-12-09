import { describe, expect, it } from 'vitest';
import {
  decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, type PDFPage,
} from 'pdf-lib';
import { buildGraph } from '../diagram/buildGraph';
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

// pdf-lib emits the built-in Latin fonts as hexadecimal text operators.
function pageText(page: PDFPage): string {
  const contents = page.node.Contents();
  if (!contents) return '';
  const streams = contents instanceof PDFArray
    ? contents.asArray().map((_, index) => contents.lookup(index, PDFRawStream))
    : [contents];
  return streams.flatMap((stream) => {
    if (!(stream instanceof PDFRawStream)) throw new Error('Expected a PDF content stream');
    const operations = Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1');
    return Array.from(operations.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g), (match) =>
      Buffer.from(match[1], 'hex').toString('latin1'));
  }).join('\n');
}

describe('architecture PDF', () => {
  it('uses the One-OE template version and product author', async () => {
    const report = architectureReport('Diseño de prueba', model, diagram, files, generatedAt);
    expect(report.metadata).toBe(`One-OE template v${TEMPLATE_VERSION} | 2026-12-04`);
    const pdf = await PDFDocument.load(await createArchitecturePdf(report));
    expect(pdf.getTitle()).toBe('Diseño de prueba');
    expect(pdf.getAuthor()).toBe('OCI Landing Zone Studio');
    expect(pdf.getPageCount()).toBeGreaterThan(0);
  });

  it('links each contents entry to the correct page and renders figures and the selected design', async () => {
    const design = emptyLzModel();
    design.projects[0].name = 'billing-core';
    const graph = buildGraph(design, 5);
    const report = architectureReport('Billing architecture', design, graph, files, generatedAt);
    const pdf = await PDFDocument.load(await createArchitecturePdf(report));
    const pages = pdf.getPages();
    const text = pages.map(pageText);
    expect(text[0]).toContain('One-OE Blueprint');
    expect(text[0]).toContain('Billing architecture');
    expect(text[1]).toContain('Contents');

    const chapters = ['Functional View', 'Security View', 'Network View', 'Operational View', 'Architecture diagram'];
    const links = pages[1].node.Annots();
    expect(links?.size()).toBe(chapters.length);
    for (const [index, title] of chapters.entries()) {
      expect(text[1]).toContain(title);
      const link = links!.lookup(index, PDFDict);
      const destination = link.lookupMaybe(PDFName.of('Dest'), PDFArray)
        ?? link.lookup(PDFName.of('A'), PDFDict).lookup(PDFName.of('D'), PDFArray);
      const target = pages.findIndex((page) => page.ref === destination.get(0));
      expect(target).toBeGreaterThan(1);
      expect(text[target]).toContain(title);
      expect(text[1]).toContain(title + '\n' + String(target + 1) + '\n');
    }

    const body = text.slice(2).join('\n');
    for (const caption of ['Figure 1.', 'Figure 2.', 'Figure 3.']) expect(body).toContain(caption);
    expect(body).toContain('billing-core');
    expect(body).toContain(design.foundation.region);
    expect(body).toContain('iam.json');
    expect(body).not.toContain('secret-example-value');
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
