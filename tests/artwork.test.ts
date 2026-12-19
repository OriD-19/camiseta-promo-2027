import { describe, expect, it } from 'vitest';
import { CAREERS, FONTS, LOGOS, LOGO_POSITION, type FontId } from '../src/config';
import {
  LOGO_LAYOUT,
  buildFrontArtwork,
  circlePath,
  isProvisionalFrase,
  measureText,
  parseAbsPath,
  pathBBox,
  wrapText,
} from '../src/artwork';
import { BODY_D, CHEST } from '../src/shirt-geometry';
import type { TTFont } from '../src/ttf';
import { loadFont, readText } from './files';

const fonts = Object.fromEntries(
  FONTS.map((f) => [f.id, loadFont(f.id)]),
) as Record<FontId, TTFont>;

describe('LOGO_LAYOUT coincide con styles/shirt.css', () => {
  const css = readText('src/styles/shirt.css');
  const rule = (cls: string): string => {
    const m = css.match(new RegExp(`\\.${cls}\\s*\\{([^}]*)\\}`));
    if (!m) throw new Error(`No está .${cls} en shirt.css`);
    return m[1]!;
  };
  const prop = (cls: string, name: string): number | undefined => {
    const m = rule(cls).match(new RegExp(`(?:^|;|\\s)${name}\\s*:\\s*([\\d.]+)`));
    return m ? Number(m[1]) : undefined;
  };

  const texts: [string, { size: number; lh?: number; ls?: number }][] = [
    ['lg-siglas__sigla', LOGO_LAYOUT.siglas.sigla],
    ['lg-siglas__year', LOGO_LAYOUT.siglas.year],
    ['lg-linea__sigla', LOGO_LAYOUT.linea.sigla],
    ['lg-linea__promo', LOGO_LAYOUT.linea.promo],
    ['lg-frase__frase', LOGO_LAYOUT.frase.frase],
    ['lg-frase__sigla', LOGO_LAYOUT.frase.sigla],
    ['lg-frase__year', LOGO_LAYOUT.frase.year],
    ['lg-insignia__esen', LOGO_LAYOUT.insignia.esen],
    ['lg-insignia__sigla', LOGO_LAYOUT.insignia.sigla],
    ['lg-insignia__year', LOGO_LAYOUT.insignia.year],
  ];
  it.each(texts)('.%s', (cls, spec) => {
    expect(prop(cls, 'font-size')).toBe(spec.size);
    // Sin line-height en el CSS se hereda 1.5 de body.
    expect(prop(cls, 'line-height') ?? 1.5).toBe(spec.lh);
    expect(prop(cls, 'letter-spacing') ?? 0).toBe(spec.ls ?? 0);
  });

  it('reglas, márgenes y aro', () => {
    expect(prop('lg-linea__rule', 'width')).toBe(LOGO_LAYOUT.linea.rule.widthPct);
    expect(prop('lg-linea__rule', 'height')).toBe(LOGO_LAYOUT.linea.rule.height);
    expect(rule('lg-linea__rule')).toMatch(new RegExp(`margin:\\s*${LOGO_LAYOUT.linea.rule.margin}cqw 0`));
    expect(prop('lg-frase__frase', 'margin-bottom')).toBe(LOGO_LAYOUT.frase.frase.mb);
    expect(prop('lg-insignia__ring', 'width')).toBe(LOGO_LAYOUT.insignia.ring.size);
    expect(prop('lg-insignia__ring', 'height')).toBe(LOGO_LAYOUT.insignia.ring.size);
    expect(prop('lg-insignia__ring', 'gap')).toBe(LOGO_LAYOUT.insignia.ring.gap);
    expect(rule('lg-insignia__ring')).toMatch(new RegExp(`border:\\s*${LOGO_LAYOUT.insignia.ring.border}cqw solid`));
    expect(prop('lg-insignia__rule', 'width')).toBe(LOGO_LAYOUT.insignia.rule.widthPct);
    expect(prop('lg-insignia__rule', 'height')).toBe(LOGO_LAYOUT.insignia.rule.height);
  });
});

