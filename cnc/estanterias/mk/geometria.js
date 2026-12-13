// Estantería MK: estantería simple de tablero, con baldas sin divisiones.
// Réplica del diseño de Grasshopper del FabLab (almacenaje de maquetas, 1930 × 800 × 600).
//
// Medidas en mm. Ejes del mueble: X a lo ancho (0 = lateral izquierdo), Y hacia el fondo
// (0 = frente) y Z hacia arriba.
//
// Piezas y uniones:
//   - Laterales con techo y suelo: unión de dedos en la esquina. El fondo se reparte en
//     2·N − 1 tramos (N = nº de pestañas): techo y suelo llevan N lengüetas (tramos impares)
//     y los laterales N − 1 (tramos pares).
//   - Baldas con laterales: lengüetas en los tramos pares que atraviesan mortajas del lateral.
//   - Rebaje trasero (cajeado de «pocket» de profundidad) en laterales, techo y suelo, donde
//     va la trasera; en los laterales, más ancho donde entran los refuerzos traseros.
//   - Refuerzos traseros: abajo, arriba y bajo cada balda.
//   - Trasera de chopo de 5 mm: se corta y se monta al final, en el rebaje.
//
// Holgura (h) a cada lado, como en el resto de las apps: las mortajas y las muescas crecen
// y las lengüetas de las baldas se estrechan.

import { rect, invertir, unir, dogbones, caja, area } from '../../ortogonal.js';

export const PARAMETROS = {
  alto: 1930, ancho: 800, fondo: 600, grosor: 15,
  huecos: 5, modo: 'iguales', alturas: [],
  rebajeFondo: 8.25, rebajeFrontal: 20, altoRefuerzo: 80,
  pestanas: 4, pocket: 8, fresa: 6, holgura: 0.25,
  esquina: 'dog', hacia: 'fondo', trasera: 5,
};

/** Alturas libres de cada hueco, de abajo arriba; la última es lo que queda. */
export function huecos(cfg) {
  const { alto: A, grosor: e, huecos: n } = cfg;
  const libre = A - 2 * e - (n - 1) * e;
  if (cfg.modo === 'mano') {
    const hs = [];
    for (let i = 0; i < n - 1; i++) hs.push(Number(cfg.alturas[i]) || libre / n);
    hs.push(libre - hs.reduce((s, v) => s + v, 0));
    return hs;
  }
  return Array.from({ length: n }, () => libre / n);
}

/** Z de la cara de abajo de cada balda. */
export function zBaldas(cfg) {
  const hs = huecos(cfg);
  const z = [];
  let acc = cfg.grosor;
  for (let i = 0; i < hs.length - 1; i++) { acc += hs[i]; z.push(acc); acc += cfg.grosor; }
  return z;
}

/** Tramos del fondo: [[y0, y1], ...] desde el frente. */
export const tramos = ({ fondo: F, pestanas: N }) => {
  const s = F / (2 * N - 1);
  return Array.from({ length: 2 * N - 1 }, (_, k) => [k * s, (k + 1) * s]);
};

/** Refuerzos traseros: [{ z0, z1 }]: abajo, uno bajo cada balda y arriba. */
export function refuerzos(cfg) {
  const { alto: A, grosor: e, altoRefuerzo: hr } = cfg;
  return [{ z0: e, z1: e + hr }, ...zBaldas(cfg).map((z) => ({ z0: z - hr, z1: z })), { z0: A - e - hr, z1: A - e }];
}

// --- Piezas, cada una dibujada como se ve desde la cara que se mecaniza (y hacia arriba) --

