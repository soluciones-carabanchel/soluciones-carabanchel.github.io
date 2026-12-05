// Geometría de la caja con divisores: la caja simple con pestañas (../geometria.js),
// siempre abierta, más unos divisores repartidos como se quiera sobre una cuadrícula.
// Todas las medidas en milímetros. Ancho en X, fondo en Y, alto en Z.
//
// Reparto (cfg.rejilla): una cuadrícula sobre el hueco interior y los tramos de esa
// cuadrícula que llevan divisor (ver rejilla.js). En la planta, arriba es la trasera y
// abajo el frente; las columnas van de izquierda a derecha.
// Cada línea seguida de tramos es un divisor (una pieza). Sus encuentros:
// - Cruce (X): media madera. Los divisores horizontales de la planta llevan la ranura
//   desde arriba y los verticales desde abajo; cada ranura llega a la mitad del alto.
// - En T: el que acaba se para en la cara del que sigue y entra en él con una lengüeta, por
//   un agujero (corte interior) del que sigue.
// - Esquina en L: los dos llegan a la esquina con pestañas alternas, como las de la caja.
// - Extremo suelto: acaba en la línea. Solo aguanta si el divisor va encajado o pegado.
// Contra las paredes:
// - 'sueltos': los divisores se paran a HOLGURA de la pared y se pueden sacar.
// - 'encajados': atraviesan la pared con una lengüeta, por un agujero de la pared.
//   Con cfg.fondoEncajado, además, cada tramo (de línea a línea de la cuadrícula) lleva
//   abajo una lengüeta que atraviesa el fondo por un agujero y queda a ras por debajo.
//
// Los divisores pueden ser de otro material que la caja: cfg.grosorDivisores (si no se da,
// el de la caja). Ranuras, agujeros y reparto usan ese grosor; las lengüetas que entran en
// la pared miden lo que la pared.

import { piezasCaja, ensamblarCaja, compensarKerf, tramos } from '../geometria.js';
import { tramosDe, divisoresDe, rejillaIgual } from './rejilla.js';

export const HOLGURA = 0.5; // por extremo, divisores sueltos contra la pared

/** Grosor de los divisores: el suyo si se ha elegido otro material, si no el de la caja. */
export const grosorDivisores = (cfg) => (cfg.grosorDivisores > 0 ? cfg.grosorDivisores : cfg.grosor);

/** Pestaña de los divisores (esquinas en L y lengüetas): la suya si son de otro material, si no la de la caja. */
export const pestanaDivisores = (cfg) => (cfg.pestanaDivisores > 0 ? cfg.pestanaDivisores : cfg.pestana);

/** Medidas útiles: hueco interior, alto de los divisores y posición de cada línea de la cuadrícula. */
export function medidasRejilla(cfg) {
  const t = cfg.grosor;
  const rj = cfg.rejilla ?? rejillaIgual(3, 2);
  const interior = { ancho: cfg.ancho - 2 * t, fondo: cfg.fondo - 2 * t, alto: cfg.alto - t };
  // El alto de los divisores sale del rebaje o, si se ha escrito, es ese (sin pasar del borde).
  const altoDivisor = cfg.modoAlto === 'alto' && cfg.altoDivisor > 0
    ? Math.min(cfg.altoDivisor, interior.alto)
    : interior.alto - Math.max(0, cfg.rebaje || 0);
  // Ejes de las líneas en coordenadas de la caja. En Y se da la vuelta: la fila 0 es la trasera.
  const X = rj.xs.map((f) => t + f * interior.ancho);
  const Y = rj.ys.map((f) => t + (1 - f) * interior.fondo);
  return { interior, altoDivisor, X, Y, rj };
}

/** Espiga: alto y altura de arranque (desde la base del divisor). */
/** Lengüeta de los divisores de esta caja: { a, b } a lo alto del divisor (para la prueba). */
export const espigaDe = (cfg) => espiga(medidasRejilla(cfg).altoDivisor, grosorDivisores(cfg), pestanaDivisores(cfg));

function espiga(hd, td, pestana) {
  const alto = Math.max(Math.min(hd - 2 * td, 2 * pestana, hd * 0.5), Math.min(hd, 2 * td));
  return { a: (hd - alto) / 2, b: (hd + alto) / 2 };
}

