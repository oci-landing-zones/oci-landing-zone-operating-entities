import { degrees, rgb, type PDFDocument, type PDFFont, type PDFPage, type RGB } from 'pdf-lib';
import { structuralEdgePoints } from '../diagram/displayGeometry';
import { absoluteNodeRects, type FlowRect } from '../diagram/flowGeometry';
import { drgCaptionBounds } from '../diagram/layoutPolicy';
import { resourceGroupLayout } from '../diagram/resourceGroups';
import type { DiagramModel, DiagramNode, LzModel } from '../model/types';
import { getHubKind } from '../services/hubKinds';

export interface PdfDiagramContext {
  region: string;
  regional: boolean;
  cisLevel: number;
  hub: string;
}

export function pdfDiagramContext(model: LzModel): PdfDiagramContext {
  return {
    region: model.foundation.region,
    regional: model.foundation.stackScope === 'regional',
    cisLevel: model.foundation.cisLevel,
    hub: getHubKind(model.network.hubKind)?.label ?? model.network.hubKind,
  };
}

interface Box { x: number; y: number; width: number; height: number }
interface Fonts { regular: PDFFont; bold: PDFFont }
const ink = rgb(.13, .18, .18);
const muted = rgb(.29, .33, .32);
const teal = rgb(.13, .34, .37);
const tealWash = rgb(.92, .96, .95);
const red = rgb(.62, .22, .16);
const sand = rgb(.97, .94, .88);
const beige = rgb(.77, .70, .56);
const grey = rgb(.77, .81, .79);
const white = rgb(1, 1, 1);

// Use top-left graph coordinates, matching the Studio canvas, and scale type and connectors together.
function drawing(page: PDFPage, box: Box, fonts: Fonts, width = 500, height = 208) {
  const scale = Math.min(box.width / width, box.height / height);
  const left = box.x + (box.width - width * scale) / 2;
  const top = box.y + (box.height + height * scale) / 2;
  const rect = (x: number, y: number, w: number, h: number, color: RGB, border?: RGB) => {
    page.drawRectangle({ x: left + x * scale, y: top - (y + h) * scale, width: w * scale,
      height: h * scale, color, borderColor: border, borderWidth: border ? .7 * scale : 0 });
  };
  const line = (x1: number, y1: number, x2: number, y2: number, color = grey) => {
    page.drawLine({ start: { x: left + x1 * scale, y: top - y1 * scale },
      end: { x: left + x2 * scale, y: top - y2 * scale }, color, thickness: scale });
  };
  const text = (value: string, x: number, y: number, maxWidth: number, size = 10, bold = false, color = ink, vertical = false) => {
    const font = bold ? fonts.bold : fonts.regular;
    const safe = Array.from(value.normalize('NFC').replace(/\s+/gu, ' '), (letter) => {
      try { font.encodeText(letter); return letter; } catch { return '?'; }
    }).join('');
    let label = safe;
    if (font.widthOfTextAtSize(label, size) > maxWidth) {
      let width = font.widthOfTextAtSize('…', size);
      label = '';
      for (const letter of safe) {
        width += font.widthOfTextAtSize(letter, size);
        if (width > maxWidth) break;
        label += letter;
      }
      label = label.trimEnd() + '…';
    }
    page.drawText(label, { x: left + x * scale, y: top - y * scale, size: size * scale, font, color, rotate: degrees(vertical ? 90 : 0) });
  };
  const symbol = (paths: string, x: number, y: number, size: number) => {
    page.drawSvgPath(paths, { x: left + x * scale, y: top - y * scale, scale: scale * size / 24,
      borderColor: teal, borderWidth: 1.4 });
  };
  return { rect, text, line, symbol };
}

type Pen = ReturnType<typeof drawing>;
const plural = (count: number, singular: string, many = `${singular}s`) => `${count} ${count === 1 ? singular : many}`;
const compartment = (n: DiagramNode) => n.kind === 'compartment' || n.kind === 'project';

function branches(diagram: DiagramModel) {
  const root = diagram.nodes.find(n => n.kind === 'landingzone');
  const children = diagram.nodes.filter(n => n.parentId === root?.id && compartment(n));
  return { root, shared: children.filter(n => n.compartmentScope !== 'environment' && n.tone !== 'green'),
    envs: children.filter(n => n.compartmentScope === 'environment' || n.tone === 'green') };
}