/** Lateral izquierdo visto desde dentro: x = fondo (0 = frente), y = altura. */
function lateral(cfg) {
  const { alto: A, fondo: F, grosor: e, holgura: h, rebajeFondo: rf, pocket: p, fresa: D } = cfg;
  const tr = tramos(cfg);
  // perímetro: cuerpo entre e y A − e, lengüetas arriba y abajo en los tramos pares
  const c = [];
  // borde de abajo, de izquierda a derecha
  tr.forEach(([a, b], k) => { const y = k % 2 ? 0 : e; c.push([a, y], [b, y]); });
  // borde de arriba, de derecha a izquierda
  [...tr].reverse().forEach(([a, b]) => { const k = tr.findIndex((t) => t[0] === a); const y = k % 2 ? A : A - e; c.push([b, y], [a, y]); });
  // mortajas de las baldas (tramos pares), del ancho del tramo y del grosor + holgura
  const mortajas = [];
  for (const z of zBaldas(cfg)) tr.forEach(([a, b], k) => { if (k % 2) mortajas.push(invertir(rect(a, z - h, b, z + e + h))); });
  // cajeado trasero: rebaje para la trasera a todo lo alto y más ancho en los refuerzos
  const sale = D / 2;
  const trozos = [{ contorno: rect(F - rf, e - sale, F + sale, A - e + sale) }];
  for (const r of refuerzos(cfg)) trozos.push({ contorno: rect(F - (rf + e + h), r.z0 - h, F + sale, r.z1 + h) });
  return { contorno: limpiar(c), agujeros: mortajas, cajeados: unir(trozos).map((f) => ({ pts: invertir(f.contorno), prof: p })) };
}

/** Suelo visto desde arriba (y el techo visto desde abajo, que sale igual): x = ancho, y = fondo. */
function sueloTecho(cfg) {
  const { ancho: W, fondo: F, grosor: e, holgura: h, rebajeFondo: rf, pocket: p, fresa: D } = cfg;
  const tr = tramos(cfg);
  const n = tr.length;
  // en los extremos (x ∈ [0, e] y [W − e, W]) lengüetas en tramos impares y muescas en los pares
  const muesca = (k) => [tr[k][0] - (k > 0 ? h : 0), tr[k][1] + (k < n - 1 ? h : 0)];
  const c = [];
  // lado derecho, de abajo arriba
  for (let k = 0; k < n; k++) {
    if (k % 2) { const [a, b] = muesca(k); c.push([W, a], [W - e - h, a], [W - e - h, b], [W, b]); }
  }
  // esquinas y lado izquierdo, de arriba abajo
  const der = [[W, 0], ...c, [W, F]];
  const izq = [];
  for (let k = n - 1; k >= 0; k--) {
    if (k % 2) { const [a, b] = muesca(k); izq.push([0, b], [e + h, b], [e + h, a], [0, a]); }
  }
  const contorno = [[0, 0], ...der, [0, F], ...izq];
  const sale = D / 2;
  const cajeados = [{ pts: invertir(rect(e - p, F - rf, W - (e - p), F + sale)), prof: p }];
  return { contorno: limpiar(contorno), agujeros: [], cajeados };
}

/** Balda vista desde arriba: x = ancho (con las lengüetas), y = fondo desde su frente. */
function balda(cfg) {
  const { ancho: W, fondo: F, grosor: e, holgura: h, rebajeFondo: rf, rebajeFrontal: rF } = cfg;
  const Fb = F - rF - rf;
  const lengs = tramos(cfg).filter((_, k) => k % 2).map(([a, b]) => [a + h - rF, b - h - rF]).filter(([a, b]) => a >= 0 && b <= Fb);
  const x0 = e + h, x1 = W - e - h;
  const c = [[x0, 0], [x1, 0]];
  for (const [a, b] of lengs) c.push([x1, a], [W, a], [W, b], [x1, b]);
  c.push([x1, Fb], [x0, Fb]);
  for (const [a, b] of [...lengs].reverse()) c.push([x0, b], [0, b], [0, a], [x0, a]);
  return { contorno: limpiar(c), agujeros: [], cajeados: [], fondo: Fb, lenguetas: lengs.length };
}

/** Refuerzo trasero: x = largo (entra en los cajeados de los laterales), y = alto. */
const refuerzo = (cfg) => ({ contorno: rect(0, 0, cfg.ancho - 2 * cfg.grosor + 2 * cfg.pocket, cfg.altoRefuerzo), agujeros: [], cajeados: [] });

/** Trasera: el hueco que dejan los rebajes de laterales, techo y suelo. */
export function medidaTrasera(cfg) {
  const { ancho: W, alto: A, grosor: e, pocket: p } = cfg;
  return { ancho: W - 2 * (e - p), alto: A - 2 * (e - p) };
}

