import { describe, expect, it } from 'vitest';
import { FONTS } from '../src/config';
import { pathBBox } from '../src/artwork';
import { parseTTF } from '../src/ttf';
import { loadFont as load } from './files';

describe('parseTTF', () => {
  it.each(FONTS.map((f) => f.id))('lee %s y tiene todos los caracteres que usan los logos', (id) => {
    const font = load(id);
    expect(font.unitsPerEm).toBeGreaterThan(0);
    expect(font.ascender).toBeGreaterThan(0);
    expect(font.descender).toBeLessThan(0);
    for (const ch of 'LENCJIDSN0123456789PROMO[]FRASECANDIT ') {
      const g = font.glyphIndex(ch.codePointAt(0)!);
      expect(g, `glifo de "${ch}"`).toBeGreaterThan(0);
      expect(font.advance(g)).toBeGreaterThan(0);
    }
  });

  it('convierte un glifo a curvas cerradas con la caja esperada', () => {
    const font = load('montserrat');
    const o = font.glyphPath(font.glyphIndex('O'.codePointAt(0)!));
    expect(o[0]?.t).toBe('M');
    expect(o.filter((c) => c.t === 'Z')).toHaveLength(2); // contorno exterior e interior
    expect(o.some((c) => c.t === 'Q')).toBe(true);
    const b = pathBBox(o);
    expect(b.minY).toBeLessThan(10); // apoya en la línea base (con su sobrepaso)
    expect(b.maxY).toBeGreaterThan(600);
    expect(b.maxX - b.minX).toBeGreaterThan(400);
  });

  it('el espacio no tiene contorno', () => {
    const font = load('archivo');
    expect(font.glyphPath(font.glyphIndex(32))).toEqual([]);
  });

  it('lee el kerning de GPOS', () => {
    const font = load('montserrat');
    const g = (c: string) => font.glyphIndex(c.codePointAt(0)!);
    expect(font.kerning(g('A'), g('V'))).toBeLessThan(0);
    expect(font.kerning(g('H'), g('H'))).toBe(0);
  });

  it('rechaza archivos que no son TrueType', () => {
    expect(() => parseTTF(new Uint8Array(64))).toThrow();
  });
});
