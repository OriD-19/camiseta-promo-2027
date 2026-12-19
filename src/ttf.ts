/**
 * Lector mínimo de fuentes TrueType (glyf) para convertir texto a curvas sin dependencias.
 * Soporta: cmap 4 y 12, hmtx, glifos simples y compuestos, y kerning de GPOS (PairPos 1 y 2).
 * Puro (sin DOM): recibe los bytes del .ttf.
 */

/** Comandos de trazado en coordenadas absolutas. Q y C llevan los puntos de control antes del final. */
export type PathCmd =
  | { t: 'M'; x: number; y: number }
  | { t: 'L'; x: number; y: number }
  | { t: 'Q'; x1: number; y1: number; x: number; y: number }
  | { t: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { t: 'Z' };

export interface TTFont {
  unitsPerEm: number;
  /** Métricas de hhea (unidades de la fuente, y hacia arriba; descender es negativo). */
  ascender: number;
  descender: number;
  lineGap: number;
  numGlyphs: number;
  glyphIndex(codePoint: number): number;
  advance(gid: number): number;
  /** Ajuste de kerning entre dos glifos (unidades de la fuente; negativo = más juntos). */
  kerning(left: number, right: number): number;
  /** Contorno del glifo en unidades de la fuente, y hacia arriba. */
  glyphPath(gid: number): PathCmd[];
}

interface Table {
  offset: number;
  length: number;
}

export function parseTTF(buffer: ArrayBuffer | Uint8Array): TTFont {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (o: number) => v.getUint16(o);
  const i16 = (o: number) => v.getInt16(o);
  const u32 = (o: number) => v.getUint32(o);

  const sfnt = u32(0);
  if (sfnt !== 0x00010000 && sfnt !== 0x74727565) throw new Error('No es una fuente TrueType (glyf)');

  const tables = new Map<string, Table>();
  const numTables = u16(4);
  for (let i = 0; i < numTables; i++) {
    const r = 12 + i * 16;
    const tag = String.fromCharCode(bytes[r]!, bytes[r + 1]!, bytes[r + 2]!, bytes[r + 3]!);
    tables.set(tag, { offset: u32(r + 8), length: u32(r + 12) });
  }
  const need = (tag: string): number => {
    const t = tables.get(tag);
    if (!t) throw new Error(`Falta la tabla ${tag}`);
    return t.offset;
  };

  const head = need('head');
  const unitsPerEm = u16(head + 18);
  const longLoca = i16(head + 50) === 1;

  const hhea = need('hhea');
  const ascender = i16(hhea + 4);
  const descender = i16(hhea + 6);
  const lineGap = i16(hhea + 8);
  const numHMetrics = u16(hhea + 34);

  const numGlyphs = u16(need('maxp') + 4);
  const hmtx = need('hmtx');
  const loca = need('loca');
  const glyf = need('glyf');

  /* ---------- cmap ---------- */
  const cmap = need('cmap');
  let cmapSub = -1;
  let cmapFormat = 0;
  {
    const n = u16(cmap + 2);
    let best = -1;
    for (let i = 0; i < n; i++) {
      const r = cmap + 4 + i * 8;
      const pid = u16(r);
      const eid = u16(r + 2);
      const off = cmap + u32(r + 4);
      const fmt = u16(off);
      // Preferencia: Unicode completo (formato 12) > BMP (formato 4).
      const score = fmt === 12 && (pid === 0 || (pid === 3 && eid === 10)) ? 2 : fmt === 4 && (pid === 0 || (pid === 3 && eid === 1)) ? 1 : 0;
      if (score > best) {
        best = score;
        cmapSub = off;
        cmapFormat = fmt;
      }
    }
    if (best <= 0) throw new Error('La fuente no tiene un cmap Unicode');
  }

  function glyphIndex(cp: number): number {
    if (cmapFormat === 12) {
      const n = u32(cmapSub + 12);
      for (let i = 0; i < n; i++) {
        const r = cmapSub + 16 + i * 12;
        const start = u32(r);
        const end = u32(r + 4);
        if (cp >= start && cp <= end) return u32(r + 8) + (cp - start);
      }
      return 0;
    }
    if (cp > 0xffff) return 0;
    const segX2 = u16(cmapSub + 6);
    const ends = cmapSub + 14;
    const starts = ends + segX2 + 2;
    const deltas = starts + segX2;
    const ranges = deltas + segX2;
    for (let i = 0; i < segX2; i += 2) {
      if (cp > u16(ends + i)) continue;
      const start = u16(starts + i);
      if (cp < start) return 0;
      const delta = i16(deltas + i);
      const ro = u16(ranges + i);
      if (ro === 0) return (cp + delta) & 0xffff;
      const g = u16(ranges + i + ro + (cp - start) * 2);
      return g === 0 ? 0 : (g + delta) & 0xffff;
    }
    return 0;
  }

  function advance(gid: number): number {
    const i = Math.min(gid, numHMetrics - 1);
    return u16(hmtx + i * 4);
  }

  /* ---------- glyf ---------- */
  const glyphOffset = (gid: number): [number, number] => {
    if (gid < 0 || gid >= numGlyphs) return [0, 0];
    const a = longLoca ? u32(loca + gid * 4) : u16(loca + gid * 2) * 2;
    const b = longLoca ? u32(loca + gid * 4 + 4) : u16(loca + gid * 2 + 2) * 2;
    return [glyf + a, b - a];
  };

  interface Pt {
    x: number;
    y: number;
    on: boolean;
  }

  /** Contornos crudos (puntos on/off) del glifo, ya con las transformaciones de los compuestos. */
  function contours(gid: number, depth = 0): Pt[][] {
    const [o, len] = glyphOffset(gid);
    if (len === 0 || depth > 8) return [];
    const nc = i16(o);
    if (nc >= 0) {
      const endPts: number[] = [];
      for (let i = 0; i < nc; i++) endPts.push(u16(o + 10 + i * 2));
      const nPts = nc ? endPts[nc - 1]! + 1 : 0;
      let p = o + 10 + nc * 2;
      p += 2 + u16(p); // instrucciones
      const flags: number[] = [];
      while (flags.length < nPts) {
        const f = bytes[p++]!;
        flags.push(f);
        if (f & 8) {
          let rep = bytes[p++]!;
          while (rep-- > 0) flags.push(f);
        }
      }
      const xs: number[] = [];
      let x = 0;
      for (const f of flags) {
        if (f & 2) {
          const d = bytes[p++]!;
          x += f & 16 ? d : -d;
        } else if (!(f & 16)) {
          x += i16(p);
          p += 2;
        }
        xs.push(x);
      }
      const ys: number[] = [];
      let y = 0;
      for (const f of flags) {
        if (f & 4) {
          const d = bytes[p++]!;
          y += f & 32 ? d : -d;
        } else if (!(f & 32)) {
          y += i16(p);
          p += 2;
        }
        ys.push(y);
      }
      const out: Pt[][] = [];
      let s = 0;
      for (const e of endPts) {
        const c: Pt[] = [];
        for (let i = s; i <= e; i++) c.push({ x: xs[i]!, y: ys[i]!, on: (flags[i]! & 1) === 1 });
        out.push(c);
        s = e + 1;
      }
      return out;
    }

    // Glifo compuesto.
    const out: Pt[][] = [];
    let p = o + 10;
    for (;;) {
      const flags = u16(p);
      const sub = u16(p + 2);
      p += 4;
      let dx: number;
      let dy: number;
      if (flags & 1) {
        dx = i16(p);
        dy = i16(p + 2);
        p += 4;
      } else {
        dx = v.getInt8(p);
        dy = v.getInt8(p + 1);
        p += 2;
      }
      if (!(flags & 2)) dx = dy = 0; // anclaje por puntos: no se usa en estas fuentes
      const f2 = (q: number) => i16(q) / 16384;
      let a = 1, b = 0, c = 0, d = 1;
      if (flags & 8) {
        a = d = f2(p);
        p += 2;
      } else if (flags & 0x40) {
        a = f2(p);
        d = f2(p + 2);
        p += 4;
      } else if (flags & 0x80) {
        a = f2(p);
        b = f2(p + 2);
        c = f2(p + 4);
        d = f2(p + 6);
        p += 8;
      }
      for (const ct of contours(sub, depth + 1)) {
        out.push(ct.map((q) => ({ x: a * q.x + c * q.y + dx, y: b * q.x + d * q.y + dy, on: q.on })));
      }
      if (!(flags & 0x20)) break;
    }
    return out;
  }

  function glyphPath(gid: number): PathCmd[] {
    const cmds: PathCmd[] = [];
    for (const c of contours(gid)) {
      const n = c.length;
      if (!n) continue;
      // Punto de inicio sobre la curva (o el punto medio entre dos de control).
      let startIdx = c.findIndex((q) => q.on);
      let start: { x: number; y: number };
      if (startIdx === -1) {
        start = { x: (c[0]!.x + c[n - 1]!.x) / 2, y: (c[0]!.y + c[n - 1]!.y) / 2 };
        startIdx = n - 1; // se recorre desde c[0]
      } else {
        start = c[startIdx]!;
      }
      cmds.push({ t: 'M', x: start.x, y: start.y });
      let ctrl: Pt | null = null;
      for (let k = 1; k <= n; k++) {
        const q = c[(startIdx + k) % n]!;
        const atEnd = k === n;
        if (q.on) {
          if (ctrl) cmds.push({ t: 'Q', x1: ctrl.x, y1: ctrl.y, x: q.x, y: q.y });
          else if (!atEnd) cmds.push({ t: 'L', x: q.x, y: q.y });
          ctrl = null;
        } else {
          if (ctrl) {
            const mx = (ctrl.x + q.x) / 2;
            const my = (ctrl.y + q.y) / 2;
            cmds.push({ t: 'Q', x1: ctrl.x, y1: ctrl.y, x: mx, y: my });
          }
          ctrl = q;
        }
      }
      if (ctrl) cmds.push({ t: 'Q', x1: ctrl.x, y1: ctrl.y, x: start.x, y: start.y });
      cmds.push({ t: 'Z' });
    }
    return cmds;
  }

  /* ---------- GPOS: kerning ---------- */
  const kernSubtables: number[] = [];
  const gpos = tables.get('GPOS')?.offset;
  if (gpos !== undefined) {
    const featureList = gpos + u16(gpos + 6);
    const lookupList = gpos + u16(gpos + 8);
    const lookupIdx = new Set<number>();
    const nf = u16(featureList);
    for (let i = 0; i < nf; i++) {
      const r = featureList + 2 + i * 6;
      const tag = String.fromCharCode(bytes[r]!, bytes[r + 1]!, bytes[r + 2]!, bytes[r + 3]!);
      if (tag !== 'kern') continue;
      const feat = featureList + u16(r + 4);
      const cnt = u16(feat + 2);
      for (let j = 0; j < cnt; j++) lookupIdx.add(u16(feat + 4 + j * 2));
    }
    for (const li of [...lookupIdx].sort((a, b) => a - b)) {
      const lk = lookupList + u16(lookupList + 2 + li * 2);
      const type = u16(lk);
      const n = u16(lk + 4);
      for (let j = 0; j < n; j++) {
        let st = lk + u16(lk + 6 + j * 2);
        let stType = type;
        if (type === 9) {
          stType = u16(st + 2);
          st = st + u32(st + 4);
        }
        if (stType === 2) kernSubtables.push(st);
      }
    }
  }

  const coverageIndex = (cov: number, g: number): number => {
    const fmt = u16(cov);
    const n = u16(cov + 2);
    if (fmt === 1) {
      let lo = 0, hi = n - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const x = u16(cov + 4 + mid * 2);
        if (x === g) return mid;
        if (x < g) lo = mid + 1;
        else hi = mid - 1;
      }
      return -1;
    }
    for (let i = 0; i < n; i++) {
      const r = cov + 4 + i * 6;
      if (g >= u16(r) && g <= u16(r + 2)) return u16(r + 4) + g - u16(r);
    }
    return -1;
  };

  const classOf = (cd: number, g: number): number => {
    const fmt = u16(cd);
    if (fmt === 1) {
      const start = u16(cd + 2);
      const n = u16(cd + 4);
      return g >= start && g < start + n ? u16(cd + 6 + (g - start) * 2) : 0;
    }
    const n = u16(cd + 2);
    for (let i = 0; i < n; i++) {
      const r = cd + 4 + i * 6;
      if (g >= u16(r) && g <= u16(r + 2)) return u16(r + 4);
    }
    return 0;
  };

  const bitCount = (x: number) => {
    let c = 0;
    for (; x; x &= x - 1) c++;
    return c;
  };
  /** XAdvance dentro de un ValueRecord, o 0 si el formato no lo incluye. */
  const xAdvance = (rec: number, fmt: number) => (fmt & 4 ? i16(rec + 2 * bitCount(fmt & 3)) : 0);

  const kernCache = new Map<number, number>();
  function kerning(l: number, r: number): number {
    const key = l * 65536 + r;
    const hit = kernCache.get(key);
    if (hit !== undefined) return hit;
    let total = 0;
    for (const st of kernSubtables) {
      const fmt = u16(st);
      const ci = coverageIndex(st + u16(st + 2), l);
      if (ci < 0) continue;
      const vf1 = u16(st + 4);
      const vf2 = u16(st + 6);
      const s1 = 2 * bitCount(vf1);
      const s2 = 2 * bitCount(vf2);
      if (fmt === 1) {
        const ps = st + u16(st + 10 + ci * 2);
        const n = u16(ps);
        const recSize = 2 + s1 + s2;
        let found = false;
        for (let i = 0; i < n; i++) {
          const rec = ps + 2 + i * recSize;
          if (u16(rec) === r) {
            total += xAdvance(rec + 2, vf1);
            found = true;
            break;
          }
        }
        if (found) break;
      } else if (fmt === 2) {
        const c1 = classOf(st + u16(st + 8), l);
        const c2 = classOf(st + u16(st + 10), r);
        const c2Count = u16(st + 14);
        const rec = st + 16 + (c1 * c2Count + c2) * (s1 + s2);
        total += xAdvance(rec, vf1);
        break;
      }
    }
    kernCache.set(key, total);
    return total;
  }

  return { unitsPerEm, ascender, descender, lineGap, numGlyphs, glyphIndex, advance, kerning, glyphPath };
}