/** Tramos de pestaña de una esquina en L: 'A' tiene material en los pares, 'B' en los impares. */
function dedos(hd, pestana, tipo) {
  const n = tramos(hd, pestana);
  const s = hd / n;
  const out = [];
  for (let i = 0; i < n; i++) if ((i % 2 === 0) === (tipo === 'A')) out.push({ a: i * s, b: (i + 1) * s });
  return out;
}

/**
 * Contorno de un divisor, antihorario, en su propio plano (x a lo largo, y hacia arriba).
 * El cuerpo va de x = s0 a x = s1 y de y = 0 a y = hd.
 * ranuras: [{ s, ancho, desde: 'arriba'|'abajo' }] (s: cara de menor x), de hd/2 de hondo.
 * izq, der: salientes de cada extremo [{ a, b, largo }] (lengüetas o pestañas), de y = a a y = b.
 * patas: lengüetas hacia abajo [{ s, ancho, largo }] (s: lado de menor x), para encajar en el fondo.
 */
function contornoDivisor(s0, s1, hd, ranuras, izq, der, patas = []) {
  const m = hd / 2;
  const abajo = [
    ...ranuras.filter((r) => r.desde === 'abajo').map((r) => ({ ...r, y: m })),
    ...patas.map((r) => ({ ...r, y: -r.largo })),
  ].sort((p, q) => p.s - q.s);
  const arriba = ranuras.filter((r) => r.desde === 'arriba').sort((p, q) => q.s - p.s);
  const pts = [[s0, 0]];
  for (const r of abajo) pts.push([r.s, 0], [r.s, r.y], [r.s + r.ancho, r.y], [r.s + r.ancho, 0]);
  pts.push([s1, 0]);
  for (const p of [...der].sort((u, v) => u.a - v.a)) pts.push([s1, p.a], [s1 + p.largo, p.a], [s1 + p.largo, p.b], [s1, p.b]);
  pts.push([s1, hd]);
  for (const r of arriba) pts.push([r.s + r.ancho, hd], [r.s + r.ancho, m], [r.s, m], [r.s, hd]);
  pts.push([s0, hd]);
  for (const p of [...izq].sort((u, v) => v.a - u.a)) pts.push([s0, p.b], [s0 - p.largo, p.b], [s0 - p.largo, p.a], [s0, p.a]);
  return limpiar(pts);
}

/** Quita puntos repetidos y los que quedan en medio de una recta. */
function limpiar(pts) {
  const eps = 1e-9;
  let r = pts.filter((p, i) => {
    const q = pts[(i + pts.length - 1) % pts.length];
    return Math.abs(p[0] - q[0]) > eps || Math.abs(p[1] - q[1]) > eps;
  });
  for (let cambio = true; cambio && r.length > 3;) {
    cambio = false;
    for (let i = 0; i < r.length; i++) {
      const a = r[(i + r.length - 1) % r.length], b = r[i], c = r[(i + 1) % r.length];
      if (Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) < eps) { r.splice(i, 1); cambio = true; break; }
    }
  }
  return r;
}

/** Holgura de más por lado en los agujeros de las lengüetas, de serie (mm). */
export const HOLGURA_ESPIGAS = 0.2;

/**
 * Agujero rectangular (x, y esquina de menor coordenada), encogido k/2 por lado por el kerf y
 * agrandado h por lado de holgura: con muchas lengüetas, si van justas la rejilla no entra.
 */
const agujero = (x, y, w, h, k = 0, holgura = 0) => {
  const o = k / 2 - holgura;
  return [[x + o, y + o], [x + w - o, y + o], [x + w - o, y + h - o], [x + o, y + h - o]];
};

/**
 * Los divisores con todo lo necesario para cortarlos y colocarlos.
 * Devuelve { divisores: [{ nombre, dir, centro, offset, base, w, h, contorno (sin kerf), agujeros }],
 *   paredes: { 'Frente': [agujeros], ... }, fondo: [[x, y, w, h]], hd, td, sueltos }.
 * base: lo que asoman las lengüetas del fondo por debajo (0 si no hay); el contorno ya va
 * subido esa medida, para que la pieza empiece en y = 0.
 */
