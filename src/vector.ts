/**
 * Exportación del arte a SVG y PDF para imprenta (puro, sin DOM ni dependencias).
 * - El texto ya viene convertido a curvas (artwork.ts): el proveedor no necesita las fuentes.
 * - Fondo transparente; cada tinta va en su propio grupo/trazado para separar colores.
 * - Escala real: se fija con el ancho de la camiseta de costado a costado, igual que en la vista previa.
 */
import { CAREERS, FONDOS, FONTS, LOGOS } from './config';
import { hexToRgb, mix } from './colors';
import { isProvisionalFrase, parseAbsPath, transformPath, type Artwork, type InkRole } from './artwork';
import { BODY_D, CENTER_X, CHEST, NECK_FRONT_BOTTOM_Y, NECK_FRONT_D, SEAM_L_D, SEAM_R_D, SHIRT_VIEWBOX } from './shirt-geometry';
import type { PathCmd } from './ttf';

export interface PrintOptions {
  /** Ancho de la camiseta de costado a costado, a la altura del pecho (cm). */
  shirtWidthCm: number;
  /** Margen alrededor del arte (mm). */
  marginMm?: number;
}

export const DEFAULT_SHIRT_WIDTH_CM = 50;
export const MIN_SHIRT_WIDTH_CM = 30;
export const MAX_SHIRT_WIDTH_CM = 80;
const DEFAULT_MARGIN_MM = 5;
const PT_PER_MM = 72 / 25.4;

/** Milímetros reales por unidad del viewBox de la camiseta. */
export function mmPerUnit(o: PrintOptions): number {
  return (o.shirtWidthCm * 10) / (CHEST.right - CHEST.left);
}

export interface ArtMeasures {
  /** Tamaño del arte, sin margen (mm). */
  widthMm: number;
  heightMm: number;
  /** Del punto más bajo del cuello delantero al borde superior del arte (mm). */
  belowNeckMm: number;
  /** Del centro de la camiseta al centro del arte; positivo = lado izquierdo de quien la usa (mm). */
  offsetFromCenterMm: number;
}

export function measureArt(art: Artwork, o: PrintOptions): ArtMeasures {
  const k = mmPerUnit(o);
  const b = art.bbox;
  return {
    widthMm: (b.maxX - b.minX) * k,
    heightMm: (b.maxY - b.minY) * k,
    belowNeckMm: (b.minY - NECK_FRONT_BOTTOM_Y) * k,
    offsetFromCenterMm: ((b.minX + b.maxX) / 2 - CENTER_X) * k,
  };
}

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

/** Número corto y estable para SVG/PDF (máx. 3 decimales, sin ceros sobrantes ni "-0"). */
export function num(n: number): string {
  const s = (Math.round(n * 1000) / 1000).toFixed(3).replace(/\.?0+$/, '');
  return s === '-0' ? '0' : s;
}

/** "18,2" (una decimal, coma decimal). */
export function cm(mm: number): string {
  return (mm / 10).toFixed(1).replace('.', ',');
}

const ROLE_NAMES: Record<InkRole, string> = { tinta: 'Tinta principal', acento: 'Acento' };
const ROLE_IDS: Record<InkRole, string> = { tinta: 'tinta-principal', acento: 'acento' };

function inks(art: Artwork): { role: InkRole; color: string; d: PathCmd[] }[] {
  const out: { role: InkRole; color: string; d: PathCmd[] }[] = [];
  for (const role of ['tinta', 'acento'] as const) {
    const d = art.shapes.filter((s) => s.role === role).flatMap((s) => s.d);
    if (d.length) out.push({ role, color: role === 'acento' ? art.colors.accent : art.colors.ink, d });
  }
  return out;
}

const label = <T extends { id: string }>(list: readonly T[], id: string, key: keyof T) =>
  String(list.find((x) => x.id === id)?.[key] ?? id);

export function designLabel(art: Artwork): string {
  return `Fondo ${label(FONDOS, art.fondo, 'label')} · Logo ${label(LOGOS, art.logo, 'label')} · Tipografía ${label(FONTS, art.fontId, 'nombre')}`;
}