const limpiar = (pol) => pol.filter((q, i) => { const r = pol[(i + 1) % pol.length]; return Math.abs(q[0] - r[0]) + Math.abs(q[1] - r[1]) > 1e-9; });

/** Refleja una forma en x (para el lateral derecho, que se ve desde el otro lado). */
function reflejar(f, ancho) {
  const m = (pol) => invertir(pol.map(([x, y]) => [ancho - x, y]));
  return { ...f, contorno: m(f.contorno), agujeros: f.agujeros.map(m), cajeados: f.cajeados.map((c) => ({ ...c, pts: m(c.pts) })) };
}

/**
 * Todas las piezas del mueble, cada una vista desde la cara que se mecaniza:
 * [{ nombre, clave, forma: {contorno, agujeros, cajeados}, w, h, colocacion }]
 * colocacion es para el visor 3D (ver comun/visor3d.js).
 */
export function piezas(cfg) {
  const { alto: A, ancho: W, fondo: F, grosor: e, rebajeFondo: rf, rebajeFrontal: rF, pocket: p } = cfg;
  const lat = lateral(cfg);
  const st = sueloTecho(cfg);
  const bal = balda(cfg);
  const ref = refuerzo(cfg);
  const out = [
    { nombre: 'Lateral izq.', clave: 'LI', forma: lat, w: F, h: A, colocacion: { origen: [0, 0, 0], u: [0, 1, 0], v: [0, 0, 1] } },
    { nombre: 'Lateral der.', clave: 'LD', forma: reflejar(lat, F), w: F, h: A, colocacion: { origen: [W, F, 0], u: [0, -1, 0], v: [0, 0, 1] } },
    { nombre: 'Suelo', clave: 'S', forma: st, w: W, h: F, colocacion: { origen: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0] } },
    { nombre: 'Techo', clave: 'T', forma: st, w: W, h: F, colocacion: { origen: [W, 0, A], u: [-1, 0, 0], v: [0, 1, 0] } },
  ];
  zBaldas(cfg).forEach((z, i) => out.push({ nombre: `Balda ${i + 1}`, clave: `B${i + 1}`, forma: bal, w: W, h: bal.fondo, colocacion: { origen: [0, rF, z], u: [1, 0, 0], v: [0, 1, 0] } }));
  refuerzos(cfg).forEach((r, i) => out.push({ nombre: `Refuerzo ${i + 1}`, clave: `R${i + 1}`, forma: ref, w: W - 2 * e + 2 * p, h: cfg.altoRefuerzo, colocacion: { origen: [e - p, F - rf, r.z0], u: [1, 0, 0], v: [0, 0, 1] } }));
  return out;
}

/** Piezas para el visor 3D: el mueble montado, la trasera aparte (más clara). */
export function ensamblar(cfg) {
  const { fondo: F, grosor: e, rebajeFondo: rf, pocket: p } = cfg;
  const t = medidaTrasera(cfg);
  const lista = piezas(cfg).map((q) => ({
    nombre: q.nombre, contorno: q.forma.contorno, agujeros: q.forma.agujeros, grosor: e, colocacion: q.colocacion,
    despiece: despieceDe(q, cfg),
  }));
  lista.push({ nombre: 'Trasera', contorno: rect(0, 0, t.ancho, t.alto), grosor: cfg.trasera, color: '#e8d9bd',
    colocacion: { origen: [e - p, F - rf + cfg.trasera, e - p], u: [1, 0, 0], v: [0, 0, 1] }, despiece: [0, 1, 0] });
  return lista;
}

function despieceDe(q, cfg) {
  if (q.clave === 'LI') return [-1, 0, 0];
  if (q.clave === 'LD') return [1, 0, 0];
  if (q.clave === 'S') return [0, 0, -1];
  if (q.clave === 'T') return [0, 0, 1];
  if (q.clave[0] === 'B') return [0, -0.6, 0];
  return [0, 0.4, 0];
}

// --- Para la fresadora: piezas en el sistema de la plancha (y hacia abajo) ---------------

/** Pasa una forma vista con y hacia arriba al sistema con y hacia abajo de la plancha. */
function aPlancha(f, h) {
  const m = (pol) => pol.map(([x, y]) => [x, h - y]);
  return { contorno: m(f.contorno), agujeros: f.agujeros.map(m), cajeados: f.cajeados.map((c) => ({ ...c, pts: m(c.pts) })) };
}

