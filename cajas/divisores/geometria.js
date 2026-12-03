// Geometría de la caja con divisores: la caja simple con pestañas (../geometria.js)
// más una rejilla de divisores que se cruzan a media madera.
// Todas las medidas en milímetros. Ancho en X, fondo en Y, alto en Z.
//
// La rejilla reparte el hueco interior en filas × columnas compartimentos iguales.
// - Divisores «largos»: van a lo ancho (paralelos al frente); separan filas.
//   Llevan las ranuras desde arriba.
// - Divisores «cortos»: van a lo fondo (paralelos a los laterales); separan columnas.
//   Llevan las ranuras desde abajo.
// Cada ranura llega a la mitad del alto del divisor, así los dos encajan enrasados.
//
// Montaje:
// - 'sueltos': la rejilla se mete en la caja ya montada y se puede sacar. Lleva una
//   holgura en cada extremo para que entre sin forzar.
// - 'encajados': los divisores atraviesan las paredes con una espiga en cada extremo,
//   que entra en un agujero (corte interior) de la pared. Quedan fijos.
//
// Los divisores pueden ser de otro material que la caja: cfg.grosorDivisores (si no se da,
// el de la caja). Ranuras, agujeros y reparto usan ese grosor; las espigas miden lo que la pared.

import { piezasCaja, ensamblarCaja, compensarKerf } from '../geometria.js';

export const HOLGURA = 0.5; // por extremo, divisores sueltos

/** Medidas útiles que salen de la configuración. */
export function medidasRejilla(cfg) {
  const { ancho, fondo, alto, grosor: t, tapa = true, filas = 2, columnas = 3 } = cfg;
  const td = grosorDivisores(cfg);
  const interior = { ancho: ancho - 2 * t, fondo: fondo - 2 * t, alto: alto - (tapa ? 2 : 1) * t };
  const altoMax = interior.alto - (cfg.montaje === 'sueltos' && tapa ? HOLGURA : 0);
  // Rebaje: cuánto quedan los divisores por debajo del borde (0 = toda la altura).
  const altoDivisor = altoMax - Math.max(0, cfg.rebaje || 0);
  // Posición (cara de menor coordenada) de cada divisor, medida desde el exterior de la caja.
  const reparto = (hueco, n) => {
    const celda = (hueco - (n - 1) * td) / n;
    return { celda, pos: Array.from({ length: n - 1 }, (_, i) => t + (i + 1) * celda + i * td) };
  };
  const enX = reparto(interior.ancho, columnas); // divisores cortos (a lo fondo), en x
  const enY = reparto(interior.fondo, filas); // divisores largos (a lo ancho), en y
  return { interior, altoDivisor, altoMax, celdaAncho: enX.celda, celdaFondo: enY.celda, xs: enX.pos, ys: enY.pos };
}

/** Grosor de los divisores: el suyo si se ha elegido otro material, si no el de la caja. */
export const grosorDivisores = (cfg) => (cfg.grosorDivisores > 0 ? cfg.grosorDivisores : cfg.grosor);

/** Espiga de los divisores encajados: alto y altura de arranque (desde la base del divisor). */
function espiga(hd, t, pestana) {
  const alto = Math.max(Math.min(hd - 2 * t, 2 * pestana, hd * 0.5), Math.min(hd, 2 * t));
  return { a: (hd - alto) / 2, b: (hd + alto) / 2 };
}

/**
 * Contorno de un divisor de largo L (sin espigas) y alto hd, antihorario.
 * ranuras: posiciones (desde el inicio de L) de la cara de cada ranura, de ancho t (el grosor
 * del divisor que cruza). desde: 'arriba' o 'abajo'.
 * esp: null o { a, b, largo } para añadir espigas a cada lado (largo: el grosor de la pared).
 */
function contornoDivisor(L, hd, t, ranuras, desde, esp) {
  const m = hd / 2;
  const x0 = esp ? esp.largo : 0; // con espigas, la pieza empieza en la punta de la espiga izquierda
  const r = [...ranuras].sort((p, q) => p - q).map((s) => s + x0);
  const pts = [];
  // borde de abajo, de izquierda a derecha
  pts.push([x0, 0]);
  if (desde === 'abajo') for (const s of r) pts.push([s, 0], [s, m], [s + t, m], [s + t, 0]);
  pts.push([x0 + L, 0]);
  if (esp) pts.push([x0 + L, esp.a], [x0 + L + x0, esp.a], [x0 + L + x0, esp.b], [x0 + L, esp.b]);
  pts.push([x0 + L, hd]);
  // borde de arriba, de derecha a izquierda
  if (desde === 'arriba') for (const s of [...r].reverse()) pts.push([s + t, hd], [s + t, m], [s, m], [s, hd]);
  pts.push([x0, hd]);
  if (esp) pts.push([x0, esp.b], [0, esp.b], [0, esp.a], [x0, esp.a]);
  return pts;
}

