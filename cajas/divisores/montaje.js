// Pasos de montaje de una caja con divisores, sacados del reparto (cfg.rejilla).
// Cada paso dice qué piezas se mueven (y desde dónde llegan) y cuáles ya están puestas,
// para dibujarlo con el visor 3D y explicarlo con los nombres grabados (P01, F01, D01…).
//
// Orden:
//  1. Cruces a media madera: los divisores con la ranura arriba, de pie; los de la ranura
//     abajo bajan desde arriba.
//  2. Uniones en T: el divisor que acaba mete su lengüeta en el agujero del que sigue.
//  3. Esquinas en L: se unen con las pestañas.
//  4. Divisores sueltos (sin uniones con otros).
//  Encajados: la rejilla va sobre el fondo y luego se cierran frente y trasera, y los laterales.
//  Sueltos: se monta la caja y la rejilla entra al final desde arriba.

import { tramosDe, divisoresDe } from './rejilla.js';

const cod = (n) => `D${String(n + 1).padStart(2, '0')}`;
const lista = (ns) => (ns.length < 2 ? ns.join('') : `${ns.slice(0, -1).join(', ')} y ${ns.at(-1)}`);

/** Uniones de cada divisor: con quién se cruza, en qué T entra, en qué T recibe, esquinas y extremos. */
export function unionesDe(rj) {
  const nc = rj.xs.length - 1, nf = rj.ys.length - 1;
  const D = new Set(tramosDe(rj));
  const divs = divisoresDe(rj).map((d, n) => ({ ...d, n, nombre: cod(n), cruces: [], entraEn: [], recibe: [], esquinas: [], paredes: [] }));
  const de = new Map(); // tramo -> divisor
  for (const d of divs) for (let q = d.ja; q < d.jb; q++) de.set(d.dir === 'v' ? `v,${d.k},${q}` : `h,${q},${d.k}`, d);
  const hay = (s) => D.has(s);
  for (const d of divs) {
    const h = d.dir === 'h';
    // perpendiculares que llegan al vértice q de la línea del divisor
    const perp = (q) => {
      const [i, j] = h ? [q, d.k] : [d.k, q];
      const a = h ? `v,${i},${j - 1}` : `h,${i - 1},${j}`;
      const b = h ? `v,${i},${j}` : `h,${i},${j}`;
      return [hay(a) ? de.get(a) : null, hay(b) ? de.get(b) : null];
    };
    for (let q = d.ja + 1; q < d.jb; q++) {
      const [p1, p2] = perp(q);
      if (p1 && p2 && p1 === p2) { if (!d.cruces.includes(p1)) d.cruces.push(p1); }
      else for (const p of [p1, p2]) if (p) d.recibe.push(p);
    }
    for (const [q, lado] of [[d.ja, -1], [d.jb, 1]]) {
      const enPared = q === 0 || q === (h ? nc : nf);
      if (enPared) {
        d.paredes.push(h ? (q === 0 ? 'P04' : 'P02') : (q === 0 ? 'P03' : 'P01'));
        continue;
      }
      const [p1, p2] = perp(q);
      if (p1 && p2) d.entraEn.push({ otro: p1, lado });
      else if (p1 || p2) d.esquinas.push({ otro: p1 ?? p2, lado });
    }
  }
  return divs;
}

/**
 * Pasos: [{ titulo, texto, ojo, mueven: [{ nombre, d: [x, y, z] }], puestas: [nombres] }].
 * d: desde dónde llega la pieza (desplazamiento en mm respecto a su sitio).
 */
