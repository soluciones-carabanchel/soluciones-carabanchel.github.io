// Geometría de las uniones para fresadora CNC. Medidas en mm.
// Cada pieza es un contorno cerrado en su propio sistema: origen arriba a la
// izquierda, x a la derecha, y hacia abajo. Los arcos van troceados en segmentos
// cortos (polilíneas), que Cut2D lee sin problemas.

const S2 = Math.SQRT2;
const PASO_ARCO = (8 * Math.PI) / 180; // un vértice cada 8° como mucho

export const ESQUINAS = {
  dog: 'Dog-bone',
  tbone: 'T-bone hacia el fondo',
  tboneLado: 'T-bone hacia los lados',
  nada: 'Redondas',
};

// Puntos de un arco de centro (cx, cy) y radio r, de a0 a a1 (radianes, y hacia abajo).
function arco(cx, cy, r, a0, a1) {
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / PASO_ARCO));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

const g = (d) => (d * Math.PI) / 180;

/**
 * Ranura abierta desde el borde y = 0, entre x0 y x0 + w, con fondo en y = d.
 * Devuelve los puntos en el orden del contorno (baja por la izquierda, sube por la derecha).
 * r = radio de la fresa. esquina: 'dog' | 'tbone' | 'nada'.
 */
export function ranura(x0, w, d, r, esquina) {
  const x1 = x0 + w;
  if (esquina === 'dog') {
    // La fresa entra en diagonal hasta tocar la esquina: el centro, a r de la esquina en la bisectriz.
    const k = r / S2;
    return [[x0, 0], ...arco(x0 + k, d - k, r, g(225), g(45)), ...arco(x1 - k, d - k, r, g(135), g(-45)), [x1, 0]];
  }
  if (esquina === 'tboneLado') {
    // La fresa sigue la pared: vacía hacia los lados de la ranura, a lo largo del fondo.
    return [[x0, 0], ...arco(x0, d - r, r, g(270), g(90)), ...arco(x1, d - r, r, g(90), g(-90)), [x1, 0]];
  }
  if (esquina === 'tbone') {
    // La fresa sigue hacia el fondo: el centro, en la línea del fondo a r de cada pared.
    return [[x0, 0], ...arco(x0 + r, d, r, g(180), g(0)), ...arco(x1 - r, d, r, g(180), g(0)), [x1, 0]];
  }
  // Sin vaciar: la fresa deja esquinas redondeadas con su radio.
  return [[x0, 0], ...arco(x0 + r, d - r, r, g(180), g(90)), ...arco(x1 - r, d - r, r, g(90), g(0)), [x1, 0]];
}

/** Contorno de una tira L × A con ranuras (centros en xs) de ancho w y fondo d desde el borde de arriba. */
export function tiraConRanuras(L, A, xs, w, d, r, esquina) {
  const pts = [[0, 0]];
  for (const xc of [...xs].sort((a, b) => a - b)) pts.push(...ranura(xc - w / 2, w, d, r, esquina));
  pts.push([L, 0], [L, A], [0, A]);
  return pts;
}

/** Centros repartidos a partes iguales: n ranuras en una tira de largo L. */
export const repartir = (L, n) => Array.from({ length: n }, (_, i) => (L * (i + 1)) / (n + 1));

/**
 * Rejilla de media madera: nX tiras a lo largo de X (largo largoX) y nY tiras a lo
 * largo de Y (largo largoY), todas de alto A. Las tiras X llevan nY ranuras abiertas
 * por arriba; las Y, nX ranuras (se montan del revés, con las ranuras hacia abajo).
 * Con nX = nY = 1 es una cruz.
 */
export function piezasCruz(cfg) {
  const { largoX, largoY, alto: A, nX, nY, grosor: t, holgura: h, fresa: D, esquina } = cfg;
  const r = D / 2, w = t + 2 * h, d = A / 2; // holgura a cada lado de la ranura
  const piezas = [];
  const posX = repartir(largoX, nY); // dónde cruzan las tiras Y sobre cada tira X
  const posY = repartir(largoY, nX);
  for (let i = 0; i < nX; i++) {
    piezas.push({ nombre: `X${String(i + 1).padStart(2, '0')}`, w: largoX, h: A, contorno: tiraConRanuras(largoX, A, posX, w, d, r, esquina) });
  }
  for (let j = 0; j < nY; j++) {
    piezas.push({ nombre: `Y${String(j + 1).padStart(2, '0')}`, w: largoY, h: A, contorno: tiraConRanuras(largoY, A, posY, w, d, r, esquina) });
  }
  return piezas;
}

// Holguras a cada lado (como en las apps de láser). 0,25 es la habitual en el FabLab.
export const HOLGURA_INICIAL = 0.25;
export const HOLGURAS_PRUEBA = [0, 0.15, 0.25, 0.35, 0.5];

