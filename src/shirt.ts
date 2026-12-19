import { FRASE, LOGO_POSITION, type Career, type Font, type FondoId, type LogoId } from './config';
import { shirtColors } from './colors';
import { h, svg } from './dom';
import { BODY_D, NECK_BACK_D, NECK_FRONT_D, SEAM_L_D, SEAM_R_D } from './shirt-geometry';
import './styles/shirt.css';

export type Side = 'front' | 'back';

export interface ShirtProps {
  career: Career;
  fondo: FondoId;
  logo: LogoId;
  font: Font;
  side: Side;
  frase?: string;
}

/** Expone LOGO_POSITION como variables CSS globales (--logo-left, --logo-top, --logo-width). */
export function applyLogoPosition(root: HTMLElement = document.documentElement): void {
  root.style.setProperty('--logo-left', `${LOGO_POSITION.left}%`);
  root.style.setProperty('--logo-top', `${LOGO_POSITION.top}%`);
  root.style.setProperty('--logo-width', `${LOGO_POSITION.width}%`);
}
if (typeof document !== 'undefined') applyLogoPosition();

export function shirtLabel(career: Career, side: Side): string {
  return `Camiseta ${career.id}, ${side === 'front' ? 'frente' : 'espalda'}`;
}

function logoContent(logo: LogoId, sigla: string, frase: string): HTMLElement[] {
  switch (logo) {
    case 'siglas':
      return [h('div', { class: 'lg-siglas__sigla' }, sigla), h('div', { class: 'lg-siglas__year' }, '2027')];
    case 'linea':
      return [
        h('div', { class: 'lg-linea__sigla' }, sigla),
        h('div', { class: 'lg-linea__rule' }),
        h('div', { class: 'lg-linea__promo' }, 'PROMO 2027'),
      ];
    case 'frase':
      return [
        h('div', { class: 'lg-frase__frase' }, frase),
        h('div', { class: 'lg-frase__sigla' }, sigla),
        h('div', { class: 'lg-frase__year' }, '2027'),
      ];
    case 'insignia':
      return [
        h(
          'div',
          { class: 'lg-insignia__ring' },
          h('div', { class: 'lg-insignia__esen' }, 'ESEN'),
          h('div', { class: 'lg-insignia__sigla' }, sigla),
          h('div', { class: 'lg-insignia__rule' }),
          h('div', { class: 'lg-insignia__year' }, '2027'),
        ),
      ];
  }
}

/** Dibuja la camiseta dentro de `container` (reemplaza su contenido). */
export function renderShirt(container: HTMLElement, props: ShirtProps): void {
  const { career, fondo, logo, font, side } = props;
  const frase = props.frase ?? FRASE;
  const c = shirtColors(career, fondo);

  const root = h('div', { class: 'shirt' });
  root.style.setProperty('--shirt-ink', c.ink);
  root.style.setProperty('--shirt-accent', c.accent);
  root.style.setProperty('--shirt-ff', font.family);
  root.style.setProperty('--shirt-fw', String(font.weight));
  root.style.setProperty('--shirt-ls', font.tracking);

  const s = svg('svg', { viewBox: '0 0 400 390', role: 'img', 'aria-label': shirtLabel(career, side), class: 'shirt__svg' });
  s.append(
    svg('path', { d: BODY_D, fill: c.fill, stroke: c.stroke, 'stroke-width': 2, 'stroke-linejoin': 'round' }),
    svg('path', { d: side === 'front' ? NECK_FRONT_D : NECK_BACK_D, fill: 'none', stroke: c.stroke, 'stroke-width': 2 }),
    svg('path', { d: SEAM_L_D, fill: 'none', stroke: c.stroke, 'stroke-width': 1.5 }),
    svg('path', { d: SEAM_R_D, fill: 'none', stroke: c.stroke, 'stroke-width': 1.5 }),
  );
  root.append(s);

  if (side === 'front') {
    root.append(h('div', { class: `shirt__logo lg-${logo}`, 'aria-hidden': 'true' }, logoContent(logo, career.id, frase)));
  } else {
    root.append(
      h('div', { class: 'shirt__nape', 'aria-hidden': 'true' }, `${career.id} 2027`),
      h(
        'div',
        { class: 'shirt__back-box', 'aria-hidden': 'true' },
        h('div', { class: 'shirt__back-title' }, `Diseño propio de ${career.id}`),
        h('div', { class: 'shirt__back-sub' }, 'Referencias de cada carrera, misma línea gráfica del frente'),
      ),
    );
  }

  container.replaceChildren(root);
}
