/**
 * Exportación del frente para imprenta (navegador). Se carga con import() solo al descargar:
 * así las fuentes TTF (~600 KB) no pesan en la carga del dashboard.
 */
import { CAREERS, findCareer, findFont, type CareerId, type FondoId, type FontId, type LogoId } from './config';
import { FONT_FILES } from './font-files';
import { buildFrontArtwork, type Artwork } from './artwork';
import { parseTTF, type TTFont } from './ttf';
import { artworkPDF, artworkSVG, fileBase, type PrintOptions } from './vector';

const FONT_URLS = import.meta.glob<string>('./assets/fonts/*.ttf', { query: '?url', import: 'default', eager: true });

const fontCache = new Map<FontId, Promise<TTFont>>();

function loadFont(id: FontId): Promise<TTFont> {
  let p = fontCache.get(id);
  if (!p) {
    const url = FONT_URLS[`./assets/fonts/${FONT_FILES[id]}`];
    if (!url) return Promise.reject(new Error(`Falta el archivo de la tipografía ${id}`));
    p = fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.arrayBuffer();
      })
      .then(parseTTF);
    p.catch(() => fontCache.delete(id)); // que se pueda reintentar
    fontCache.set(id, p);
  }
  return p;
}

export interface Design {
  fondo: FondoId;
  logo: LogoId;
  tipografia: FontId;
}

async function artworkFor(careerId: CareerId, d: Design): Promise<Artwork> {
  const career = findCareer(careerId)!;
  const meta = findFont(d.tipografia)!;
  const font = await loadFont(d.tipografia);
  return buildFrontArtwork({
    career,
    fondo: d.fondo,
    logo: d.logo,
    fontId: d.tipografia,
    font,
    tracking: parseFloat(meta.tracking) || 0,
  });
}

export interface PrintFile {
  blob: Blob;
  filename: string;
}

export async function svgFile(careerId: CareerId, d: Design, o: PrintOptions): Promise<PrintFile> {
  const art = await artworkFor(careerId, d);
  return { blob: new Blob([artworkSVG(art, o)], { type: 'image/svg+xml' }), filename: `${fileBase(careerId)}.svg` };
}

export async function pdfFile(careerIds: readonly CareerId[], d: Design, o: PrintOptions): Promise<PrintFile> {
  const arts = await Promise.all(careerIds.map((id) => artworkFor(id, d)));
  const bytes = artworkPDF(arts, o);
  const filename =
    careerIds.length === CAREERS.length && careerIds.length > 1
      ? `${fileBase(`${careerIds.length}-carreras`)}.pdf`
      : `${fileBase(careerIds.join('-'))}.pdf`;
  return { blob: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), filename };
}