/** Gira una forma 180° dentro de su caja w × h. */
function girar180(f, w, h) {
  const m = (pol) => pol.map(([x, y]) => [w - x, h - y]);
  return { contorno: m(f.contorno), agujeros: f.agujeros.map(m), cajeados: f.cajeados.map((c) => ({ ...c, pts: m(c.pts) })) };
}

const moverForma = (f, dx, dy) => {
  const m = (pol) => pol.map(([x, y]) => [x + dx, y + dy]);
  return { contorno: m(f.contorno), agujeros: f.agujeros.map(m), cajeados: f.cajeados.map((c) => ({ ...c, pts: m(c.pts) })) };
};

/**
 * Bloques para colocar en las planchas. Con «juntar», las piezas van pegadas como en el
 * archivo del FabLab, a una distancia igual a la fresa y con un «corte en la línea» entre
 * ellas: los laterales en pareja, techo y suelo juntos, las baldas de cuatro en cuatro
 * (2 × 2) y los refuerzos en una tira. Las esquinas interiores llevan dog-bones si se piden.
 */
export function bloques(cfg, { juntar = true } = {}) {
  const D = cfg.fresa, r = D / 2;
  const ps = piezas(cfg);
  const por = (c) => ps.filter((q) => c(q.clave));
  const enPlancha = (q, giro = false) => {
    let f = aPlancha(q.forma, q.h);
    if (giro) f = girar180(f, q.w, q.h);
    return { q, f };
  };
  const grupos = [];
  if (!juntar) {
    for (const q of ps) grupos.push([[enPlancha(q), 0, 0]]);
  } else {
    // laterales: espaldas hacia fuera (el derecho a la izquierda, el izquierdo a la derecha)
    const li = ps.find((q) => q.clave === 'LI'), ld = ps.find((q) => q.clave === 'LD');
    grupos.push([[enPlancha(ld), 0, 0], [enPlancha(li), li.w + D, 0]]);
    // suelo y techo: frente con frente, las espaldas hacia fuera
    const [s, t] = por((c) => c === 'S' || c === 'T');
    grupos.push([[enPlancha(s), 0, 0], [enPlancha(t, true), 0, s.h + D]]);
    // baldas de cuatro en cuatro: dos a lo ancho (lengüeta con lengüeta) y dos de fondo (espalda con espalda)
    const bs = por((c) => c[0] === 'B');
    for (let i = 0; i < bs.length; i += 4) {
      const g = [];
      bs.slice(i, i + 4).forEach((b, j) => g.push([enPlancha(b, j % 2 === 0), (j >> 1) * (b.w + D), (j % 2) * (b.h + D)]));
      grupos.push(g);
    }
    // refuerzos en una tira (o en varias si son muchos)
    const rs = por((c) => c[0] === 'R');
    for (let i = 0; i < rs.length; i += 8) grupos.push(rs.slice(i, i + 8).map((q, j) => [enPlancha(q), 0, j * (q.h + D)]));
  }
  return grupos.map((g) => bloque(g, cfg, r));
}