export const isPlaceholderFrase = (art: Artwork) => art.logo === 'frase' && isProvisionalFrase(art.frase);

export function fileBase(careerId: string): string {
  return `camiseta-promo-2027-frente-${careerId}`;
}

/* ------------------------------------------------------------------ */
/* SVG                                                                 */
/* ------------------------------------------------------------------ */

function svgD(d: readonly PathCmd[]): string {
  return d
    .map((c) => {
      switch (c.t) {
        case 'M':
        case 'L':
          return `${c.t}${num(c.x)} ${num(c.y)}`;
        case 'Q':
          return `Q${num(c.x1)} ${num(c.y1)} ${num(c.x)} ${num(c.y)}`;
        case 'C':
          return `C${num(c.x1)} ${num(c.y1)} ${num(c.x2)} ${num(c.y2)} ${num(c.x)} ${num(c.y)}`;
        case 'Z':
          return 'Z';
      }
    })
    .join('');
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** SVG del arte a tamaño real (unidades en mm), fondo transparente y una capa por tinta. */
export function artworkSVG(art: Artwork, o: PrintOptions): string {
  const k = mmPerUnit(o);
  const m = o.marginMm ?? DEFAULT_MARGIN_MM;
  const b = art.bbox;
  const w = (b.maxX - b.minX) * k + 2 * m;
  const h = (b.maxY - b.minY) * k + 2 * m;
  const meas = measureArt(art, o);
  const desc =
    `${designLabel(art)}. Camiseta ${art.colors.fill}. ` +
    inks(art).map((i) => `${ROLE_NAMES[i.role]} ${i.color}`).join(', ') +
    `. Arte de ${cm(meas.widthMm)} × ${cm(meas.heightMm)} cm con una camiseta de ${num(o.shirtWidthCm)} cm de ancho. Texto convertido a curvas.`;

  const layers = inks(art)
    .map((i) => {
      const d = transformPath(i.d, k, k, m - b.minX * k, m - b.minY * k);
      return `  <g id="${ROLE_IDS[i.role]}" fill="${i.color}">\n    <path d="${svgD(d)}"/>\n  </g>`;
    })
    .join('\n');

  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(w)}mm" height="${num(h)}mm" viewBox="0 0 ${num(w)} ${num(h)}">\n` +
    `  <title>${xml(`Camiseta Promo 2027 · ${art.careerId} · frente`)}</title>\n` +
    `  <desc>${xml(desc)}</desc>\n` +
    `${layers}\n` +
    `</svg>\n`
  );
}

/* ------------------------------------------------------------------ */
/* PDF                                                                 */
/* ------------------------------------------------------------------ */

export interface PdfPage {
  width: number; // pt
  height: number; // pt
  /** Operadores de contenido; solo caracteres de 1 byte (usar pdfString para el texto). */
  content: string;
}

