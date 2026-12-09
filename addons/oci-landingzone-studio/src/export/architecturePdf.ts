import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import type { ArchitectureReport, ReportTable } from './architectureReport';
import { drawCompartmentsView, drawDetailedTopology, drawFunctionalView, drawNetworkView } from './architecturePdfDiagrams';
import coverBand from './assets/cover-band.jpg?inline';
import pageBand from './assets/page-band.jpg?inline';
import wordmark from './assets/oracle-wordmark.png?inline';

export { architectureReport, TEMPLATE_VERSION } from './architectureReport';

const sheet = { width: 595.28, height: 841.89 };
const margin = 52;
const contentWidth = sheet.width - margin * 2;
const bottom = 67;
const ink = rgb(.13, .14, .13);
const muted = rgb(.32, .35, .34);
const clay = rgb(.63, .28, .13);
const teal = rgb(.17, .35, .4);
const cream = rgb(.98, .97, .94);
const gold = rgb(.98, .73, .22);
const rule = rgb(.83, .84, .80);
const pale = rgb(.96, .97, .96);
const white = rgb(1, 1, 1);

function printable(text: string, font: PDFFont): string {
  return Array.from(text.normalize('NFC').replace(/\s+/gu, ' '), (char) => {
    if (char < ' ') return '';
    try { font.encodeText(char); return char; } catch { return '?'; }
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
    for (const char of word) {
      if (line && font.widthOfTextAtSize(line + char, size) > width) {
        result.push(line);
        line = '';
      }
      line += char;
    }
  }
  if (line) result.push(line);
  return result;
}

export async function createArchitecturePdf(report: ArchitectureReport): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(report.name);
  pdf.setAuthor('OCI Landing Zone Studio');
  pdf.setCreator('OCI Landing Zone Studio');
  pdf.setSubject(report.metadata);
  pdf.setCreationDate(report.generatedAt);
  pdf.setModificationDate(report.generatedAt);
  pdf.setLanguage('en');
  const [regular, bold, serif, coverArt, band, logo] = await Promise.all([
    pdf.embedFont(StandardFonts.Helvetica), pdf.embedFont(StandardFonts.HelveticaBold), pdf.embedFont(StandardFonts.TimesRoman),
    pdf.embedJpg(coverBand), pdf.embedJpg(pageBand), pdf.embedPng(wordmark),
  ]);
  const fonts = { regular, bold };
  const newPage = () => pdf.addPage([sheet.width, sheet.height]);
  const cover = newPage();
  cover.drawRectangle({ x: 0, y: 0, ...sheet, color: cream });
  cover.drawImage(coverArt, { x: 0, y: 0, height: sheet.height, width: sheet.height * coverArt.width / coverArt.height });
  const addLogo = (page: PDFPage, x: number, y: number, width: number) => page.drawImage(logo, { x, y, width, height: width * logo.height / logo.width });
  addLogo(cover, margin, sheet.height - 70, 87);
  cover.drawText('BUSINESS / TECHNICAL BRIEF', { x: margin, y: 535, font: bold, size: 9, color: clay });
  cover.drawText('One-OE Blueprint', { x: margin, y: 483, font: serif, size: 41, color: ink });
  let titleSize = 32;
  let title = wrap(report.name, serif, titleSize, contentWidth);
  while (title.length * titleSize * 1.18 > 208 && titleSize > 13) {
    titleSize -= 1;
    title = wrap(report.name, serif, titleSize, contentWidth);
  }
  const maxLines = Math.floor(208 / (titleSize * 1.18));
  if (title.length > maxLines) {
    title = title.slice(0, maxLines);
    let last = title[maxLines - 1];
    while (last && serif.widthOfTextAtSize(last + '…', titleSize) > contentWidth) last = last.slice(0, -1);
    title[maxLines - 1] = last + '…';
  }
  let y = 436;
  for (const line of title) {
    cover.drawText(line, { x: margin, y, font: serif, size: titleSize, color: ink });
    y -= titleSize * 1.18;
  }
  cover.drawRectangle({ x: margin, y: y - 10, width: 28, height: 2.5, color: gold });
  cover.drawText('Landing zone architecture design', { x: margin, y: y - 43, font: serif, size: 16, color: ink });
  cover.drawText(report.metadata, { x: margin, y: y - 65, font: regular, size: 10, color: muted });
  cover.drawText('OCI Landing Zone Studio', { x: margin, y: 44, font: regular, size: 9, color: muted });

  const contents = newPage();
  const entries: { title: string; detail: string; page: PDFPage }[] = [];
  const drawFigure = { functional: drawFunctionalView, compartments: drawCompartmentsView, network: drawNetworkView };
  for (const [index, section] of report.sections.entries()) {
    let page = newPage();
    const number = String(index + 1).padStart(2, '0');
    const tables = section.tables.filter(table => table.rows.length);
    entries.push({ title: section.title, detail: tables.map(t => t.title).join('  ·  '), page });
    page.drawText(`ARCHITECTURE DESIGN   /   ${number}`, { x: margin, y: 771, font: bold, size: 9, color: clay });
    page.drawText(section.title, { x: margin, y: 725, font: serif, size: 35, color: ink });
    y = 695;
    for (const line of wrap(section.overview, serif, 13, contentWidth)) {
      page.drawText(line, { x: margin, y, font: serif, size: 13, color: ink });
      y -= 18;
    }
    y -= 12;
    if (section.figure) {
      const height = 205;
      drawFigure[section.figure.kind](page, { x: margin, y: y - height, width: contentWidth, height }, fonts, report.context, report.diagram);
      y -= height + 18;
      page.drawText(section.figure.caption, { x: margin, y, font: regular, size: 8.5, color: muted });
      y -= 32;
    }
    const continuePage = () => {
      page = newPage();
      page.drawText(`${number}   /   ${section.title.toUpperCase()}`, { x: margin, y: 772, font: bold, size: 9, color: clay });
      y = 738;
    };
    const drawTable = (table: ReportTable) => {
      const left = table.columns[0] === 'Step' ? 45 : Math.round(contentWidth * .42);
      const size = 10;
      const leading = 13;
      const heading = (continued: boolean) => {
        page.drawText(table.title + (continued ? ' (continued)' : ''), { x: margin, y, font: serif, size: 19, color: clay });
        y -= 13;
        page.drawRectangle({ x: margin, y: y - 25, width: contentWidth, height: 25, color: teal });
        [margin + 9, margin + left + 9].forEach((x, i) => page.drawText(table.columns[i], { x, y: y - 16, font: bold, size: 9, color: white }));
        y -= 25;
      };
      const first = table.rows[0];
      const firstHeight = Math.max(1, wrap(first[0], regular, size, left - 18).length,
        wrap(first[1], regular, size, contentWidth - left - 18).length) * leading + 10;
      if (y - bottom < 38 + Math.min(firstHeight, 100)) continuePage();
      heading(false);
      table.rows.forEach(([key, value], i) => {
        const cols = [wrap(key, regular, size, left - 18), wrap(value, regular, size, contentWidth - left - 18)];
        const lines = Math.max(1, cols[0].length, cols[1].length);
        // Keep ordinary rows together. Rows taller than a fresh page can span repeated headers.
        if (i > 0 && lines * leading + 10 > y - bottom && lines * leading + 10 <= 738 - 38 - bottom) {
          continuePage(); heading(true);
        }
        let offset = 0;
        while (offset < lines) {
          const count = Math.min(lines - offset, Math.floor((y - bottom - 10) / leading));
          if (count < 1) { continuePage(); heading(true); continue; }
          const height = count * leading + 10;
          if (i % 2 === 0) page.drawRectangle({ x: margin, y: y - height, width: contentWidth, height, color: pale });
          cols.forEach((column, k) => column.slice(offset, offset + count).forEach((line, j) => {
            page.drawText(line, { x: margin + (k === 0 ? 9 : left + 9), y: y - 16 - j * leading, font: regular, size, color: ink });
          }));
          y -= height;
          page.drawLine({ start: { x: margin, y }, end: { x: margin + contentWidth, y }, thickness: .4, color: rule });
          offset += count;
          if (offset < lines) { continuePage(); heading(true); }
        }
      });
      y -= 29;
    };
    tables.forEach(drawTable);
  }
  const topology = drawDetailedTopology(pdf, fonts, report.diagram);
  if (topology) entries.push({ title: 'Architecture diagram', detail: 'Detailed topology from the Studio design', page: topology });

  contents.drawText('ONE-OE BLUEPRINT', { x: margin, y: 768, font: bold, size: 9, color: clay });
  contents.drawText('Contents', { x: margin, y: 716, font: serif, size: 39, color: ink });
  const introduction = 'The following views describe the landing zone configured in Studio, from workload placement and access boundaries to networking and deployment.';
  wrap(introduction, serif, 14, contentWidth).forEach((line, i) => contents.drawText(line, { x: margin, y: 677 - i * 19, font: serif, size: 14, color: ink }));
  y = 594;
  const pages = pdf.getPages();
  entries.forEach((entry, index) => {
    const top = y + 22;
    contents.drawLine({ start: { x: margin, y: top }, end: { x: margin + contentWidth, y: top }, thickness: .8, color: rule });
    const ordinal = index < report.sections.length ? String(index + 1).padStart(2, '0') : 'A';
    contents.drawText(ordinal, { x: margin, y, font: bold, size: 10, color: clay });
    contents.drawText(entry.title, { x: margin + 39, y: y - 2, font: serif, size: 20, color: ink });
    const pageNumber = String(pages.indexOf(entry.page) + 1);
    contents.drawText(pageNumber, { x: margin + contentWidth - bold.widthOfTextAtSize(pageNumber, 12), y, font: bold, size: 12, color: teal });
    y -= 22;
    for (const line of wrap(entry.detail, regular, 9.5, contentWidth - 65)) {
      contents.drawText(line, { x: margin + 40, y, font: regular, size: 9.5, color: muted });
      y -= 14;
    }
    const link = pdf.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [margin, y, margin + contentWidth, top], Border: [0, 0, 0], Dest: [entry.page.ref, 'Fit'] });
    contents.node.addAnnot(pdf.context.register(link));
    y -= 31;
  });
  for (let i = 1; i < pages.length; i++) {
    const p = pages[i];
    const w = p.getWidth(), h = p.getHeight();
    // Keep the decorative band at a constant height even on the landscape diagram.
    p.drawImage(band, { x: 0, y: h - 15, width: w, height: 15 });
    p.drawLine({ start: { x: margin, y: 48 }, end: { x: w - margin, y: 48 }, thickness: .5, color: rule });
    p.drawText(`${i + 1}   /   OCI Landing Zone Studio`, { x: margin, y: 30, font: regular, size: 8, color: muted });
    addLogo(p, w - margin - 56, 30, 56);
  }
  return new Uint8Array(await pdf.save());
}