export function drawFunctionalView(page: PDFPage, box: Box, fonts: Fonts, context: PdfDiagramContext, diagram: DiagramModel) {
  const { text, rect, line } = drawing(page, box, fonts);
  const { root, envs, shared } = branches(diagram);
  const titles = ['Foundation', 'Shared services', 'Workloads'];
  const vcnCount = diagram.nodes.filter(n => n.kind === 'vcn').length;
  const projectCount = diagram.nodes.filter(n => n.kind === 'project').length;
  const layers = [
    [context.region, `${context.regional ? 'Regional disaster recovery' : 'Complete deployment'}  /  CIS Level ${context.cisLevel}`],
    [shared.map(n => n.label).join('  ·  ') || 'No shared compartments in this view', `${context.hub}  /  ${plural(vcnCount, 'virtual cloud network')}`],
    [envs.map(n => n.label).join('  ·  ') || 'No workload environments in this view', `${plural(envs.length, 'environment')}  /  ${plural(projectCount, 'project compartment')}`],
  ];
  rect(0, 0, 500, 33, ink);
  text('ONE OPERATING ENTITY', 12, 21, 182, 9.5, true, white);
  text(root?.label ?? 'Landing zone', 200, 21, 286, 11, true, white);
  layers.forEach(([main, detail], i) => {
    const y = 41 + i * 56;
    rect(0, y, 500, 51, i === 1 ? sand : tealWash);
    rect(0, y, 3.5, 51, i === 1 ? red : teal);
    text(titles[i], 11, y + 29, 103, 13, true, i === 1 ? red : teal);
    line(120, y + 8, 120, y + 43, i === 1 ? beige : grey);
    text(main, 133, y + 20, 356, 11.5, true);
    text(detail, 133, y + 38, 356, 9.5, false, muted);
  });
}

function childSummary(parent: DiagramNode, nodes: DiagramNode[]) {
  const children = nodes.filter(n => n.parentId === parent.id && compartment(n));
  const prefix = `${parent.label}-`;
  return children.map(n => n.label.startsWith(prefix) ? n.label.slice(prefix.length) : n.label).join('  ·  ');
}

function treeColumn(pen: Pen, x: number, title: string, nodes: DiagramNode[], all: DiagramNode[], shared: boolean) {
  const { rect, text, line } = pen;
  const width = 242;
  const accent = shared ? red : teal;
  rect(x, 58, width, 148, white, shared ? beige : grey);
  rect(x, 58, width, 25, shared ? sand : tealWash);
  text(`${title} (${nodes.length})`, x + 10, 74, width - 18, 9, true, accent);
  const visible = nodes.slice(0, 3);
  if (!visible.length) text('None in this view', x + 11, 104, width - 22, 10, false, muted);
  visible.forEach((node, i) => {
    const y = 85 + i * 34;
    if (i) line(x + 11, y, x + width - 11, y);
    const children = childSummary(node, all);
    const baseline = y + (children ? 14 : 21);
    rect(x + 11, baseline - 6, 5, 5, accent);
    text(node.label, x + 22, baseline, width - 32, 10.5, true);
    if (children) text(children, x + 22, y + 28, width - 32, 8.7, false, muted);
  });
  if (nodes.length > visible.length) text(`+ ${plural(nodes.length - visible.length, 'more compartment')}`, x + 12, 199, width - 24, 9, false, accent);
}

export function drawCompartmentsView(page: PDFPage, box: Box, fonts: Fonts, context: PdfDiagramContext, diagram: DiagramModel) {
  const pen = drawing(page, box, fonts);
  const { root, shared, envs } = branches(diagram);
  pen.rect(112, 0, 276, 37, ink);
  pen.text(context.regional ? 'HOME COMPARTMENTS REUSED IN REGION' : 'LANDING ZONE COMPARTMENT', 124, 13, 253, 8.3, true, white);
  pen.text(root?.label ?? 'Landing zone', 124, 29, 253, 12, true, white);
  pen.line(250, 37, 250, 47);
  pen.line(121, 47, 379, 47);
  pen.line(121, 47, 121, 58);
  pen.line(379, 47, 379, 58);
  treeColumn(pen, 0, 'SHARED COMPARTMENTS', shared, diagram.nodes, true);
  treeColumn(pen, 258, 'ENVIRONMENT COMPARTMENTS', envs, diagram.nodes, false);
}

function addressRows(pen: Pen, nodes: DiagramNode[], x: number, width: number, label: string) {
  const rows = nodes.slice(0, 6);
  const step = nodes.length > 6 ? 18 : 20;
  rows.forEach((node, i) => {
    const y = 74 + i * step;
    const [name, cidr] = node.label.split('\n');
    if (i) pen.line(x, y, x + width, y);
    pen.text(name, x, y + 9, width, 9.3, true);
    if (cidr) pen.text(cidr, x, y + 17, width, 8, false, muted);
  });
  if (!rows.length) pen.text(`No ${label} in this view`, x, 94, width, 9, false, muted);
  if (rows.length < nodes.length) pen.text(`+ ${nodes.length - rows.length} more ${label}`, x, 192, width, 9, false, teal);
}

