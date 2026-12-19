# Fuentes para exportar el arte

Copias estáticas (TTF) de Google Fonts. Solo se usan para convertir el texto del logo a curvas al exportar SVG/PDF (`src/print.ts`). La página las sigue cargando desde Google Fonts.

| Archivo | Familia | Peso |
| --- | --- | --- |
| `montserrat-800.ttf` | Montserrat | 800 |
| `playfair-800.ttf` | Playfair Display | 800 |
| `archivo-black.ttf` | Archivo Black | 400 |
| `alfa-slab-one.ttf` | Alfa Slab One | 400 |
| `momo-trust-display.ttf` | Momo Trust Display | 400 |

Todas se distribuyen con la **SIL Open Font License 1.1** (https://openfontlicense.org), que permite incluirlas en este proyecto. El texto de la licencia y los créditos de cada familia están en https://fonts.google.com, en la página de cada fuente.

Para cambiar una tipografía, bajá su TTF estático (no variable) y registralo en `src/font-files.ts`.
