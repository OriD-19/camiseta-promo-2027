import type { FontId } from './config';

/**
 * Archivo TTF de cada tipografía, en src/assets/fonts/ (licencia OFL; ver LICENSE.md ahí).
 * Solo se usan para exportar el arte a vectores; la página carga las fuentes de Google Fonts.
 * Si se agrega una tipografía en config.ts, TypeScript exige su archivo acá.
 */
export const FONT_FILES: Record<FontId, string> = {
  montserrat: 'montserrat-800.ttf',
  playfair: 'playfair-800.ttf',
  archivo: 'archivo-black.ttf',
  alfa: 'alfa-slab-one.ttf',
  momo: 'momo-trust-display.ttf',
};