export function drawNetworkView(page: PDFPage, box: Box, fonts: Fonts, context: PdfDiagramContext, diagram: DiagramModel) {
  const pen = drawing(page, box, fonts);
  const { text, line, rect } = pen;
  const vcns = diagram.nodes.filter(n => n.kind === 'vcn');
  const hub = vcns.find(n => n.id === 'hub-vcn');
  const drg = diagram.nodes.find(n => n.kind === 'drg');
  const subnets = diagram.nodes.filter(n => n.kind === 'subnet' && hub && n.parentId === hub.id);
  const spokes = vcns.filter(n => n !== hub);
  const [name, cidr] = hub?.label.split('\n') ?? [];
  rect(0, 2, 185, 202, white, beige);
  rect(0, 2, 185, 44, sand);
  text(`${context.hub.toUpperCase()}  /  HUB VCN`, 10, 17, 166, 9, true, red);
  text(name ?? 'Hub VCN', 10, 34, 166, 11, true);
  text(`${plural(subnets.length, 'subnet')}  ·  ${cidr ?? ''}`.trim(), 10, 63, 165, 9.3, true, muted);
  addressRows(pen, subnets, 10, 165, 'subnets');

  rect(316, 2, 184, 202, white, grey);
  rect(316, 2, 184, 44, tealWash);
  text('SPOKE NETWORKS', 326, 17, 164, 9, true, teal);
  text(plural(spokes.length, 'spoke VCN'), 326, 34, 164, 12, true);
  text('VCN name and address range', 326, 63, 164, 9.3, true, muted);
  addressRows(pen, spokes, 326, 164, 'VCNs');
  const gateways = diagram.nodes.filter(n => n.kind === 'gateway' && hub && n.parentId === hub.id);
  if (gateways.length) {
    line(185, 36, 199, 36, muted);
    rect(199, 2, 102, 64, tealWash, grey);
    text('HUB GATEWAYS', 206, 16, 88, 8.5, true, teal);
    gateways.slice(0, 3).forEach((gw, i) => text(gw.label, 206, 30 + i * 13, 88, 9, false, muted));
  }
  if (drg) {
    if (hub) line(185, 104, 199, 104, teal);
    if (spokes.length) line(301, 104, 316, 104, teal);
    rect(199, 83, 102, 43, teal);
    text('DRG', 210, 101, 80, 14, true, white);
    text(drg.label, 210, 115, 80, 8.5, false, white);
  }
}

// Small vector symbols keep service roles recognizable at both print size and close zoom.
const networkSymbols = {
  igw: 'M12 3 A9 9 0 1 1 11.99 3 Z M12 1 V23 M9 4 L12 1 L15 4 M9 20 L12 23 L15 20 M1 12 H8 L5 9 M8 12 L5 15 M23 12 H16 L19 9 M16 12 L19 15',
  natgw: 'M12 3 A9 9 0 1 1 11.99 3 Z M12 18 V1 M8 5 L12 1 L16 5 M1 12 H8 L5 9 M8 12 L5 15 M23 12 H16 L19 9 M16 12 L19 15',
  sgw: 'M2 17 A9 9 0 0 1 17 4 M14 5 A8 8 0 1 1 13.99 5 Z M14 7 V19 M11 10 L14 7 L17 10 M11 16 L14 19 L17 16',
  firewall: 'M1 2 H23 V22 H1 Z M1 7 H6 M18 7 H23 M1 12 H5 M19 12 H23 M1 17 H6 M18 17 H23 M9 2 V5 M16 2 V5 M7 19 V22 M14 19 V22 M12 6 A6 6 0 1 1 11.99 6 Z M12 8 Q15 12 14 15 Q10 18 10 14 Q10 12 12 8 Z',
  lb: 'M8 5 C4 5 4 19 8 19 C12 19 12 5 8 5 Z M0 12 H8 M5 9 L8 12 L5 15 M11 10 L21 2 M17 3 L21 2 L20 6 M11 12 H23 M20 9 L23 12 L20 15 M11 14 L21 22 M17 21 L21 22 L20 18',
};

