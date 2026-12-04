import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import { structuralEdgePoints } from '../diagram/displayGeometry';
import { absoluteNodeRects } from '../diagram/flowGeometry';
import { deploymentStages } from '../generator/outputNames';
import type { DiagramModel, LzModel } from '../model/types';
import {
  completionNetwork, deploymentHandover, deploymentPrerequisites, deploymentSettings,
  environmentSecurityZonesSteps, HUB_C_BACKEND_STEPS, ORCHESTRATOR_VERSION,
} from '../services/deployment';
import { getHubKind } from '../services/hubKinds';
import { buildConfig } from '../services/lzConfig';

export const TEMPLATE_VERSION = '1.0';

interface Section {
  title: string;
  lines: string[];
}

interface ArchitectureReport {
  name: string;
  metadata: string;
  generatedAt: Date;
  sections: Section[];
  diagram: DiagramModel;
}

const map = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

export function architectureReport(
  name: string, model: LzModel, diagram: DiagramModel, artifacts: Record<string, string>, generatedAt = new Date(),
): ArchitectureReport {
  const { foundation, network } = model;
  const regional = foundation.stackScope === 'regional';
  const hub = getHubKind(network.hubKind);
  const config = buildConfig(model);
  const files = Object.keys(artifacts);
  const stages = deploymentStages(files, completionNetwork(config));
  const readArtifact = (file: string) => map(JSON.parse(artifacts[file] ?? '{}'));
  const governance = readArtifact('governance.json');
  const budgetCount = Object.keys(map(map(governance.budgets_configuration).budgets)).length;
  const resourceLabels = [...new Set(diagram.nodes.filter((node) => node.kind === 'resourcegroup').map((node) => node.label))];
  const compartments = diagram.nodes.filter((node) => node.kind === 'compartment');
  const byId = new Map(diagram.nodes.map((node) => [node.id, node]));
  const envLines = model.environments.filter((env) => env.name.trim()).map((env) => {
    const projects = model.projects.filter((project) => project.environments === 'all' || project.environments.includes(env.id));
    const platforms = model.platforms.filter((platform) => platform.environments === 'all' || platform.environments.includes(env.id));
    return [
      `Environment: ${env.name}`,
      ...(projects.length ? [`  Projects: ${projects.map((project) => project.name).join(', ')}`] : []),
      ...(platforms.length ? [`  Platforms: ${platforms.map((platform) => `${platform.key} (${platform.type})`).join(', ')}`] : []),
    ];
  }).flat();
  const networkRows = diagram.nodes.filter((node) => node.kind === 'vcn' || node.kind === 'subnet').map((node) =>
    `${node.kind === 'vcn' ? 'VCN' : '  Subnet'}: ${node.label.replaceAll('\n', ' | ')}`);
  const date = new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(generatedAt);
  return {
    name, generatedAt, metadata: `One-OE template v${TEMPLATE_VERSION} | ${date}`, diagram,
    sections: [
      { title: '1. Design summary', lines: [
        `Deployment: ${regional ? 'Regional disaster recovery (DR)' : 'Complete (Home region)'}`,
        `Region: ${foundation.region} | Realm: ${foundation.realm.toUpperCase()}`,
        ...(foundation.homeRegion && regional ? [`Home region: ${foundation.homeRegion}`] : []),
        ...(foundation.drRegion && !regional ? [`Planned DR region: ${foundation.drRegion}`] : []),
        `Hub: ${hub?.label ?? network.hubKind} | CIS baseline: Level ${foundation.cisLevel}`,
        'This report describes the configuration prepared by Studio and its expected resources.',
      ] },
      { title: '2. Functional view', lines: [
        ...(envLines.length ? envLines : ['Hub and shared services']),
        ...model.sharedPlatforms.map((platform) => `Shared platform: ${platform.key} (Custom)`),
        ...Object.entries(config.shared_platforms).filter(([, platform]) => ['exacc', 'exacs'].includes(platform.extension?.type ?? ''))
          .map(([key]) => `Shared platform: ${key}`),
        ...Object.entries(config.environments).flatMap(([env, entry]) => Object.entries(entry.platforms)
          .filter(([, platform]) => ['exacc', 'exacs'].includes(platform.extension?.type ?? ''))
          .map(([key]) => `Platform in ${env}: ${key}`)),
      ] },
      { title: '3. Security, governance and observability', lines: [
        ...(regional ? ['This regional deployment reuses Home compartments, IAM, governance, Cloud Guard and Security Zones.'] : []),
        ...(files.includes('iam.json') ? ['IAM and compartment configuration included.'] : []),
        ...(files.includes('governance.json') ? [`Cost governance and defined tags included. Budgets: ${budgetCount}.`] : []),
        ...(compartments.length ? [regional ? 'Compartments shown for regional resource placement:' : 'Compartment hierarchy:', ...compartments.map((node) => {
          const parent = node.parentId ? byId.get(node.parentId) : undefined;
          return `  ${node.label.replaceAll('\n', ' ')}${parent?.kind === 'compartment' ? ` (under ${parent.label.replaceAll('\n', ' ')})` : ''}`;
        })] : []),
        ...(!regional && config.security_targets.length ? [`Optional environment Security Zones: ${config.security_targets.join(', ')}`] : []),
        ...resourceLabels.map((label) => `  ${label.replaceAll('\n', ' ')}`),
      ] },
      { title: '4. Network architecture', lines: [
        ...(hub ? [hub.description] : []),
        ...networkRows,
        ...Object.keys(model.hybridConnectivity?.ipsecs ?? {}).map((key) => `Site-to-Site VPN: ${key}`),
        ...Object.entries(model.hybridConnectivity?.fast_connect_virtual_circuits ?? {})
          .filter(([, circuit]) => circuit.provision_fc_virtual_circuit !== false).map(([key]) => `FastConnect: ${key}`),
        ...(model.remotePeeringConnections ?? []).map((peer) => `Remote peering: ${peer.name} (${peer.role}, ${peer.peerRegionName})`),
      ] },
      { title: '5. Deployment and outstanding tasks', lines: [
        `OCI Resource Manager | Landing Zone Orchestrator ${ORCHESTRATOR_VERSION}`,
        ...deploymentPrerequisites(config),
        ...deploymentSettings(config),
        stages[0].title, ...stages[0].files.map((file) => `  ${file}`),
        'Review the plan before applying the configuration.',
        ...(stages[0].files.join() === stages[1].files.join() ? [] : [
          stages[1].title, ...stages[1].files.map((file) => `  ${file}`),
        ]),
        ...(network.hubKind === 'hub_c' ? HUB_C_BACKEND_STEPS : []),
        ...environmentSecurityZonesSteps(config, files),
        ...deploymentHandover(config),
      ] },
    ],
  };
}

