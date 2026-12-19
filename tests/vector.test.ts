import { describe, expect, it } from 'vitest';
import { CAREERS, FRASE } from '../src/config';
import { buildFrontArtwork } from '../src/artwork';
import { loadFont } from './files';
import { artworkPDF, artworkSVG, buildPDF, cm, measureArt, mmPerUnit, num, pdfString } from '../src/vector';

const font = loadFont('alfa');
const art = (careerIdx = 3, logo: 'siglas' | 'linea' | 'frase' | 'insignia' = 'linea') =>
  buildFrontArtwork({ career: CAREERS[careerIdx]!, fondo: 'negro', logo, fontId: 'alfa', font });
const opts = { shirtWidthCm: 50 };
const latin1 = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join('');

describe('escala', () => {
  it('el ancho de la camiseta (208 unidades de costado a costado) fija los mm por unidad', () => {
    expect(mmPerUnit(opts)).toBeCloseTo(500 / 208, 9);
    const a = art();
    const m = measureArt(a, opts);
    expect(m.widthMm).toBeCloseTo((a.bbox.maxX - a.bbox.minX) * (500 / 208), 6);
    expect(m.offsetFromCenterMm).toBeGreaterThan(0); // el logo va al lado izquierdo de quien la usa
    expect(m.belowNeckMm).toBeGreaterThan(0);
    // El doble de camiseta, el doble de arte.
    expect(measureArt(a, { shirtWidthCm: 100 }).widthMm).toBeCloseTo(2 * m.widthMm, 6);
  });

  it('formatos', () => {
    expect(num(1.23456)).toBe('1.235');
    expect(num(2)).toBe('2');
    expect(num(-0.0001)).toBe('0');
    expect(cm(182.4)).toBe('18,2');
  });
});

describe('artworkSVG', () => {
  const svg = artworkSVG(art(), opts);

  it('tamaño real en mm, sin texto vivo y una capa por tinta', () => {
    const m = measureArt(art(), opts);
    const w = Number(svg.match(/width="([\d.]+)mm"/)?.[1]);
    expect(w).toBeCloseTo(m.widthMm + 10, 2); // 5 mm de margen por lado
    expect(svg).toMatch(/viewBox="0 0 [\d.]+ [\d.]+"/);
    expect(svg).not.toMatch(/<text/);
    expect(svg).toContain('<g id="tinta-principal" fill="#F4F1EA">');
    expect(svg).toMatch(/<g id="acento" fill="#[0-9A-F]{6}">/);
    expect(svg).not.toMatch(/NaN|Infinity/);
  });

  it('XML bien formado (etiquetas balanceadas, texto escapado)', () => {
    const open = (svg.match(/<(svg|g|title|desc)\b/g) ?? []).length;
    const close = (svg.match(/<\/(svg|g|title|desc)>/g) ?? []).length;
    expect(open).toBe(close);
    const desc = svg.match(/<desc>([^<]*)<\/desc>/)?.[1] ?? '';
    expect(desc).not.toMatch(/[<>]/);
  });
});

describe('PDF', () => {
  it('pdfString codifica en WinAnsi y escapa paréntesis', () => {
    expect(pdfString('Año (2027) — ñ\\')).toBe('(A\xF1o \\(2027\\) \x97 \xF1\\\\)');
  });

  it('buildPDF arma una tabla xref con offsets correctos', () => {
    const pdf = latin1(buildPDF([{ width: 100, height: 50, content: '0 0 1 rg 0 0 10 10 re f' }], 'Prueba'));
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.trimEnd().endsWith('%%EOF')).toBe(true);
    const xref = Number(pdf.match(/startxref\n(\d+)/)![1]);
    expect(pdf.slice(xref, xref + 4)).toBe('xref');
    const entries = [...pdf.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    entries.forEach((off, i) => expect(pdf.slice(off).startsWith(`${i + 1} 0 obj`)).toBe(true));
    // /Length coincide con el contenido.
    const len = Number(pdf.match(/\/Length (\d+)/)![1]);
    const start = pdf.indexOf('stream\n') + 7;
    expect(pdf.slice(start + len, start + len + 10)).toBe('\nendstream');
  });

  it('artworkPDF: hoja de referencia + arte por carrera', () => {
    const pdf = latin1(artworkPDF(CAREERS.map((_, i) => art(i)), opts));
    expect(pdf).toMatch(/\/Type \/Pages \/Count 8 /);
    expect(pdf).toContain('Frente ISND');
    expect(pdf).toContain('Tinta principal #F4F1EA');
    expect(pdf).not.toMatch(/NaN|Infinity|undefined/);
    // Todos los bytes son de 1 byte (el /Length depende de eso).
    expect([...pdf].every((c) => c.charCodeAt(0) < 256)).toBe(true);
  });

  it('avisa cuando la frase es la provisional', () => {
    const a = art(0, 'frase');
    expect(a.frase).toBe(FRASE);
    expect(latin1(artworkPDF([a], opts))).toContain('ATENCI\xD3N');
    expect(latin1(artworkPDF([art(0, 'siglas')], opts))).not.toContain('ATENCI\xD3N');
  });
});