describe('buildFrontArtwork', () => {
  const body = pathBBox(parseAbsPath(BODY_D));
  const cx = (LOGO_POSITION.left + LOGO_POSITION.width / 2) * 4;

  for (const career of CAREERS)
    for (const logo of LOGOS)
      for (const f of FONTS) {
        it(`${career.id} · ${logo.id} · ${f.id}: queda dentro del pecho y centrado`, () => {
          const art = buildFrontArtwork({ career, fondo: 'negro', logo: logo.id, fontId: f.id, font: fonts[f.id] });
          const b = art.bbox;
          expect(art.shapes.length).toBeGreaterThan(0);
          expect(b.minX).toBeGreaterThan(CHEST.left);
          expect(b.maxX).toBeLessThan(CHEST.right);
          expect(b.minY).toBeGreaterThan(body.minY);
          expect(b.maxY).toBeLessThan(body.maxY);
          expect(Math.abs((b.minX + b.maxX) / 2 - cx)).toBeLessThan(2);
          // Arranca cerca del top del logo (25 % del alto) y no se sale de una altura razonable.
          expect(b.minY).toBeGreaterThan(0.25 * 390 - 10);
          expect(b.maxY - b.minY).toBeLessThan(80);
        });
      }

  it('usa los colores de shirtColors() por rol', () => {
    const len = CAREERS[0];
    const art = buildFrontArtwork({ career: len, fondo: 'blanco', logo: 'siglas', fontId: 'archivo', font: fonts.archivo });
    expect(art.colors.fill).toBe('#FFFFFF');
    expect(art.shapes.map((s) => [s.role, s.color])).toEqual([
      ['tinta', art.colors.ink],
      ['acento', len.color],
    ]);
  });

  it('la insignia lleva aro, textos y regla', () => {
    const art = buildFrontArtwork({ career: CAREERS[3], fondo: 'beige', logo: 'insignia', fontId: 'montserrat', font: fonts.montserrat });
    // Aro de 15 cqw = 60 unidades de diámetro.
    expect(art.bbox.maxX - art.bbox.minX).toBeCloseTo(60, 5);
    expect(art.bbox.maxY - art.bbox.minY).toBeCloseTo(60, 5);
    expect(art.shapes.map((s) => s.role)).toEqual(['tinta', 'acento', 'tinta', 'acento', 'tinta']);
  });

  it('la frase se pasa a mayúsculas y se corta en líneas dentro del ancho del logo', () => {
    const art = buildFrontArtwork({
      career: CAREERS[1],
      fondo: 'carrera',
      logo: 'frase',
      fontId: 'playfair',
      font: fonts.playfair,
      frase: 'una frase bastante larga para que tenga que cortarse en varias líneas',
    });
    expect(art.bbox.maxX - art.bbox.minX).toBeLessThanOrEqual(LOGO_POSITION.width * 4 + 0.01);
    expect(art.shapes.filter((s) => s.role === 'acento').length).toBeGreaterThan(1);
  });
});

describe('utilidades de texto y trazos', () => {
  const st = { size: 10, ls: 0.5 };
  it('measureText no cuenta el letter-spacing después del último carácter', () => {
    const one = measureText(fonts.archivo, 'A', st);
    const two = measureText(fonts.archivo, 'AA', st);
    expect(two - 2 * one).toBeCloseTo(st.ls * st.size, 6);
    expect(measureText(fonts.archivo, '', st)).toBe(0);
  });

  it('wrapText corta por palabras', () => {
    const lines = wrapText(fonts.archivo, 'UNO DOS TRES CUATRO', { size: 10, ls: 0 }, measureText(fonts.archivo, 'UNO DOS', { size: 10, ls: 0 }) + 0.1);
    expect(lines).toEqual(['UNO DOS', 'TRES', 'CUATRO']);
  });

  it('pathBBox usa los extremos reales de las curvas', () => {
    expect(pathBBox(circlePath(10, 20, 5))).toEqual({ minX: 5, minY: 15, maxX: 15, maxY: 25 });
    const q = pathBBox([{ t: 'M', x: 0, y: 0 }, { t: 'Q', x1: 5, y1: 10, x: 10, y: 0 }]);
    expect(q.maxY).toBeCloseTo(5, 9); // el control está en 10, pero la curva llega a 5
  });

  it('parseAbsPath lee las rutas de la camiseta', () => {
    const d = parseAbsPath('M140 26 C162 60 238 60 260 26 L10 20 Z');
    expect(d.map((c) => c.t)).toEqual(['M', 'C', 'L', 'Z']);
    expect(pathBBox(parseAbsPath(BODY_D))).toMatchObject({ minX: expect.any(Number) });
  });
});

describe('isProvisionalFrase', () => {
  it('detecta la frase de ejemplo entre corchetes', () => {
    expect(isProvisionalFrase('[FRASE CANDIDATA]')).toBe(true);
    expect(isProvisionalFrase('Juntos hasta el final')).toBe(false);
  });
});