const ink = rgb(0.13, 0.18, 0.17);
const muted = rgb(0.33, 0.38, 0.36);
const red = rgb(0.65, 0.15, 0.11);
const border = rgb(0.65, 0.70, 0.67);
const white = rgb(1, 1, 1);
const margin = 48;
const portrait = [595.28, 841.89] as const;

function printable(text: string, font: PDFFont): string {
  return Array.from(text.normalize('NFC').replace(/[\r\n\t]/g, ' '), (char) => {
    if (char < ' ') return '';
    try {
      font.encodeText(char);
      return char;
    } catch {
      return '?';
    }
  }).join('');
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const result: string[] = [];
  let line = '';
  for (const word of printable(text, font).trim().split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= width) {
      line = candidate;
      continue;
    }
    if (line) result.push(line);
    line = '';
    for (const character of word) {
      if (font.widthOfTextAtSize(line + character, size) > width && line) {
        result.push(line);
        line = '';
      }
      line += character;
    }
  }
  if (line) result.push(line);
  return result;
}

function topologyPage(pdf: PDFDocument, diagram: DiagramModel, font: PDFFont, bold: PDFFont) {
  const shown = diagram.nodes.filter((node) => !['routetable', 'rtdot', 'resourcegroup', 'project', 'operator'].includes(node.kind));
  if (!shown.length) return;
  const rects = absoluteNodeRects(shown);
  const rectangles = [...rects.values()];
  const minX = Math.min(...rectangles.map(({ x }) => x));
  const minY = Math.min(...rectangles.map(({ y }) => y));
  const width = Math.max(...rectangles.map(({ x, width }) => x + width)) - minX;
  const height = Math.max(...rectangles.map(({ y, height }) => y + height)) - minY;
  const page = pdf.addPage(width > height ? [portrait[1], portrait[0]] : [...portrait]);
  const scale = Math.min((page.getWidth() - 2 * margin) / width, (page.getHeight() - 155) / height, 1);
  const px = (x: number) => margin + (x - minX) * scale;
  const py = (y: number) => page.getHeight() - 108 - (y - minY) * scale;
  const isContainer = (id: string) => shown.some((node) => node.parentId === id);
  page.drawText('Network topology', { x: margin, y: page.getHeight() - 70, font: bold, size: 23, color: ink });
  page.drawText('The address inventory in section 4 lists the VCNs and subnets.', {
    x: margin, y: page.getHeight() - 87, font, size: 9, color: muted,
  });
  const drawNode = ({ node, x, y, width, height }: typeof rectangles[number]) => {
    const fill = node.kind === 'vcn' ? rgb(0.92, 0.96, 0.96) : isContainer(node.id) ? rgb(0.97, 0.97, 0.95) : white;
    page.drawRectangle({ x: px(x), y: py(y + height), width: width * scale, height: height * scale, color: fill, borderColor: border, borderWidth: 0.5 });
    const textSize = Math.min(10, Math.max(4, 12 * scale));
    const inset = Math.min(5, 6 * scale);
    const lines = node.label.split('\n').flatMap((label) => wrap(label, font, textSize, Math.max(textSize, width * scale - inset * 2)));
    lines.slice(0, Math.max(0, Math.floor((height * scale - inset) / (textSize * 1.15)))).forEach((line, index) => {
      page.drawText(line, { x: px(x) + inset, y: py(y) - inset - textSize * (1 + index * 1.15), size: textSize, font, color: ink });
    });
  };
  rectangles.filter(({ id }) => isContainer(id)).forEach(drawNode);
  for (const edge of diagram.edges) {
    if (edge.animated || !rects.has(edge.source) || !rects.has(edge.target)) continue;
    const points = structuralEdgePoints(edge, rects);
    points.slice(1).forEach((point, index) => page.drawLine({
      start: { x: px(points[index].x), y: py(points[index].y) },
      end: { x: px(point.x), y: py(point.y) },
      thickness: 0.7, color: muted,
    }));
  }
  rectangles.filter(({ id }) => !isContainer(id)).forEach(drawNode);
}