export function pasosMontaje(cfg) {
  const divs = unionesDe(cfg.rejilla);
  const enc = cfg.montaje === 'encajados';
  const fondoEnc = enc && cfg.fondoEncajado;
  const pasos = [];
  const puestas = [];
  const lejos = Math.max(30, Math.min(cfg.ancho, cfg.fondo) * 0.3);
  const alto = cfg.alto * 0.75;
  // Llega por su eje desde el lado contrario a la unión. lado -1: la unión está al principio
  // (h: X pequeña; v: fila de atrás, Y grande); lado 1: al final.
  const eje = (d, lado) => (d.dir === 'h' ? [-lado * lejos, 0, 0] : [0, lado * lejos, 0]);
  const poner = (ns) => ns.forEach((n) => { if (!puestas.includes(n)) puestas.push(n); });
  const paso = (p) => { pasos.push({ ...p, puestas: [...puestas] }); poner(p.mueven.map((m) => m.nombre)); };

  // 1. Cruces
  const conRanuraArriba = divs.filter((d) => d.dir === 'h' && d.cruces.length);
  const conRanuraAbajo = divs.filter((d) => d.dir === 'v' && d.cruces.length);
  if (conRanuraArriba.length) {
    poner(conRanuraArriba.map((d) => d.nombre));
    const pares = conRanuraAbajo.map((d) => `${d.nombre} (con ${lista(d.cruces.map((o) => o.nombre))})`);
    paso({
      titulo: 'Cruza los divisores',
      texto: `Pon de pie ${lista(conRanuraArriba.map((d) => `<b>${d.nombre}</b>`))}, con las ranuras hacia arriba. Baja desde arriba, con la ranura hacia abajo, ${lista(pares.map((x) => `<b>${x.replace(' (', '</b> (')}`))}, hasta que los cantos de arriba queden a la misma altura.`,
      ojo: 'Se cruzan a media madera: cada ranura llega a la mitad del alto.',
      mueven: conRanuraAbajo.map((d) => ({ nombre: d.nombre, d: [0, 0, alto] })),
    });
  }
  // 2. T: por tandas, primero los que entran en un divisor que ya está puesto (o que no
  // entra en ningún otro), para no tener que sujetar piezas al aire.
  let quedan = divs.filter((d) => d.entraEn.length);
  const tandas = [];
  poner([...new Set(quedan.flatMap((d) => d.entraEn.map((e) => e.otro)))].filter((o) => !quedan.includes(o)).map((o) => o.nombre));
  while (quedan.length) {
    let listos = quedan.filter((d) => d.entraEn.every((e) => !quedan.includes(e.otro) || e.otro === d));
    if (!listos.length) listos = quedan;
    tandas.push(listos);
    quedan = quedan.filter((d) => !listos.includes(d));
  }
  for (const enT of tandas) {
    paso({
      titulo: enT.length > 1 ? 'Mete las uniones en T' : 'Mete la unión en T',
      texto: enT.map((d) => `<b>${d.nombre}</b> entra con su lengüeta en el agujero de <b>${lista(d.entraEn.map((e) => e.otro.nombre))}</b>`).join('; ') + '.',
      ojo: 'La lengüeta entra de lado, a lo largo del divisor. Si cuesta, mete primero una esquina de la lengüeta y endereza.',
      mueven: enT.map((d) => ({ nombre: d.nombre, d: eje(d, d.entraEn[0].lado) })),
    });
  }
  // 3. L
  const enL = divs.filter((d) => d.esquinas.length && d.dir === 'h' && !puestas.includes(d.nombre));
  const enLv = divs.filter((d) => d.esquinas.length && d.dir === 'v' && !enL.length);
  const L = enL.length ? enL : enLv;
  if (L.length) {
    poner([...new Set(L.flatMap((d) => d.esquinas.map((e) => e.otro.nombre)))].filter((n) => !L.some((d) => d.nombre === n)));
    paso({
      titulo: L.length > 1 ? 'Cierra las esquinas' : 'Cierra la esquina',
      texto: L.map((d) => `<b>${d.nombre}</b> se une en esquina con <b>${lista(d.esquinas.map((e) => e.otro.nombre))}</b>`).join('; ') + ': las pestañas de uno entran en los huecos del otro.',
      ojo: 'Comprueba que forman un ángulo recto antes de seguir.',
      mueven: L.map((d) => ({ nombre: d.nombre, d: eje(d, d.esquinas[0].lado) })),
    });
  }
  // 4. Divisores que aún no están
  const faltan = divs.filter((d) => !puestas.includes(d.nombre));
  const rejilla = divs.map((d) => d.nombre);
  const caja = (n) => ({ nombre: n, d: n === 'P01' ? [0, -lejos, 0] : n === 'P03' ? [0, lejos, 0] : n === 'P04' ? [-lejos, 0, 0] : [lejos, 0, 0] });
  const espigasEn = (pared) => divs.filter((d) => d.paredes.includes(pared)).map((d) => d.nombre);

  if (enc) {
    poner(['F01']);
    paso({
      titulo: 'Pon la rejilla sobre el fondo',
      texto: (faltan.length ? `Pon de pie ${lista(faltan.map((d) => `<b>${d.nombre}</b>`))} en su sitio. ` : '')
        + (fondoEnc ? 'Apoya la rejilla en <b>F01</b> metiendo cada lengüeta de abajo en su agujero: hay una en el centro de cada tramo.' : 'Apoya la rejilla en <b>F01</b>.'),
      ojo: fondoEnc ? 'Las lengüetas atraviesan el fondo y quedan a ras por debajo.' : 'La rejilla aún no queda fija: la sujetan las paredes.',
      mueven: rejilla.map((n) => ({ nombre: n, d: [0, 0, alto * 0.7] })),
    });
    const e1 = espigasEn('P01'), e3 = espigasEn('P03');
    paso({
      titulo: 'Coloca el frente y la trasera',
      texto: 'Acerca <b>P01</b> (frente) y <b>P03</b> (trasera). Sus pestañas de abajo encajan con las del fondo'
        + (e1.length || e3.length ? ` y, a la vez, entran por sus agujeros las lengüetas de ${lista([...new Set([...e1, ...e3])])}.` : '.'),
      ojo: 'Empuja las dos a la vez, de forma pareja, para que la rejilla no se tuerza.',
      mueven: ['P01', 'P03'].map(caja),
    });
    const e2 = espigasEn('P02'), e4 = espigasEn('P04');
    paso({
      titulo: 'Cierra con los laterales',
      texto: 'Mete <b>P04</b> (izquierda) y <b>P02</b> (derecha): sus pestañas encajan con el fondo, el frente y la trasera'
        + (e2.length || e4.length ? `, y entran las lengüetas de ${lista([...new Set([...e4, ...e2])])}.` : '.'),
      ojo: 'Si cuesta, da golpecitos con la mano o con un mazo de goma, nunca con un martillo directo.',
      mueven: ['P04', 'P02'].map(caja),
    });
  } else {
    poner(['F01']);
    paso({ titulo: 'Monta la caja', texto: 'Encaja <b>P01</b> (frente) y <b>P03</b> (trasera) en <b>F01</b>, y luego <b>P04</b> y <b>P02</b> (laterales).',
      ojo: 'La caja se sujeta sola si el kerf está bien ajustado.', mueven: ['P01', 'P03', 'P04', 'P02'].map(caja) });
    paso({ titulo: 'Mete la rejilla', texto: (faltan.length ? `Junta ${lista(faltan.map((d) => `<b>${d.nombre}</b>`))} con el resto. ` : '') + 'Baja la rejilla entera dentro de la caja.',
      ojo: 'Entra con medio milímetro de holgura por lado: se puede sacar para limpiar o cambiarla.', mueven: rejilla.map((n) => ({ nombre: n, d: [0, 0, cfg.alto * 1.1] })) });
  }
  return { pasos, divisores: divs };
}