/** Agujero rectangular, encogido k/2 por cada lado para compensar el kerf. */
const agujero = (x, y, w, h, k = 0) => {
  const o = k / 2;
  return [[x + o, y + o], [x + w - o, y + o], [x + w - o, y + h - o], [x + o, y + h - o]];
};

/**
 * Piezas planas: las de la caja (con agujeros si los divisores van encajados) y los divisores.
 * Cada pieza: { nombre, w, h, contorno, agujeros?, divisor? }.
 * cfg: lo de la caja simple + { filas, columnas, rebaje, montaje: 'sueltos'|'encajados' }
 */
export function piezasConDivisores(cfg) {
  const t = cfg.grosor;
  const td = grosorDivisores(cfg);
  const k = cfg.kerf ?? 0;
  const g = cfg.montaje === 'encajados' ? 0 : HOLGURA;
  const M = medidasRejilla(cfg);
  const hd = M.altoDivisor;
  const esp = cfg.montaje === 'encajados' ? { ...espiga(hd, td, cfg.pestana), largo: t } : null;

  const caja = piezasCaja(cfg);
  if (esp) {
    // En frente y trasera la x de la pieza es la X de la caja; en los laterales, la Y.
    // En todas, el suelo de la pieza es y = 0 y el divisor arranca en y = t (sobre el fondo).
    const agujeros = (posiciones) => posiciones.map((p) => agujero(p, t + esp.a, td, esp.b - esp.a, k));
    for (const p of caja) {
      if (p.nombre === 'Frente' || p.nombre === 'Trasera') p.agujeros = agujeros(M.xs);
      if (p.nombre.startsWith('Lateral')) p.agujeros = agujeros(M.ys);
    }
  }

  const divisores = [];
  // Largos (a lo ancho): de lateral a lateral. Ranuras desde arriba donde cruzan los cortos.
  const Llargo = esp ? M.interior.ancho : M.interior.ancho - 2 * g;
  const inicioLargo = esp ? t : t + g; // x donde empieza el cuerpo del divisor
  M.ys.forEach((y, i) => divisores.push({
    nombre: `Divisor largo ${i + 1}`, tipo: 'largo', y, posTexto: 'bc', // ranuras arriba: texto abajo
    w: Llargo + (esp ? 2 * t : 0), h: hd,
    contorno: compensarKerf(contornoDivisor(Llargo, hd, td, M.xs.map((x) => x - inicioLargo), 'arriba', esp), k),
  }));
  // Cortos (a lo fondo): de frente a trasera. Ranuras desde abajo donde cruzan los largos.
  const Lcorto = esp ? M.interior.fondo : M.interior.fondo - 2 * g;
  const inicioCorto = esp ? t : t + g;
  M.xs.forEach((x, i) => divisores.push({
    nombre: `Divisor corto ${i + 1}`, tipo: 'corto', x, posTexto: 'ac', // ranuras abajo: texto arriba
    w: Lcorto + (esp ? 2 * t : 0), h: hd,
    contorno: compensarKerf(contornoDivisor(Lcorto, hd, td, M.ys.map((y) => y - inicioCorto), 'abajo', esp), k),
  }));
  return [...caja, ...divisores.map((d) => ({ ...d, divisor: true }))];
}

/** Piezas colocadas en el espacio, sin kerf, para el visor 3D. */
export function ensamblarConDivisores(cfg) {
  const t = cfg.grosor;
  const td = grosorDivisores(cfg);
  const c = { ...cfg, kerf: 0 };
  const caja = ensamblarCaja(c);
  const planas = piezasConDivisores(c);
  const porNombre = Object.fromEntries(planas.map((p) => [p.nombre, p]));
  for (const p of caja) p.agujeros = porNombre[p.nombre]?.agujeros;
  const enc = cfg.montaje === 'encajados';
  const g = enc ? 0 : HOLGURA;
  const xIni = enc ? 0 : t + g; // donde cae el x = 0 de la pieza
  const divisores = planas.filter((p) => p.divisor).map((p) => ({
    nombre: p.nombre,
    contorno: p.contorno,
    grosor: td,
    divisor: true,
    colocacion: p.tipo === 'largo'
      // u = X, v = Z: el grosor crece hacia -Y, así que el origen va en la cara de mayor y
      ? { origen: [xIni, p.y + td, t], u: [1, 0, 0], v: [0, 0, 1] }
      // u = Y, v = Z: el grosor crece hacia +X
      : { origen: [p.x, xIni, t], u: [0, 1, 0], v: [0, 0, 1] },
  }));
  return [...caja, ...divisores];
}