export async function createArchitecturePdf(report: ArchitectureReport): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(report.name);
  pdf.setAuthor('OCI Landing Zone Studio');
  pdf.setCreator('OCI Landing Zone Studio');
  pdf.setSubject(report.metadata);
  pdf.setCreationDate(report.generatedAt);
  pdf.setModificationDate(report.generatedAt);
  const [font, bold] = await Promise.all([pdf.embedFont(StandardFonts.Helvetica), pdf.embedFont(StandardFonts.HelveticaBold)]);
  let page: PDFPage = pdf.addPage([...portrait]);
  let y = page.getHeight() - 66;
  const write = (value: string, size: number, face = font, color = ink, inset = 0) => {
    for (const line of wrap(value, face, size, page.getWidth() - 2 * margin - inset)) {
      if (y < 62 + size) {
        page = pdf.addPage([...portrait]);
        y = page.getHeight() - 58;
      }
      page.drawText(line, { x: margin + inset, y, size, font: face, color });
      y -= size * 1.38;
    }
  };
  write('OCI LANDING ZONE STUDIO', 10, bold, red);
  y -= 13;
  write(report.name, 31, bold);
  write('One-OE architecture design', 17, font, muted);
  y -= 5;
  write(report.metadata, 10, font, muted);
  y -= 20;
  for (const section of report.sections) {
    if (y < 110) {
      page = pdf.addPage([...portrait]);
      y = page.getHeight() - 58;
    }
    write(section.title, 15, bold);
    y -= 4;
    for (const line of section.lines) write(line, 10, font, ink, line.startsWith('  ') ? 12 : 0);
    y -= 19;
    if (section.title.startsWith('4.')) {
      topologyPage(pdf, report.diagram, font, bold);
      if (report.diagram.nodes.length) {
        page = pdf.addPage([...portrait]);
        y = page.getHeight() - 58;
      }
    }
  }
  for (const [index, sheet] of pdf.getPages().entries()) {
    sheet.drawLine({ start: { x: margin, y: 42 }, end: { x: sheet.getWidth() - margin, y: 42 }, thickness: 0.5, color: border });
    sheet.drawText('OCI Landing Zone Studio', { x: margin, y: 27, font, size: 8, color: muted });
    sheet.drawText(String(index + 1), { x: sheet.getWidth() - margin - 10, y: 27, font, size: 8, color: muted });
  }
  const bytes = await pdf.save();
  return new Uint8Array(bytes);
}