// Caracteres de WinAnsiEncoding fuera de Latin-1.
const WIN_ANSI: Record<string, number> = { '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99 };

/** Cadena literal de PDF en WinAnsi (tildes, ñ, «», —), con escapes. */
export function pdfString(s: string): string {
  let out = '(';
  for (const ch of s) {
    let code = WIN_ANSI[ch] ?? ch.codePointAt(0)!;
    if (code > 0xff) code = 0x3f; // "?"
    const c = String.fromCharCode(code);
    out += c === '(' || c === ')' || c === '\\' ? `\\${c}` : c;
  }
  return out + ')';
}

const rgbOp = (hex: string, op: 'rg' | 'RG') =>
  `${hexToRgb(hex).map((v) => num(v / 255)).join(' ')} ${op}`;

/** Trazado PDF; las cuadráticas se elevan a cúbicas. `f` lleva las coordenadas a puntos de la página. */
function pdfPath(d: readonly PathCmd[], f: (x: number, y: number) => [number, number]): string {
  const ops: string[] = [];
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  const p = (x: number, y: number) => f(x, y).map(num).join(' ');
  for (const c of d) {
    switch (c.t) {
      case 'M':
        ops.push(`${p(c.x, c.y)} m`);
        sx = c.x;
        sy = c.y;
        break;
      case 'L':
        ops.push(`${p(c.x, c.y)} l`);
        break;
      case 'Q': {
        const x1 = cx + (2 / 3) * (c.x1 - cx);
        const y1 = cy + (2 / 3) * (c.y1 - cy);
        const x2 = c.x + (2 / 3) * (c.x1 - c.x);
        const y2 = c.y + (2 / 3) * (c.y1 - c.y);
        ops.push(`${p(x1, y1)} ${p(x2, y2)} ${p(c.x, c.y)} c`);
        break;
      }
      case 'C':
        ops.push(`${p(c.x1, c.y1)} ${p(c.x2, c.y2)} ${p(c.x, c.y)} c`);
        break;
      case 'Z':
        ops.push('h');
        cx = sx;
        cy = sy;
        continue;
    }
    cx = c.x;
    cy = c.y;
  }
  return ops.join('\n');
}

/** Página con el arte a tamaño real, sin fondo. */
export function artworkPage(art: Artwork, o: PrintOptions): PdfPage {
  const k = mmPerUnit(o) * PT_PER_MM;
  const m = (o.marginMm ?? DEFAULT_MARGIN_MM) * PT_PER_MM;
  const b = art.bbox;
  const width = (b.maxX - b.minX) * k + 2 * m;
  const height = (b.maxY - b.minY) * k + 2 * m;
  const f = (x: number, y: number): [number, number] => [(x - b.minX) * k + m, height - ((y - b.minY) * k + m)];
  const content = inks(art)
    .map((i) => `% ${ROLE_NAMES[i.role]} ${i.color}\n${rgbOp(i.color, 'rg')}\n${pdfPath(i.d, f)}\nf`)
    .join('\n');
  return { width, height, content };
}

/** Color con alfa (#RRGGBBAA) ya mezclado sobre `base`, porque el PDF va sin transparencias. */
function flatten(hex: string, base: string): string {
  const h = hex.replace('#', '');
  if (h.length !== 8) return hex;
  return mix(base, `#${h.slice(0, 6)}`, parseInt(h.slice(6), 16) / 255);
}

const A4 = { width: 595.28, height: 841.89 };

/** Hoja de referencia para el proveedor: maqueta, colores, medidas y posición. */
export function referencePage(art: Artwork, o: PrintOptions, pageLabel: string): PdfPage {
  const c = art.colors;
  const M = 48;
  const ops: string[] = [];
  let y = A4.height - M;
  const text = (s: string, size: number, bold = false, x = M, color = '#161616') => {
    ops.push(`BT ${rgbOp(color, 'rg')} /${bold ? 'F2' : 'F1'} ${size} Tf ${num(x)} ${num(y)} Td ${pdfString(s)} Tj ET`);
  };

  const career = CAREERS.find((x) => x.id === art.careerId);
  text(`Camiseta Promo 2027 — Frente ${art.careerId}`, 18, true);
  y -= 18;
  text(career?.nombre ?? art.careerId, 11, false, M, '#5A5A5A');
  y -= 14;
  text(designLabel(art), 11, false, M, '#5A5A5A');
  y -= 16;

  // Maqueta de la camiseta con el arte en su lugar.
  const mockW = 380;
  const mockX = (A4.width - mockW) / 2;
  const s = mockW / SHIRT_VIEWBOX.width;
  const mockTop = y;
  const mockH = SHIRT_VIEWBOX.height * s;
  const f = (x: number, yy: number): [number, number] => [mockX + x * s, mockTop - yy * s];
  const strokeColor = flatten(c.stroke, c.fill);
  ops.push('q 1 j 1 J');
  ops.push(`${rgbOp(c.fill, 'rg')} ${rgbOp(strokeColor, 'RG')} ${num(2 * s)} w`);
  ops.push(`${pdfPath(parseAbsPath(BODY_D), f)}\nB`);
  ops.push(`${pdfPath(parseAbsPath(NECK_FRONT_D), f)}\nS`);
  ops.push(`${num(1.5 * s)} w`);
  ops.push(`${pdfPath(parseAbsPath(SEAM_L_D), f)}\nS`);
  ops.push(`${pdfPath(parseAbsPath(SEAM_R_D), f)}\nS`);
  for (const i of inks(art)) ops.push(`${rgbOp(i.color, 'rg')}\n${pdfPath(i.d, f)}\nf`);
  ops.push('Q');
  y = mockTop - mockH - 22;

  // Colores, con muestra.
  text('Colores', 12, true);
  y -= 18;
  const swatch = (hex: string, name: string) => {
    ops.push(`q ${rgbOp(hex, 'rg')} 0.6 0.6 0.6 RG 0.75 w ${num(M)} ${num(y - 3)} 14 14 re B Q`);
    text(`${name}: ${hex}`, 10.5, false, M + 22);
    y -= 20;
  };
  swatch(c.fill, 'Camiseta (fondo)');
  for (const i of inks(art)) swatch(i.color, i.role === 'acento' ? `Acento (color de ${art.careerId})` : ROLE_NAMES[i.role]);
  y -= 6;

  // Medidas.
  const meas = measureArt(art, o);
  const side = meas.offsetFromCenterMm >= 0 ? 'izquierdo' : 'derecho';
  text('Medidas y posición', 12, true);
  y -= 18;
  const lines = [
    `Tamaño del arte: ${cm(meas.widthMm)} × ${cm(meas.heightMm)} cm (camiseta de ${num(o.shirtWidthCm)} cm de costado a costado).`,
    `Borde superior del arte: ${cm(meas.belowNeckMm)} cm debajo del cuello (punto más bajo del cuello).`,
    `Centro del arte: ${cm(Math.abs(meas.offsetFromCenterMm))} cm del centro, hacia el lado ${side} de quien la usa.`,
    `Para otras tallas, escalar el arte en proporción al ancho de la camiseta.`,
  ];
  for (const l of lines) {
    text(l, 10.5);
    y -= 15;
  }
  y -= 6;
  text('Notas', 12, true);
  y -= 18;
  const notes = [
    pageLabel,
    'El texto va convertido a curvas y el fondo es transparente.',
    'Si una tinta es clara, en pantalla se ve en blanco: es normal.',
    'Los colores son de referencia (RGB/hex): pedí una prueba de color o su equivalente Pantone.',
  ];
  if (isPlaceholderFrase(art)) notes.unshift(`ATENCIÓN: la frase "${art.frase}" es provisional. No imprimir así.`);
  for (const l of notes) {
    text(l, 10.5, l.startsWith('ATENCIÓN'), M, l.startsWith('ATENCIÓN') ? '#B3261E' : '#161616');
    y -= 15;
  }

  return { width: A4.width, height: A4.height, content: ops.join('\n') };
}

/** Une páginas en un PDF 1.4 (sin compresión, fuentes estándar Helvetica). */
export function buildPDF(pages: readonly PdfPage[], title: string): Uint8Array {
  const objs: string[] = [];
  const add = (body: string) => objs.push(body);
  const nPages = pages.length;
  const firstPage = 6;
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(`<< /Type /Pages /Count ${nPages} /Kids [${pages.map((_, i) => `${firstPage + i * 2} 0 R`).join(' ')}] >>`);
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  add(`<< /Title ${pdfString(title)} /Producer (Camiseta Promo 2027) >>`);
  for (const [i, p] of pages.entries()) {
    add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(p.width)} ${num(p.height)}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${firstPage + i * 2 + 1} 0 R >>`,
    );
    add(`<< /Length ${p.content.length} >>\nstream\n${p.content}\nendstream`);
  }

  let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets: number[] = [];
  objs.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}

/** PDF de una o varias carreras: por cada una, hoja de referencia + arte a tamaño real. */
export function artworkPDF(arts: readonly Artwork[], o: PrintOptions): Uint8Array {
  const pages: PdfPage[] = [];
  arts.forEach((art, i) => {
    const artPageNo = i * 2 + 2;
    pages.push(referencePage(art, o, `El arte final, a tamaño real, está en la página ${artPageNo}.`));
    pages.push(artworkPage(art, o));
  });
  const who = arts.length === 1 ? arts[0]!.careerId : arts.map((a) => a.careerId).join(', ');
  return buildPDF(pages, `Camiseta Promo 2027 · frente · ${who}`);
}
