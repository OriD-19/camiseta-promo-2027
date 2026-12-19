/** Geometría de la camiseta (puro, sin DOM). La usan renderShirt() y la exportación vectorial. */

export const SHIRT_VIEWBOX = { width: 400, height: 390 } as const;

// Rutas copiadas tal cual de reference/prototipo/Shirt.dc.html (solo comandos absolutos M, L, C, Z).
export const BODY_D =
  'M140 26 C162 44 238 44 260 26 L350 58 C360 62 366 70 365 80 L352 142 C350 150 342 154 334 152 L304 144 L306 352 C306 362 298 370 288 370 L112 370 C102 370 94 362 94 352 L96 144 L66 152 C58 154 50 150 48 142 L35 80 C34 70 40 62 50 58 Z';
export const NECK_FRONT_D = 'M140 26 C162 60 238 60 260 26';
export const NECK_BACK_D = 'M140 26 C162 38 238 38 260 26';
export const SEAM_L_D = 'M96 144 C98 116 104 90 116 62';
export const SEAM_R_D = 'M304 144 C302 116 296 90 284 62';

/** Torso a la altura del pecho, de costado a costado (unidades del viewBox). */
export const CHEST = { left: 96, right: 304 } as const;
/** Punto más bajo del cuello delantero (y) y centro de la camiseta (x). */
export const NECK_FRONT_BOTTOM_Y = 0.125 * 26 + 0.375 * 60 + 0.375 * 60 + 0.125 * 26;
export const CENTER_X = SHIRT_VIEWBOX.width / 2;
