import { readFileSync } from 'node:fs';
import { FONT_FILES } from '../src/font-files';
import type { FontId } from '../src/config';
import { parseTTF, type TTFont } from '../src/ttf';

/** Lee un archivo relativo a la raíz del repo. */
export const readBytes = (path: string): Uint8Array => readFileSync(new URL(`../${path}`, import.meta.url));
export const readText = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
export const loadFont = (id: FontId): TTFont => parseTTF(readBytes(`src/assets/fonts/${FONT_FILES[id]}`));
