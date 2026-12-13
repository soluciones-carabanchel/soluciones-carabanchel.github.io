// Herramientas comunes para piezas de fresadora con contornos ortogonales (solo tramos
// horizontales y verticales): unir piezas que se cortan juntas, sacar sus contornos y
// vaciar las esquinas interiores (dog-bones) para que la fresa redonda no deje material.
//
// Un polígono es una lista de puntos [[x, y], ...] (cerrado, sin repetir el primero).
// Una «forma» es { contorno, agujeros: [polígonos] }.

const EPS = 1e-6;

/** ¿Está el punto dentro del polígono? (rayo horizontal) */
export function dentro([x, y], pol) {
  let c = false;
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
    const [xi, yi] = pol[i], [xj, yj] = pol[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

const dentroDeForma = (p, f) => dentro(p, f.contorno) && !(f.agujeros ?? []).some((a) => dentro(p, a));

const unicos = (vs) => {
  const s = [...vs].sort((a, b) => a - b);
  return s.filter((v, i) => i === 0 || v - s[i - 1] > EPS);
};

/**
 * Une formas ortogonales en una rejilla de celdas (las coordenadas de todos los vértices) y
 * devuelve sus contornos: [{ contorno, agujeros }] — normalmente uno solo.
 *
 * puente: si es un número D, los huecos de ancho ≤ D entre formas distintas se rellenan
 * cuando hay material a los dos lados (es la franja que luego vacía el «corte en la línea»).
 * Así dos piezas juntas comparten el corte exterior, y lo que queda entre lengüetas
 * enfrentadas sale como agujero (corte interior).
 */
export function unir(formas, { puente = 0 } = {}) {
  const xs = unicos(formas.flatMap((f) => [f.contorno, ...(f.agujeros ?? [])].flat().map((p) => p[0])));
  const ys = unicos(formas.flatMap((f) => [f.contorno, ...(f.agujeros ?? [])].flat().map((p) => p[1])));
  const nx = xs.length - 1, ny = ys.length - 1;
  // dueño de cada celda: índice de la forma, -1 vacía
  const duen = Array.from({ length: nx }, () => new Int32Array(ny).fill(-1));
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const c = [(xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2];
    const k = formas.findIndex((f) => dentroDeForma(c, f));
    duen[i][j] = k;
  }
  const lleno = Array.from({ length: nx }, (_, i) => Array.from(duen[i], (k) => k >= 0));
  if (puente > 0) {
    // en horizontal
    for (let j = 0; j < ny; j++) {
      let i = 0;
      while (i < nx) {
        if (duen[i][j] >= 0) { i++; continue; }
        let k = i;
        while (k < nx && duen[k][j] < 0) k++;
        if (i > 0 && k < nx && duen[i - 1][j] !== duen[k][j] && xs[k] - xs[i] <= puente + EPS) for (let m = i; m < k; m++) lleno[m][j] = true;
        i = k;
      }
    }
    // en vertical
    for (let i = 0; i < nx; i++) {
      let j = 0;
      while (j < ny) {
        if (duen[i][j] >= 0) { j++; continue; }
        let k = j;
        while (k < ny && duen[i][k] < 0) k++;
        if (j > 0 && k < ny && duen[i][j - 1] !== duen[i][k] && ys[k] - ys[j] <= puente + EPS) for (let m = j; m < k; m++) lleno[i][m] = true;
        j = k;
      }
    }
  }
  return contornosDeRejilla(xs, ys, lleno);
}

/** Recorre los bordes de las celdas llenas (material a la izquierda) y arma los contornos. */
function contornosDeRejilla(xs, ys, lleno) {
  const nx = xs.length - 1, ny = ys.length - 1;
  const L = (i, j) => i >= 0 && j >= 0 && i < nx && j < ny && lleno[i][j];
  const salen = new Map(); // "i,j" del vértice → [[i2, j2], ...]
  const add = (a, b) => { const k = a.join(); (salen.get(k) ?? salen.set(k, []).get(k)).push(b); };
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    if (!lleno[i][j]) continue;
    if (!L(i, j - 1)) add([i, j], [i + 1, j]);
    if (!L(i + 1, j)) add([i + 1, j], [i + 1, j + 1]);
    if (!L(i, j + 1)) add([i + 1, j + 1], [i, j + 1]);
    if (!L(i - 1, j)) add([i, j + 1], [i, j]);
  }
  const lazos = [];
  for (const [k0, lista] of salen) {
    while (lista.length) {
      const inicio = k0.split(',').map(Number);
      const lazo = [inicio];
      let prev = inicio, act = lista.shift();
      while (act.join() !== k0) {
        lazo.push(act);
        const ops = salen.get(act.join());
        // en un vértice con dos salidas (celdas que se tocan en diagonal) se gira a la izquierda
        let idx = 0;
        if (ops.length > 1) {
          const d = [act[0] - prev[0], act[1] - prev[1]];
          idx = ops.findIndex((o) => d[0] * (o[1] - act[1]) - d[1] * (o[0] - act[0]) > 0);
          if (idx < 0) idx = 0;
        }
        prev = act;
        act = ops.splice(idx, 1)[0];
      }
      lazos.push(simplificar(lazo.map(([i, j]) => [xs[i], ys[j]])));
    }
  }
  // exteriores (antihorario) y agujeros (horario), con cada agujero en su exterior
  const exteriores = lazos.filter((l) => area(l) > 0).map((contorno) => ({ contorno, agujeros: [] }));
  for (const l of lazos.filter((l) => area(l) < 0)) {
    const f = exteriores.find((e) => dentro(puntoInterior(l), e.contorno)) ?? exteriores[0];
    f?.agujeros.push(l);
  }
  return exteriores;
}

/** Quita los vértices que quedan en medio de un tramo recto. */
export function simplificar(pol) {
  const out = [];
  const n = pol.length;
  for (let k = 0; k < n; k++) {
    const a = pol[(k - 1 + n) % n], b = pol[k], c = pol[(k + 1) % n];
    const cruz = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cruz) > EPS) out.push(b);
  }
  return out;
}

