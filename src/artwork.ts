/**
 * Arte del frente en vectores (puro, sin DOM): el logo como trazos, con el texto convertido a curvas.
 * Reproduce la capa HTML de renderShirt() (styles/shirt.css) en coordenadas del viewBox de la camiseta.
 */
import { FRASE, LOGO_POSITION, type Career, type FondoId, type FontId, type LogoId } from './config';
import { shirtColors, type ShirtColors } from './colors';
import { SHIRT_VIEWBOX } from './shirt-geometry';
import type { PathCmd, TTFont } from './ttf';

/**
 * Medidas de cada logo en cqw (1 cqw = 1 % del ancho de la camiseta). DEBEN coincidir con
 * styles/shirt.css: tests/artwork.test.ts compara ambos.
 * `lh` es line-height; `ls` es letter-spacing en em. Sin `lh`, se hereda 1.5 de body.
 */
export const LOGO_LAYOUT = {
  siglas: {
    sigla: { size: 6.4, lh: 0.95 },
    year: { size: 3, lh: 1.15 },
  },
  linea: {
    sigla: { size: 5.4, lh: 1 },
    rule: { widthPct: 80, height: 0.35, margin: 0.9 },
    promo: { size: 1.6, lh: 1, ls: 0.28 },
  },
  frase: {
    frase: { size: 1.6, lh: 1.25, ls: 0.06, mb: 0.9 },
    sigla: { size: 5.4, lh: 0.95 },
    year: { size: 2.2, lh: 1.2 },
  },
  insignia: {
    ring: { size: 15, border: 0.45, gap: 0.35 },
    esen: { size: 1.3, lh: 1.5, ls: 0.25 },
    sigla: { size: 3.8, lh: 1 },
    rule: { widthPct: 50, height: 0.3 },
    year: { size: 1.8, lh: 1 },
  },
} as const;

/** La frase todavía es la de ejemplo de config.ts ("[FRASE CANDIDATA]"). */
export const isProvisionalFrase = (s: string): boolean => /^\[.*\]$/.test(s.trim());

/** Unidades del viewBox por cqw. */
const U = SHIRT_VIEWBOX.width / 100;

export type InkRole = 'tinta' | 'acento';

export interface Shape {
  role: InkRole;
  color: string;
  d: PathCmd[];
}

export interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface ArtworkInput {
  career: Pick<Career, 'id' | 'color' | 'fondo'>;
  fondo: FondoId;
  logo: LogoId;
  fontId: FontId;
  font: TTFont;
  /** letter-spacing base de la tipografía, en em (FONTS[].tracking). */
  tracking?: number;
  frase?: string;
}

export interface Artwork {
  careerId: string;
  fondo: FondoId;
  logo: LogoId;
  fontId: FontId;
  frase: string;
  colors: ShirtColors;
  shapes: Shape[];
  /** Caja exacta de la tinta, en unidades del viewBox de la camiseta. */
  bbox: BBox;
}

/* ------------------------------------------------------------------ */
/* Texto                                                               */
/* ------------------------------------------------------------------ */

interface TextStyle {
  size: number; // unidades del viewBox
  ls: number; // em
}

function glyphRun(font: TTFont, text: string): { gids: number[]; units: number[] } {
  const gids = [...text].map((ch) => font.glyphIndex(ch.codePointAt(0)!));
  // Avance de cada glifo incluido el kerning con el siguiente (unidades de la fuente).
  const units = gids.map((g, i) => font.advance(g) + (i + 1 < gids.length ? font.kerning(g, gids[i + 1]!) : 0));
  return { gids, units };
}

/** Ancho del texto en unidades del viewBox, sin el letter-spacing después del último carácter. */
export function measureText(font: TTFont, text: string, st: TextStyle): number {
  const { units } = glyphRun(font, text);
  if (!units.length) return 0;
  const k = st.size / font.unitsPerEm;
  return units.reduce((a, b) => a + b, 0) * k + st.ls * st.size * (units.length - 1);
}

/** Texto centrado en `cx` con la línea base en `baseline`, como trazos. */
export function textPath(font: TTFont, text: string, st: TextStyle, cx: number, baseline: number): PathCmd[] {
  const { gids, units } = glyphRun(font, text);
  const k = st.size / font.unitsPerEm;
  let x = cx - measureText(font, text, st) / 2;
  const out: PathCmd[] = [];
  gids.forEach((g, i) => {
    const ox = x;
    for (const c of font.glyphPath(g)) out.push(mapCmd(c, (px, py) => [ox + px * k, baseline - py * k]));
    x += units[i]! * k + st.ls * st.size;
  });
  return out;
}

/** Línea base de una línea de texto que empieza en `top`, igual que el modelo de cajas de CSS. */
export function baselineIn(font: TTFont, top: number, size: number, lh: number): number {
  const k = size / font.unitsPerEm;
  const content = (font.ascender - font.descender) * k;
  return top + (size * lh - content) / 2 + font.ascender * k;
}