/** Print-sized detail plate. Keep vector geometry so large designs can be read at higher zoom. */
export function drawDetailedTopology(pdf: PDFDocument, fonts: Fonts, diagram: DiagramModel): PDFPage | undefined {
  const shown = diagram.nodes.filter(n => n.kind !== 'rtdot' && n.kind !== 'routetable');
  if (!shown.length) return undefined;
  const rects = absoluteNodeRects(shown);
  const connections = diagram.edges.filter(e => !e.animated && rects.has(e.source) && rects.has(e.target))
    .map(edge => structuralEdgePoints(edge, rects));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const include = (x: number, y: number) => {
    minX = Math.min(minX, x); minY = Math.min(minY, y);
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
  };
  for (const r of rects.values()) {
    include(r.x, r.y);
    include(r.x + r.width, r.y + r.height);
  }
  connections.forEach(path => path.forEach(p => include(p.x, p.y)));
  const width = Math.max(1, maxX - minX), height = Math.max(1, maxY - minY);
  const page = pdf.addPage(width > height ? [1190.55, 841.89] : [841.89, 1190.55]);
  const margin = 47;
  page.drawText('Architecture diagram', { x: margin, y: page.getHeight() - 69, size: 29, font: fonts.bold, color: ink });
  page.drawText('Studio topology showing compartment boundaries, resources and network connections.', {
    x: margin, y: page.getHeight() - 90, size: 12, font: fonts.regular, color: muted });
  const pen = drawing(page, { x: margin, y: 62, width: page.getWidth() - 2 * margin, height: page.getHeight() - 176 }, fonts, width, height);
  const parents = new Set(shown.map(n => n.parentId));
  const depth = (rect: FlowRect) => {
    let parent = rect.node.parentId, level = 0;
    while (parent && level < rects.size) { parent = rects.get(parent)?.node.parentId; level++; }
    return level;
  };
  const render = ({ node, x: absoluteX, y: absoluteY, width: w, height: h }: FlowRect) => {
    const x = absoluteX - minX, y = absoluteY - minY;
    const container = parents.has(node.id);
    const isCmp = compartment(node);
    const fill = isCmp ? (node.compartmentScope === 'environment' || node.tone === 'green' ? tealWash : sand)
      : node.kind === 'vcn' || node.kind === 'drg' ? tealWash : white;
    const accent = isCmp && fill === sand ? beige : node.kind === 'vcn' || node.kind === 'drg' ? teal : grey;
    pen.rect(x, y, w, h, fill, accent);
    if (node.kind === 'resourcegroup' && node.resourceKind) {
      const layout = resourceGroupLayout(node.resourceKind, node.resourceItems ?? [], w);
      layout.headingLines.forEach((s, i) => pen.text(s, x + 7, y + layout.headingYs[i] + 4, w - 14, 12, true, teal));
      layout.rows.forEach(row => row.lines.forEach((s, i) =>
        pen.text(s, x + 7, y + row.y + i * 14, w - 14, 10.5, false, muted)));
      return;
    }
    if (node.attachmentVertical) {
      pen.text(node.label, x + w / 2 + 4, y + h - 7, h - 14, 11, true, teal, true);
      return;
    }
    if (node.kind === 'drg') {
      const size = Math.min(w, h) * .8;
      pen.symbol(networkSymbols.igw, x + (w - size) / 2, y + (h - size) / 2, size);
      const caption = drgCaptionBounds({ x, y, width: w, height: h, label: node.label });
      pen.text(node.label, caption.x, caption.y + 11, caption.width + 2, 10.5, true, teal);
      return;
    }
    if (node.icon && (node.kind === 'gateway' || node.kind === 'subnet')) {
      const glyph = networkSymbols[node.icon === 'nlb' ? 'lb' : node.icon];
      const gateway = node.kind === 'gateway';
      const size = gateway ? Math.min(28, w - 4, h / 2) : Math.min(32, w - 4, Math.max(12, h - 58));
      const iconY = gateway ? 4 : 32;
      pen.symbol(glyph, x + (w - size) / 2, y + iconY, size);
      const labels = node.label.split('\n');
      labels.forEach((s, i) => pen.text(s, x + 4, y + (gateway ? iconY + size + 12 : 14) + i * 12, w - 8, 11, !i));
      if (!gateway) [node.caption, node.ipNote].forEach((s, i) => {
        if (s) pen.text(s, x + 4, y + iconY + size + 13 + i * 12, w - 8, 10, false, muted);
      });
      return;
    }
    const size = container ? 13 : 11;
    const label = node.label.split('\n');
    const details = [node.caption, node.ipNote, node.endpointName, node.endpointIp].filter((s): s is string => !!s);
    const available = Math.max(1, Math.floor((h - 4) / (size + 1)));
    [...label, ...details].slice(0, available).forEach((s, i) =>
      pen.text(s, x + 4, y + size + 2 + i * (size + 1), w - 8, i === 0 ? size : size - 1, i === 0, i === 0 ? ink : muted));
  };
  // Containers precede connectors so routes stay visible in their common parent.
  const ordered = [...rects.values()].sort((a, b) => depth(a) - depth(b));
  ordered.filter(r => parents.has(r.id)).forEach(render);
  connections.forEach(path => path.slice(1).forEach((p, i) =>
    pen.line(path[i].x - minX, path[i].y - minY, p.x - minX, p.y - minY, teal)));
  ordered.filter(r => !parents.has(r.id)).forEach(render);
  return page;
}