/** Área con signo: positiva si va en sentido antihorario. */
export function area(pol) {
  let s = 0;
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) s += (pol[j][0] * pol[i][1]) - (pol[i][0] * pol[j][1]);
  return s / 2;
}

// un punto que está seguro dentro de un agujero (junto al punto medio de su primer tramo)
function puntoInterior(l) {
  const [a, b] = l;
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  // a la derecha del tramo queda el hueco (el material va a la izquierda)
  return [m[0] + ((b[1] - a[1]) / d) * 1e-3, m[1] - ((b[0] - a[0]) / d) * 1e-3];
}

/** Cambia el sentido de un polígono. */
export const invertir = (pol) => [...pol].reverse();

/** Rectángulo [x0, x1] × [y0, y1] en sentido antihorario. */
export const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/**
 * Vacía las esquinas interiores de un contorno con un círculo del radio de la fresa,
 * para que la pieza que entra llegue hasta el fondo.
 *   tipo 'dog'   dog-bone: en diagonal, por la bisectriz de la esquina.
 *   tipo 'fondo' T-bone con el círculo sobre la pared más larga de la esquina: vacía hacia
 *                el fondo de muescas y mortajas (la pared paralela al canto).
 *   tipo 'lados' T-bone con el círculo sobre la pared más corta: vacía hacia los lados.
 * El polígono tiene que ir con el material a la izquierda: exteriores en sentido
 * antihorario y agujeros (o cajeados) en sentido horario. Las esquinas que giran a la
 * derecha son las interiores. «solo» limita las esquinas a vaciar (p. ej. dentro de la pieza).
 */
export function dogbones(pol, r, { solo = () => true, pasos = 10, tipo = 'dog' } = {}) {
  const n = pol.length;
  const out = [];
  for (let k = 0; k < n; k++) {
    const P = pol[(k - 1 + n) % n], V = pol[k], N = pol[(k + 1) % n];
    const la = Math.hypot(V[0] - P[0], V[1] - P[1]), lb = Math.hypot(N[0] - V[0], N[1] - V[1]);
    const a = [(V[0] - P[0]) / la, (V[1] - P[1]) / la], b = [(N[0] - V[0]) / lb, (N[1] - V[1]) / lb];
    const cruz = a[0] * b[1] - a[1] * b[0];
    if (cruz > -EPS || !solo(V)) { out.push(V); continue; }
    if (tipo !== 'dog') { out.push(...tbone(V, a, b, la, lb, r, tipo, pasos)); continue; }
    const u = [(b[0] - a[0]) / Math.SQRT2, (b[1] - a[1]) / Math.SQRT2];
    const C = [V[0] + r * u[0], V[1] + r * u[1]];
    const s = r * Math.SQRT2;
    const P1 = [V[0] - a[0] * s, V[1] - a[1] * s], P2 = [V[0] + b[0] * s, V[1] + b[1] * s];
    const t1 = Math.atan2(P1[1] - C[1], P1[0] - C[0]);
    const tV = Math.atan2(-u[1], -u[0]);
    // media vuelta pasando por la esquina
    const sentido = Math.sin(tV - t1) >= 0 ? 1 : -1;
    for (let i = 0; i <= 2 * pasos; i++) {
      const t = t1 + (sentido * Math.PI * i) / (2 * pasos);
      out.push(i === 0 ? P1 : i === 2 * pasos ? P2 : [C[0] + r * Math.cos(t), C[1] + r * Math.sin(t)]);
    }
  }
  return out;
}

// T-bone: círculo de radio r con el centro sobre una de las dos paredes, a r de la esquina.
// Pasa por la esquina y sobresale r más allá de esa pared (hacia el material).
function tbone(V, a, b, la, lb, r, tipo, pasos) {
  const sobreEntrada = tipo === 'fondo' ? la >= lb : la < lb;
  const w = sobreEntrada ? [-a[0], -a[1]] : b; // a lo largo de la pared elegida, alejándose de V
  const C = [V[0] + r * w[0], V[1] + r * w[1]];
  const Q = [V[0] + 2 * r * w[0], V[1] + 2 * r * w[1]];
  const dir = sobreEntrada ? a : b;
  const n = [-dir[1], dir[0]]; // el material queda a la izquierda del recorrido
  const [S, E] = sobreEntrada ? [Q, V] : [V, Q];
  const t1 = Math.atan2(S[1] - C[1], S[0] - C[0]);
  const tn = Math.atan2(n[1], n[0]);
  const sentido = Math.sin(tn - t1) >= 0 ? 1 : -1;
  const out = [];
  for (let i = 0; i <= 2 * pasos; i++) {
    const t = t1 + (sentido * Math.PI * i) / (2 * pasos);
    out.push(i === 0 ? S : i === 2 * pasos ? E : [C[0] + r * Math.cos(t), C[1] + r * Math.sin(t)]);
  }
  return out;
}

/** Caja que envuelve unos polígonos. */
export function caja(pols) {
  const pts = pols.flat();
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** Mueve, gira (múltiplos de 90°) o refleja puntos. */
export const mover = (pol, dx, dy) => pol.map(([x, y]) => [x + dx, y + dy]);