/** Corte de líneas por palabras (white-space: normal) dentro de `maxWidth`. */
export function wrapText(font: TTFont, text: string, st: TextStyle, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && measureText(font, next, st) > maxWidth) {
      lines.push(cur);
      cur = w;
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

/* ------------------------------------------------------------------ */
/* Formas                                                              */
/* ------------------------------------------------------------------ */

function mapCmd(c: PathCmd, f: (x: number, y: number) => [number, number]): PathCmd {
  switch (c.t) {
    case 'M':
    case 'L': {
      const [x, y] = f(c.x, c.y);
      return { t: c.t, x, y };
    }
    case 'Q': {
      const [x1, y1] = f(c.x1, c.y1);
      const [x, y] = f(c.x, c.y);
      return { t: 'Q', x1, y1, x, y };
    }
    case 'C': {
      const [x1, y1] = f(c.x1, c.y1);
      const [x2, y2] = f(c.x2, c.y2);
      const [x, y] = f(c.x, c.y);
      return { t: 'C', x1, y1, x2, y2, x, y };
    }
    case 'Z':
      return c;
  }
}

/** Aplica una transformación afín (escala + traslación) a un trazado. */
export function transformPath(d: readonly PathCmd[], sx: number, sy: number, tx: number, ty: number): PathCmd[] {
  return d.map((c) => mapCmd(c, (x, y) => [x * sx + tx, y * sy + ty]));
}

export function rectPath(x: number, y: number, w: number, h: number): PathCmd[] {
  return [{ t: 'M', x, y }, { t: 'L', x: x + w, y }, { t: 'L', x: x + w, y: y + h }, { t: 'L', x, y: y + h }, { t: 'Z' }];
}

/** Círculo con 4 cúbicas. `ccw` invierte el sentido (para perforar con la regla nonzero). */
export function circlePath(cx: number, cy: number, r: number, ccw = false): PathCmd[] {
  const k = 0.5522847498 * r;
  const s = ccw ? -1 : 1;
  return [
    { t: 'M', x: cx + r, y: cy },
    { t: 'C', x1: cx + r, y1: cy + s * k, x2: cx + k, y2: cy + s * r, x: cx, y: cy + s * r },
    { t: 'C', x1: cx - k, y1: cy + s * r, x2: cx - r, y2: cy + s * k, x: cx - r, y: cy },
    { t: 'C', x1: cx - r, y1: cy - s * k, x2: cx - k, y2: cy - s * r, x: cx, y: cy - s * r },
    { t: 'C', x1: cx + k, y1: cy - s * r, x2: cx + r, y2: cy - s * k, x: cx + r, y: cy },
    { t: 'Z' },
  ];
}

/** Caja exacta de un trazado (extremos reales de las curvas, no de los puntos de control). */
export function pathBBox(d: readonly PathCmd[], into?: BBox): BBox {
  const b = into ?? { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  const add = (x: number, y: number) => {
    if (x < b.minX) b.minX = x;
    if (x > b.maxX) b.maxX = x;
    if (y < b.minY) b.minY = y;
    if (y > b.maxY) b.maxY = y;
  };
  let px = 0;
  let py = 0;
  let sx = 0;
  let sy = 0;
  for (const c of d) {
    if (c.t === 'Z') {
      px = sx;
      py = sy;
      continue;
    }
    if (c.t === 'M') {
      sx = c.x;
      sy = c.y;
    } else if (c.t === 'Q') {
      for (const [a, p1, p2, axis] of [
        [px, c.x1, c.x, 0],
        [py, c.y1, c.y, 1],
      ] as const) {
        const den = a - 2 * p1 + p2;
        if (den === 0) continue;
        const t = (a - p1) / den;
        if (t > 0 && t < 1) {
          const v = (1 - t) * (1 - t) * a + 2 * (1 - t) * t * p1 + t * t * p2;
          if (axis === 0) add(v, py);
          else add(px, v);
        }
      }
    } else if (c.t === 'C') {
      for (const [a, p1, p2, p3, axis] of [
        [px, c.x1, c.x2, c.x, 0],
        [py, c.y1, c.y2, c.y, 1],
      ] as const) {
        // Raíces de la derivada: A t² + B t + C = 0.
        const A = -a + 3 * p1 - 3 * p2 + p3;
        const B = 2 * (a - 2 * p1 + p2);
        const C = p1 - a;
        const ts: number[] = [];
        if (Math.abs(A) < 1e-12) {
          if (B !== 0) ts.push(-C / B);
        } else {
          const disc = B * B - 4 * A * C;
          if (disc >= 0) {
            const r = Math.sqrt(disc);
            ts.push((-B + r) / (2 * A), (-B - r) / (2 * A));
          }
        }
        for (const t of ts) {
          if (t <= 0 || t >= 1) continue;
          const m = 1 - t;
          const v = m * m * m * a + 3 * m * m * t * p1 + 3 * m * t * t * p2 + t * t * t * p3;
          if (axis === 0) add(v, py);
          else add(px, v);
        }
      }
    }
    add(c.x, c.y);
    px = c.x;
    py = c.y;
  }
  return b;
}

/* ------------------------------------------------------------------ */
/* Logo                                                                */
/* ------------------------------------------------------------------ */

/** Arte del frente: mismo diseño, posición y proporciones que la vista previa. */
export function buildFrontArtwork(input: ArtworkInput): Artwork {
  const { career, fondo, logo, font } = input;
  const tracking = input.tracking ?? 0;
  const frase = input.frase ?? FRASE;
  const colors = shirtColors(career, fondo);
  const sigla = career.id;

  const boxW = LOGO_POSITION.width * U;
  const cx = (LOGO_POSITION.left + LOGO_POSITION.width / 2) * U;
  let y = (LOGO_POSITION.top / 100) * SHIRT_VIEWBOX.height;

  const shapes: Shape[] = [];
  const push = (role: InkRole, d: PathCmd[]) => {
    if (d.length) shapes.push({ role, color: role === 'acento' ? colors.accent : colors.ink, d });
  };
  /** Una línea de texto apilada (bloque con line-height); avanza el cursor. */
  const line = (role: InkRole, text: string, size: number, lh: number, ls = tracking) => {
    const s = size * U;
    push(role, textPath(font, text, { size: s, ls }, cx, baselineIn(font, y, s, lh)));
    y += s * lh;
  };
  const rule = (role: InkRole, w: number, h: number) => {
    push(role, rectPath(cx - w / 2, y, w, h));
    y += h;
  };

  switch (logo) {
    case 'siglas': {
      const L = LOGO_LAYOUT.siglas;
      line('tinta', sigla, L.sigla.size, L.sigla.lh);
      line('acento', '2027', L.year.size, L.year.lh);
      break;
    }
    case 'linea': {
      const L = LOGO_LAYOUT.linea;
      line('tinta', sigla, L.sigla.size, L.sigla.lh);
      y += L.rule.margin * U;
      rule('acento', (boxW * L.rule.widthPct) / 100, L.rule.height * U);
      y += L.rule.margin * U;
      line('tinta', 'PROMO 2027', L.promo.size, L.promo.lh, L.promo.ls);
      break;
    }
    case 'frase': {
      const L = LOGO_LAYOUT.frase;
      const text = frase.toLocaleUpperCase('es');
      const st = { size: L.frase.size * U, ls: L.frase.ls };
      for (const t of wrapText(font, text, st, boxW)) line('acento', t, L.frase.size, L.frase.lh, L.frase.ls);
      y += L.frase.mb * U;
      line('tinta', sigla, L.sigla.size, L.sigla.lh);
      line('tinta', '2027', L.year.size, L.year.lh);
      break;
    }
    case 'insignia': {
      const L = LOGO_LAYOUT.insignia;
      const outer = L.ring.size * U;
      const border = L.ring.border * U;
      const r = outer / 2;
      const cy = y + r;
      push('tinta', [...circlePath(cx, cy, r), ...circlePath(cx, cy, r - border, true)]);
      // Contenido centrado en vertical dentro del aro (flex column, justify-content: center).
      const inner = outer - 2 * border;
      const gap = L.ring.gap * U;
      const ruleH = L.rule.height * U;
      const stack = (L.esen.size * L.esen.lh + L.sigla.size * L.sigla.lh + L.year.size * L.year.lh) * U + ruleH + 3 * gap;
      y = y + border + (inner - stack) / 2;
      line('acento', 'ESEN', L.esen.size, L.esen.lh, L.esen.ls);
      y += gap;
      line('tinta', sigla, L.sigla.size, L.sigla.lh);
      y += gap;
      rule('acento', (inner * L.rule.widthPct) / 100, ruleH);
      y += gap;
      line('tinta', '2027', L.year.size, L.year.lh);
      break;
    }
  }

  const bbox = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const s of shapes) pathBBox(s.d, bbox);
  return { careerId: career.id, fondo, logo, fontId: input.fontId, frase, colors, shapes, bbox };
}

/** Parser de rutas SVG con comandos absolutos M, L, C, Z (las de shirt-geometry). */
export function parseAbsPath(d: string): PathCmd[] {
  const out: PathCmd[] = [];
  const re = /([MLCZ])([^MLCZ]*)/g;
  for (const m of d.matchAll(re)) {
    const n = (m[2] ?? '').trim().split(/[\s,]+/).filter(Boolean).map(Number);
    switch (m[1]) {
      case 'M':
      case 'L':
        for (let i = 0; i + 1 < n.length; i += 2) out.push({ t: i === 0 ? (m[1] as 'M' | 'L') : 'L', x: n[i]!, y: n[i + 1]! });
        break;
      case 'C':
        for (let i = 0; i + 5 < n.length; i += 6)
          out.push({ t: 'C', x1: n[i]!, y1: n[i + 1]!, x2: n[i + 2]!, y2: n[i + 3]!, x: n[i + 4]!, y: n[i + 5]! });
        break;
      case 'Z':
        out.push({ t: 'Z' });
        break;
    }
  }
  return out;
}