function calcular(cfg) {
  const t = cfg.grosor;
  const td = grosorDivisores(cfg);
  const enc = cfg.montaje === 'encajados';
  const M = medidasRejilla(cfg);
  const { X, Y, rj } = M;
  const hd = M.altoDivisor;
  const pd = pestanaDivisores(cfg);
  const esp = espiga(hd, td, pd);
  const D = new Set(tramosDe(rj));
  const nc = rj.xs.length - 1, nf = rj.ys.length - 1;
  const hay = (s) => D.has(s);
  const paredes = { 'Frente': [], 'Trasera': [], 'Lateral izq.': [], 'Lateral der.': [] };
  const fondo = [];
  const conFondo = enc && cfg.fondoEncajado;
  let sueltos = 0;

  // Qué tramos llegan al vértice (i, j) de la cuadrícula: arriba, abajo, izquierda, derecha.
  const vertice = (i, j) => ({
    ar: hay(`v,${i},${j - 1}`), ab: hay(`v,${i},${j}`), iz: hay(`h,${i - 1},${j}`), de: hay(`h,${i},${j}`),
  });

  const divisores = divisoresDe(rj).map((d, n) => {
    const ranuras = [], agujeros = [];
    // Eje del divisor y sus dos extremos en coordenadas de la caja (s crece con X o con Y).
    // Horizontal de la planta: a lo largo de X, de la columna ja a la jb.
    // Vertical de la planta: a lo largo de Y; la fila jb (más al frente) es la s pequeña.
    const horiz = d.dir === 'h';
    const centro = horiz ? Y[d.k] : X[d.k];
    const extremos = horiz
      ? [{ s: X[d.ja], i: d.ja, j: d.k, lado: -1 }, { s: X[d.jb], i: d.jb, j: d.k, lado: 1 }]
      : [{ s: Y[d.jb], i: d.k, j: d.jb, lado: -1 }, { s: Y[d.ja], i: d.k, j: d.ja, lado: 1 }];
    const maxPared = horiz ? cfg.ancho - t : cfg.fondo - t;
    const salientes = { [-1]: [], [1]: [] };
    const cuerpo = {};
    for (const e of extremos) {
      const enPared = horiz ? e.i === 0 || e.i === nc : e.j === 0 || e.j === nf;
      if (enPared) {
        const cara = e.lado < 0 ? t : maxPared;
        if (enc) {
          cuerpo[e.lado] = cara;
          salientes[e.lado].push({ ...esp, largo: t });
          const pared = horiz ? (e.i === 0 ? 'Lateral izq.' : 'Lateral der.') : (e.j === nf ? 'Frente' : 'Trasera');
          paredes[pared].push({ x: centro - td / 2, ancho: td, ...esp });
        } else cuerpo[e.lado] = cara - e.lado * HOLGURA;
        continue;
      }
      const v = vertice(e.i, e.j);
      const p1 = horiz ? v.ar : v.iz, p2 = horiz ? v.ab : v.de; // perpendiculares que llegan aquí
      if (p1 && p2) { // T: se para en la cara del que sigue y entra en él con una lengüeta
        cuerpo[e.lado] = e.s - e.lado * td / 2;
        salientes[e.lado].push({ ...esp, largo: td });
      } else if (p1 || p2) { // esquina en L: pestañas alternas hasta la esquina de fuera
        cuerpo[e.lado] = e.s - e.lado * td / 2;
        for (const f of dedos(hd, pd, horiz ? 'B' : 'A')) salientes[e.lado].push({ ...f, largo: td });
      } else { // extremo suelto
        cuerpo[e.lado] = e.s;
        sueltos++;
      }
    }
    // A lo largo del divisor: cruces (ranura) y T de otro que acaba en él (agujero).
    for (let q = d.ja + 1; q < d.jb; q++) {
      const [i, j] = horiz ? [q, d.k] : [d.k, q];
      const s = horiz ? X[q] : Y[q];
      const v = vertice(i, j);
      const p1 = horiz ? v.ar : v.iz, p2 = horiz ? v.ab : v.de;
      if (p1 && p2) ranuras.push({ s: s - td / 2, ancho: td, desde: horiz ? 'arriba' : 'abajo' });
      else if (p1 || p2) agujeros.push({ s: s - td / 2, ancho: td, ...esp });
    }
    // Lengüetas del fondo: una en medio de cada tramo, lejos de las ranuras de los cruces.
    const patas = [];
    if (conFondo) {
      for (let q = d.ja; q < d.jb; q++) {
        const [u, w] = horiz ? [X[q], X[q + 1]] : [Y[q + 1], Y[q]];
        const ancho = Math.min(Math.max(2 * td, pd), (w - u - td) / 2);
        if (!(ancho > 0)) continue;
        const s = (u + w) / 2 - ancho / 2;
        patas.push({ s, ancho, largo: t });
        fondo.push(horiz ? [s, centro - td / 2, ancho, td] : [centro - td / 2, s, td, ancho]);
      }
    }
    const base = patas.length ? t : 0;
    const s0 = cuerpo[-1], s1 = cuerpo[1];
    const izq = salientes[-1], der = salientes[1];
    const offset = s0 - Math.max(0, ...izq.map((p) => p.largo));
    const fin = s1 + Math.max(0, ...der.map((p) => p.largo));
    return {
      nombre: `Divisor ${n + 1}`, dir: d.dir, centro, offset, base,
      w: fin - offset, h: hd + base,
      // ranuras arriba (horizontales de la planta): texto abajo; ranuras abajo: texto arriba
      posTexto: horiz ? 'bi' : 'ai',
      contorno: contornoDivisor(s0, s1, hd, ranuras, izq, der, patas).map(([x, y]) => [x - offset, y + base]),
      agujeros: agujeros.map((a) => ({ ...a, s: a.s - offset, a: a.a + base, b: a.b + base })),
    };
  });
  return { divisores, paredes, fondo, hd, td, sueltos };
}