function bloque(g, cfg, r) {
  const D = cfg.fresa;
  const formas = g.map(([{ f }, dx, dy]) => moverForma(f, dx, dy));
  const union = unir(formas.map((f) => ({ contorno: f.contorno, agujeros: f.agujeros })), { puente: D + 1e-6 });
  const env = caja(formas.map((f) => f.contorno));
  const tipo = cfg.esquina === 'tbone' ? (cfg.hacia === 'lados' ? 'lados' : 'fondo') : 'dog';
  const vaciar = cfg.esquina !== 'nada';
  const conDog = (pol) => (vaciar ? dogbones(pol, r, { tipo }) : pol);
  const exterior = union[0];
  // cajeados: vaciar solo las esquinas que caen dentro de la pieza (no las que sobresalen)
  const cajeados = formas.flatMap((f, i) => {
    const cb = caja([f.contorno]);
    const dentroPieza = ([x, y]) => x > cb.x0 + 1e-6 && x < cb.x1 - 1e-6 && y > cb.y0 + 1e-6 && y < cb.y1 - 1e-6;
    return f.cajeados.map((c) => {
      const pts = area(c.pts) > 0 ? invertir(c.pts) : c.pts; // el hueco a la derecha
      return { prof: c.prof, pts: vaciar ? dogbones(pts, r, { solo: dentroPieza, tipo }) : pts };
    });
  });
  // corte en la línea: por el centro de cada hueco entre dos piezas, sobresaliendo un diámetro
  const lineas = [];
  for (let i = 0; i < formas.length; i++) for (let j = i + 1; j < formas.length; j++) {
    const a = caja([formas[i].contorno]), b = caja([formas[j].contorno]);
    if (Math.abs(b.x0 - a.x1 - D) < 1e-6 || Math.abs(a.x0 - b.x1 - D) < 1e-6) {
      const x = Math.abs(b.x0 - a.x1 - D) < 1e-6 ? a.x1 + D / 2 : b.x1 + D / 2;
      const y0 = Math.max(a.y0, b.y0), y1 = Math.min(a.y1, b.y1);
      if (y1 > y0) lineas.push([[x, y0 - D], [x, y1 + D]]);
    }
    if (Math.abs(b.y0 - a.y1 - D) < 1e-6 || Math.abs(a.y0 - b.y1 - D) < 1e-6) {
      const y = Math.abs(b.y0 - a.y1 - D) < 1e-6 ? a.y1 + D / 2 : b.y1 + D / 2;
      const x0 = Math.max(a.x0, b.x0), x1 = Math.min(a.x1, b.x1);
      if (x1 > x0) lineas.push([[x0 - D, y], [x1 + D, y]]);
    }
  }
  // tramos en la misma recta, en uno solo
  const unidas = new Map();
  for (const [[ax, ay], [bx, by]] of lineas) {
    const vertical = Math.abs(ax - bx) < 1e-6;
    const k = vertical ? `x${ax.toFixed(4)}` : `y${ay.toFixed(4)}`;
    const [l0, l1] = vertical ? [ay, by] : [ax, bx];
    const u = unidas.get(k);
    unidas.set(k, u ? { ...u, l0: Math.min(u.l0, l0), l1: Math.max(u.l1, l1) } : { vertical, c: vertical ? ax : ay, l0, l1 });
  }
  lineas.length = 0;
  for (const u of unidas.values()) lineas.push(u.vertical ? [[u.c, u.l0], [u.c, u.l1]] : [[u.l0, u.c], [u.l1, u.c]]);
  // la caja del bloque empieza en 0,0
  const dx = -env.x0, dy = -env.y0;
  const m = (pol) => pol.map(([x, y]) => [x + dx, y + dy]);
  const rotulos = g.map(([{ q }, ox, oy]) => {
    const tam = Math.min(q.h * 0.5, q.w / 8, 60);
    return { nombre: q.clave, x: ox + q.w / 2 + dx, y: oy + q.h / 2 + dy, tam };
  });
  return {
    nombre: g.map(([{ q }]) => q.clave).join('+'),
    w: env.x1 - env.x0, h: env.y1 - env.y0,
    perfil: m(conDog(exterior.contorno)),
    agujeros: exterior.agujeros.map((a) => m(conDog(a))),
    cajeados: cajeados.map((c) => ({ ...c, pts: m(c.pts) })),
    lineas: lineas.map(m),
    rotulos,
    miembros: g.map(([{ q }]) => q.clave),
  };
}

// --- Prueba de ajuste ----------------------------------------------------------------

export const HOLGURAS_PRUEBA = [0, 0.15, 0.25, 0.35, 0.5];

/**
 * Prueba de ajuste antes de cortar el mueble: un trozo de lateral con una mortaja por
 * holgura (como las de las baldas: crecen h por cada lado) y una lengüeta de balda sin
 * holgura para probarlas. La holgura de cada mortaja va grabada debajo. Lo mismo vale
 * para las esquinas de dedos, que crecen igual. Devuelve dos bloques listos para colocar.
 */