/**
 * Pieza de prueba: un peine con una ranura por holgura (mismo grosor medido y fresa)
 * y una tira del mismo tablero para probarlas. Devuelve dos piezas.
 */
export function piezasPrueba({ grosor: t, fresa: D, esquina }) {
  const r = D / 2;
  const fondo = 25;
  const hueco = Math.max(12, 2 * D); // material entre ranuras
  const paso = t + 2 * Math.max(...HOLGURAS_PRUEBA) + hueco;
  const L = hueco + paso * HOLGURAS_PRUEBA.length;
  const A = fondo + 25;
  const pts = [[0, 0]];
  const centros = [];
  HOLGURAS_PRUEBA.forEach((hh, i) => {
    const x0 = hueco + i * paso;
    centros.push({ x: x0 + (t + 2 * hh) / 2, holgura: hh });
    pts.push(...ranura(x0, t + 2 * hh, fondo, r, esquina));
  });
  pts.push([L, 0], [L, A], [0, A]);
  return [
    { nombre: 'PRUEBA', w: L, h: A, contorno: pts, prueba: true, centros, fondo },
    { nombre: 'TIRA', w: 80, h: 40, contorno: [[0, 0], [80, 0], [80, 40], [0, 40]], prueba: true },
  ];
}

/**
 * La rejilla montada, para el visor 3D (comun/visor3d.js): Z arriba, mm.
 * Las tiras X van de pie a lo largo de X con las ranuras arriba; las Y, a lo largo de Y
 * con las ranuras abajo. Al separar (despiece), las X suben.
 */
export function ensamblarCruz(cfg) {
  const { largoX, largoY, alto: A, nX, nY, grosor: t } = cfg;
  const piezas = piezasCruz(cfg);
  const posY = repartir(largoY, nX); // dónde va cada tira X, a lo largo de Y
  const posX = repartir(largoX, nY); // dónde va cada tira Y, a lo largo de X
  return piezas.map((p) => {
    const i = Number(p.nombre.slice(1)) - 1;
    if (p.nombre[0] === 'X') {
      // y de la pieza hacia abajo (−Z) desde arriba; el grosor crece hacia +Y
      return { ...p, grosor: t, colocacion: { origen: [0, posY[i] - t / 2, A], u: [1, 0, 0], v: [0, 0, -1] }, despiece: [0, 0, 1] };
    }
    // y de la pieza hacia arriba desde el suelo (ranuras abajo); el grosor crece hacia +X
    return { ...p, grosor: t, colocacion: { origen: [posX[i] - t / 2, 0, 0], u: [0, 1, 0], v: [0, 0, 1] }, despiece: [0, 0, 0] };
  });
}

/** Avisos y errores de la configuración: [{ tipo: 'error'|'aviso', texto }]. */
export function validar(cfg) {
  const { largoX, largoY, alto: A, nX, nY, grosor: t, holgura: h, fresa: D, esquina } = cfg;
  const m = [];
  const w = t + 2 * h;
  const fmt = (x) => String(Math.round(x * 100) / 100).replace('.', ',');
  if (!(t > 0) || !(D > 0) || !(A > 0) || !(largoX > 0) || !(largoY > 0)) {
    m.push({ tipo: 'error', texto: 'Faltan medidas.' });
    return m;
  }
  if (w < D) m.push({ tipo: 'error', texto: `La ranura (${fmt(w)} mm) es más estrecha que la fresa de ${fmt(D)} mm: no cabe. Usa una fresa más fina.` });
  else if (esquina === 'dog' && w < S2 * D) m.push({ tipo: 'aviso', texto: `Con fresa de ${fmt(D)} mm los dos dog-bones de cada ranura se tocan: el fondo queda en arco. Mejor T-bone o una fresa más fina.` });
  if (esquina === 'nada') m.push({ tipo: 'aviso', texto: `Sin vaciar las esquinas la otra pieza no entra hasta el fondo: quedará a ${fmt(D / 2)} mm.` });
  if (h < 0) m.push({ tipo: 'aviso', texto: 'Holgura negativa: las piezas entrarán a presión o no entrarán.' });
  // Hueco entre ranuras de una misma tira: debe quedar material
  const extra = esquina === 'tbone' ? 0 : D;
  const sepX = largoX / (nY + 1) - w - extra;
  const sepY = largoY / (nX + 1) - w - extra;
  if (Math.min(sepX, sepY) < 2 * t) m.push({ tipo: 'aviso', texto: 'Las ranuras quedan muy juntas: entre ellas queda poco material y puede romperse.' });
  if (D > A / 4) m.push({ tipo: 'aviso', texto: 'La fresa es grande para piezas tan estrechas.' });
  return m;
}