/** Agujeros de las paredes y del fondo en las piezas de la caja (en el fondo, x = X e y = Y). */
function conAgujeros(piezas, paredes, fondo, t, k, h = 0) {
  return piezas.map((p) => {
    const ag = p.nombre === 'Fondo'
      ? fondo.map(([x, y, w, ha]) => agujero(x, y, w, ha, k, h))
      : (paredes[p.nombre] ?? []).map((a) => agujero(a.x, t + a.a, a.ancho, a.b - a.a, k, h));
    return ag.length ? { ...p, agujeros: ag } : p;
  });
}

/**
 * Piezas planas para el plano: las de la caja (con agujeros si los divisores van encajados)
 * y los divisores. Cada pieza: { nombre, w, h, contorno, agujeros?, divisor? }.
 */
export function piezasConDivisores(cfg) {
  const t = cfg.grosor;
  const k = cfg.kerf ?? 0;
  const c = { ...cfg, tapa: false };
  const { divisores, paredes, fondo } = calcular(c);
  // En frente y trasera la x de la pieza es la X de la caja; en los laterales, la Y.
  // En todas, el suelo de la pieza es y = 0 y el divisor arranca en y = t (sobre el fondo).
  const h = cfg.holguraEspigas ?? HOLGURA_ESPIGAS;
  const caja = conAgujeros(piezasCaja(c), paredes, fondo, t, k, h);
  const kd = cfg.kerfDivisores ?? k; // los divisores de otro material tienen su propio kerf
  const piezas = divisores.map((d) => ({
    nombre: d.nombre, w: d.w, h: d.h, posTexto: d.posTexto, divisor: true,
    contorno: compensarKerf(d.contorno, kd),
    agujeros: d.agujeros.map((a) => agujero(a.s, a.a, a.ancho, a.b - a.a, kd, h)),
  }));
  return [...caja, ...piezas];
}

/** Piezas colocadas en el espacio, sin kerf, para el visor 3D. */
export function ensamblarConDivisores(cfg) {
  const t = cfg.grosor;
  const c = { ...cfg, tapa: false, kerf: 0 };
  const { divisores, paredes, fondo, td } = calcular(c);
  const caja = conAgujeros(ensamblarCaja(c), paredes, fondo, t, 0);
  const piezas = divisores.map((d) => ({
    nombre: d.nombre,
    contorno: d.contorno,
    agujeros: d.agujeros.map((a) => agujero(a.s, a.a, a.ancho, a.b - a.a)),
    grosor: td,
    divisor: true,
    // En el despiece la rejilla se queda entera, en su sitio: se abren las paredes y baja el fondo.
    despiece: [0, 0, 0],
    colocacion: d.dir === 'h'
      // u = X, v = Z: el grosor crece hacia -Y, así que el origen va en la cara de mayor Y
      ? { origen: [d.offset, d.centro + td / 2, t - d.base], u: [1, 0, 0], v: [0, 0, 1] }
      // u = Y, v = Z: el grosor crece hacia +X
      : { origen: [d.centro - td / 2, d.offset, t - d.base], u: [0, 1, 0], v: [0, 0, 1] },
  }));
  return [...caja, ...piezas];
}

/** Datos para avisos y resumen: número de divisores, extremos sueltos, alto y grosor. */
export function resumenDivisores(cfg) {
  const { divisores, sueltos, hd, td } = calcular({ ...cfg, tapa: false });
  return { n: divisores.length, sueltos, hd, td };
}