export function piezasPrueba(cfg) {
  const { grosor: e, fresa: D } = cfg;
  const r = D / 2;
  const hMax = Math.max(...HOLGURAS_PRUEBA);
  const L = 40; // largo de la lengüeta de prueba
  const g = Math.max(15, 2 * D); // material entre mortajas
  const paso = L + 2 * hMax + g;
  const W = g + paso * HOLGURAS_PRUEBA.length;
  const y0 = 12;
  const fondo = y0 + e + 2 * hMax;
  const H = fondo + 22;
  const centros = [];
  const agujeros = HOLGURAS_PRUEBA.map((hh, i) => {
    const x = g + i * paso + hMax - hh, y = y0 + hMax - hh;
    centros.push({ x: x + L / 2 + hh, holgura: hh });
    return invertir(rect(x, y, x + L + 2 * hh, y + e + 2 * hh));
  });
  const peine = bloque([[{ q: { clave: 'PRUEBA', w: W, h: H }, f: { contorno: rect(0, 0, W, H), agujeros, cajeados: [] } }, 0, 0]], cfg, r);
  // lengüeta: un trozo de balda con la lengüeta saliendo e mm (lo que atraviesa el lateral)
  const bw = L + 2 * Math.max(20, 2 * D), bh = 50;
  const xl = (bw - L) / 2;
  const contorno = [[0, e], [xl, e], [xl, 0], [xl + L, 0], [xl + L, e], [bw, e], [bw, e + bh], [0, e + bh]];
  const tira = bloque([[{ q: { clave: 'LENGÜETA', w: bw, h: e + bh }, f: { contorno, agujeros: [], cajeados: [] } }, 0, 0]], cfg, r);
  return [
    { ...peine, nombre: 'PRUEBA', rotulos: [], centros, fondo, prueba: true },
    { ...tira, nombre: 'LENGÜETA', rotulos: [], prueba: true },
  ];
}

/** Avisos y errores de los parámetros. */
export function validar(cfg) {
  const m = [];
  const { alto: A, ancho: W, fondo: F, grosor: e, fresa: D, pestanas: N, altoRefuerzo: hr, holgura: h } = cfg;
  if (![A, W, F, e, D].every((v) => v > 0)) return [{ tipo: 'error', texto: 'Faltan medidas.' }];
  const hs = huecos(cfg);
  if (hs.some((v) => v <= 0)) m.push({ tipo: 'error', texto: 'Las alturas de los huecos no caben en la altura del mueble.' });
  else {
    if (hs[0] < 2 * hr) m.push({ tipo: 'aviso', texto: `El hueco de abajo (${fmt(hs[0])} mm) es más bajo que dos refuerzos (${fmt(2 * hr)} mm): chocan.` });
    hs.slice(1).forEach((v, i) => { if (v < hr) m.push({ tipo: 'aviso', texto: `El hueco ${i + 2} (${fmt(v)} mm) es más bajo que el refuerzo.` }); });
  }
  const s = F / (2 * N - 1);
  if (cfg.esquina !== 'nada' && s < 2 * Math.SQRT2 * (D / 2) + 1) m.push({ tipo: 'aviso', texto: `Con ${N} pestañas cada tramo mide ${fmt(s)} mm: con fresa de ${fmt(D)} mm los dog-bones se pisan. Pon menos pestañas.` });
  if (e + 2 * h < 2 * Math.SQRT2 * (D / 2)) m.push({ tipo: 'aviso', texto: `Las mortajas de ${fmt(e + 2 * h)} mm son estrechas para los dog-bones de una fresa de ${fmt(D)} mm.` });
  const b = balda(cfg);
  if (b.lenguetas < 2) m.push({ tipo: 'aviso', texto: `Las baldas solo tienen ${b.lenguetas} lengüeta${b.lenguetas === 1 ? '' : 's'} por lado: revisa los rebajes o las pestañas.` });
  if (cfg.pocket >= e) m.push({ tipo: 'error', texto: 'El cajeado trasero no puede ser tan hondo como el tablero.' });
  if (cfg.rebajeFondo < cfg.trasera) m.push({ tipo: 'aviso', texto: `El rebaje trasero (${fmt(cfg.rebajeFondo)} mm) es más estrecho que la trasera (${fmt(cfg.trasera)} mm).` });
  return m;
}

const fmt = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
