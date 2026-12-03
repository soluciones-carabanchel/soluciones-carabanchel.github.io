// Reparto de los divisores sobre una cuadrícula.
//
// rejilla = { xs, ys, d }
// - xs, ys: posición de cada línea de la cuadrícula como fracción del hueco interior
//   (de 0 a 1, ambos incluidos). Columnas de izquierda a derecha; filas de la trasera
//   (arriba en la planta) al frente (abajo).
// - d: qué tramos de la cuadrícula llevan divisor, como una cadena de '0' y '1' en el
//   orden de todosLosTramos(). Así cabe entera en el enlace de la caja.
//
// Cada tramo se nombra así:
//   'v,i,j': vertical, en la línea xs[i], fila j.   'h,i,j': horizontal, en ys[j], columna i.

const reparto = (n) => Array.from({ length: n + 1 }, (_, i) => i / n);

/** Todos los tramos interiores de una cuadrícula de nc columnas y nf filas. */
export function todosLosTramos(nc, nf) {
  const t = [];
  for (let i = 1; i < nc; i++) for (let j = 0; j < nf; j++) t.push(`v,${i},${j}`);
  for (let j = 1; j < nf; j++) for (let i = 0; i < nc; i++) t.push(`h,${i},${j}`);
  return t;
}

const dims = (rj) => [rj.xs.length - 1, rj.ys.length - 1];

/** Tramos con divisor. */
export function tramosDe(rj) {
  const t = todosLosTramos(...dims(rj));
  return t.filter((_, k) => rj.d[k] === '1');
}

/** Rejilla a partir de sus líneas y de un conjunto de tramos con divisor. */
export function conTramos(xs, ys, tramos) {
  const D = tramos instanceof Set ? tramos : new Set(tramos);
  const d = todosLosTramos(xs.length - 1, ys.length - 1).map((t) => (D.has(t) ? '1' : '0')).join('');
  return { xs, ys, d };
}

/** Columnas × filas iguales, con todos los divisores. */
export function rejillaIgual(nc, nf) {
  return { xs: reparto(nc), ys: reparto(nf), d: '1'.repeat(todosLosTramos(nc, nf).length) };
}

/** Divisores enteros: tramos seguidos de una misma línea. { dir, k (línea), ja, jb (de celda a celda) } */
export function divisoresDe(rj) {
  const [nc, nf] = dims(rj);
  const D = new Set(tramosDe(rj));
  const out = [];
  for (let i = 1; i < nc; i++) {
    let cur = null;
    for (let j = 0; j < nf; j++) if (D.has(`v,${i},${j}`)) { if (cur && cur.jb === j) cur.jb++; else out.push(cur = { dir: 'v', k: i, ja: j, jb: j + 1 }); }
  }
  for (let j = 1; j < nf; j++) {
    let cur = null;
    for (let i = 0; i < nc; i++) if (D.has(`h,${i},${j}`)) { if (cur && cur.jb === i) cur.jb++; else out.push(cur = { dir: 'h', k: j, ja: i, jb: i + 1 }); }
  }
  return out;
}

/** Comprueba una rejilla leída de un enlace; devuelve null si no vale. */
export function rejillaValida(rj) {
  if (!rj || !Array.isArray(rj.xs) || !Array.isArray(rj.ys) || typeof rj.d !== 'string') return null;
  const ok = (v) => v.length >= 2 && v.length <= 31 && v[0] === 0 && v[v.length - 1] === 1 && v.every((x, i) => i === 0 || x > v[i - 1]);
  if (!ok(rj.xs) || !ok(rj.ys)) return null;
  if (rj.d.length !== todosLosTramos(...dims(rj)).length || /[^01]/.test(rj.d)) return null;
  return rj;
}

/** Texto corto para el enlace: fracciones con 4 decimales. */
export function rejillaATexto(rj) {
  const f = (v) => v.map((x) => Math.round(x * 1e4) / 1e4);
  return JSON.stringify({ xs: f(rj.xs), ys: f(rj.ys), d: rj.d });
}

export function rejillaDeTexto(texto) {
  try { return rejillaValida(JSON.parse(texto)); } catch { return null; }
}

/** Hueco al que pertenece cada celda (índice j * nc + i) y número de huecos. */
export function huecosDe(rj) {
  const [nc, nf] = dims(rj);
  const D = new Set(tramosDe(rj));
  const entre = (i, j, a, b) => (i !== a ? `v,${Math.max(i, a)},${j}` : `h,${i},${Math.max(j, b)}`);
  const g = new Array(nc * nf).fill(-1);
  let n = 0;
  for (let k = 0; k < g.length; k++) {
    if (g[k] >= 0) continue;
    const pila = [k]; g[k] = n;
    while (pila.length) {
      const q = pila.pop(), i = q % nc, j = Math.floor(q / nc);
      for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
        if (a < 0 || b < 0 || a >= nc || b >= nf) continue;
        const v = b * nc + a;
        if (g[v] < 0 && !D.has(entre(i, j, a, b))) { g[v] = n; pila.push(v); }
      }
    }
    n++;
  }
  return { grupo: g, n };
}
