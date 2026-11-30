// Revisa STL: lectura y análisis de la malla.
// Sin DOM: funciona igual en la página, en un Worker y en Node (pruebas).
//
// Todo en milímetros y con Z hacia arriba. La pieza se analiza tal como llega
// (sin girarla): la cara más baja es la que se apoya en la cama.

/** Ángulo de voladizo a partir del cual hacen falta soportes (desde la vertical). */
export const ANGULO_VOLADIZO = 45;

/**
 * Lee un STL (binario o de texto) y devuelve los triángulos: 9 números por
 * triángulo (x, y, z de sus tres vértices), en las unidades del archivo.
 */
export function leerSTL(buffer) {
  const bytes = buffer.byteLength;
  if (bytes >= 84) {
    const dv = new DataView(buffer);
    const n = dv.getUint32(80, true);
    if (84 + n * 50 === bytes) return leerBinario(dv, n);
  }
  // ¿Texto? Empieza por «solid» y tiene vértices escritos.
  const cabeza = new TextDecoder().decode(new Uint8Array(buffer, 0, Math.min(bytes, 512)));
  if (/^\s*solid/i.test(cabeza)) {
    const tris = leerTexto(new TextDecoder().decode(new Uint8Array(buffer)));
    if (tris.length) return tris;
  }
  // Algunos programas escriben binarios con bytes de más al final.
  if (bytes >= 84) {
    const dv = new DataView(buffer);
    const n = dv.getUint32(80, true);
    if (n > 0 && 84 + n * 50 <= bytes) return leerBinario(dv, n);
  }
  throw new Error('No parece un archivo STL válido.');
}

function leerBinario(dv, n) {
  const tris = new Float32Array(n * 9);
  let o = 84;
  for (let i = 0; i < n; i++) {
    o += 12; // la normal guardada no se usa: se recalcula con el orden de los vértices
    for (let k = 0; k < 9; k++) { tris[i * 9 + k] = dv.getFloat32(o, true); o += 4; }
    o += 2;
  }
  return tris;
}

function leerTexto(texto) {
  const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
  const v = [];
  let m;
  while ((m = re.exec(texto))) v.push(+m[1], +m[2], +m[3]);
  const n = Math.floor(v.length / 9);
  return Float32Array.from(v.slice(0, n * 9));
}

/**
 * Analiza los triángulos ya leídos.
 *   escala: multiplica las coordenadas para pasarlas a mm (1 si el archivo está en mm).
 *   progreso(texto): opcional, para ir contando qué se está haciendo.
 */
export function analizar(trisArchivo, { escala = 1, progreso = () => {} } = {}) {
  progreso('Leyendo la malla');
  const { pos, caras, degeneradas } = indexar(trisArchivo, escala);
  const nV = pos.length / 3;
  const nF = caras.length / 3;
  if (!nF) throw new Error('El archivo no tiene triángulos.');

  // Normales (sin normalizar: su longitud es el doble del área), áreas y caja.
  const normal = new Float64Array(nF * 3);
  const area = new Float64Array(nF);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < nV; i++) {
    for (let k = 0; k < 3; k++) {
      const c = pos[i * 3 + k];
      if (c < min[k]) min[k] = c;
      if (c > max[k]) max[k] = c;
    }
  }
  let areaTotal = 0;
  let volumen6 = 0;
  for (let f = 0; f < nF; f++) {
    const a = caras[f * 3] * 3, b = caras[f * 3 + 1] * 3, c = caras[f * 3 + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    normal[f * 3] = nx; normal[f * 3 + 1] = ny; normal[f * 3 + 2] = nz;
    area[f] = Math.hypot(nx, ny, nz) / 2;
    areaTotal += area[f];
    // Volumen con signo del tetraedro (origen, a, b, c).
    volumen6 += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1])
      - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c])
      + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
  }
  const tam = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  // Radio en planta desde el centro de la caja (para camas redondas, como la JetClay).
  const cx = (min[0] + max[0]) / 2, cy = (min[1] + max[1]) / 2;
  let radioPlanta = 0;
  for (let i = 0; i < nV; i++) radioPlanta = Math.max(radioPlanta, Math.hypot(pos[i * 3] - cx, pos[i * 3 + 1] - cy));

  progreso('Comprobando si la malla está cerrada');
  const aristas = analizarAristas(caras, nV);
  const lineasAbiertas = new Float32Array(aristas.abiertas.length * 6);
  aristas.abiertas.forEach(([a, b], i) => {
    for (let k = 0; k < 3; k++) {
      lineasAbiertas[i * 6 + k] = pos[a * 3 + k];
      lineasAbiertas[i * 6 + 3 + k] = pos[b * 3 + k];
    }
  });
  const cerrada = aristas.bordes === 0 && aristas.noVariedad === 0;
  // Caras que tocan un borde abierto, para pintarlas en el 3D.
  const junto = new Uint8Array(nF);
  if (aristas.abiertas.length) {
    const claves = new Set(aristas.abiertas.map(([a, b]) => claveArista(a, b, nV)));
    for (let f = 0; f < nF; f++) {
      for (let k = 0; k < 3; k++) {
        if (claves.has(claveArista(caras[f * 3 + k], caras[f * 3 + ((k + 1) % 3)], nV))) { junto[f] = 1; break; }
      }
    }
  }
  const piezas = contarPiezas(caras, nV);

  // Lo que toca la cama: caras horizontales hacia abajo en la Z más baja.
  const zCama = min[2];
  const tolCama = Math.max(0.05, tam[2] * 1e-4);
  const enCama = new Uint8Array(nF);
  let areaApoyo = 0;
  for (let f = 0; f < nF; f++) {
    const nz = normal[f * 3 + 2] / (2 * area[f] || 1);
    if (nz < -0.985 && maxZ(pos, caras, f) <= zCama + tolCama) { enCama[f] = 1; areaApoyo += area[f]; }
  }

  progreso('Preparando la búsqueda de espesores');
  const bvh = construirBVH(pos, caras);

  progreso('Buscando voladizos');
  const soporte = analizarVoladizos(pos, caras, normal, area, enCama, bvh, zCama);

  progreso('Midiendo espesores');
  const espesor = medirEspesores(pos, caras, normal, area, bvh);

  progreso('Cortando en capas para el modo vaso');
  const vaso = analizarVaso(pos, caras, normal, area, enCama, { min, max, tam, cerrada, areaApoyo, soporte });

  return {
    caras: nF,
    vertices: nV,
    degeneradas,
    caja: { min, max, tam },
    radioPlanta,
    area: areaTotal,
    volumen: Math.abs(volumen6) / 6,
    invertida: volumen6 < 0,
    cerrada,
    bordes: aristas.bordes,
    noVariedad: aristas.noVariedad,
    malOrientadas: aristas.malOrientadas,
    piezas,
    areaApoyo,
    soporte,
    espesor,
    vaso,
    // Para el visor
    lineasAbiertas,
    juntoAbierta: junto,
    posiciones: expandir(pos, caras),
    areas: Float32Array.from(area),
  };
}

function maxZ(pos, caras, f) {
  return Math.max(pos[caras[f * 3] * 3 + 2], pos[caras[f * 3 + 1] * 3 + 2], pos[caras[f * 3 + 2] * 3 + 2]);
}

/** Une los vértices repetidos (en un STL cada triángulo trae los suyos). */
function indexar(tris, escala) {
  const nT = tris.length / 9;
  const q = 1e-4; // mm: vértices a menos de una diezmilésima son el mismo
  const mapa = new Map();
  const pos = [];
  const caras = new Uint32Array(nT * 3);
  let usadas = 0;
  let degeneradas = 0;
  const idx = [0, 0, 0];
  for (let t = 0; t < nT; t++) {
    for (let k = 0; k < 3; k++) {
      const x = tris[t * 9 + k * 3] * escala;
      const y = tris[t * 9 + k * 3 + 1] * escala;
      const z = tris[t * 9 + k * 3 + 2] * escala;
      const clave = `${Math.round(x / q)},${Math.round(y / q)},${Math.round(z / q)}`;
      let i = mapa.get(clave);
      if (i === undefined) { i = pos.length / 3; mapa.set(clave, i); pos.push(x, y, z); }
      idx[k] = i;
    }
    if (idx[0] === idx[1] || idx[1] === idx[2] || idx[0] === idx[2]) { degeneradas++; continue; }
    caras[usadas * 3] = idx[0]; caras[usadas * 3 + 1] = idx[1]; caras[usadas * 3 + 2] = idx[2];
    usadas++;
  }
  return { pos: Float64Array.from(pos), caras: caras.slice(0, usadas * 3), degeneradas };
}

const claveArista = (a, b, nV) => (a < b ? a * nV + b : b * nV + a);

/** Cuenta aristas abiertas (de una sola cara), de más de dos caras y mal orientadas. */
function analizarAristas(caras, nV) {
  const cuenta = new Map(); // clave → [n.º de caras, suma de sentidos]
  for (let f = 0; f < caras.length; f += 3) {
    for (let k = 0; k < 3; k++) {
      const a = caras[f + k], b = caras[f + ((k + 1) % 3)];
      const clave = claveArista(a, b, nV);
      const e = cuenta.get(clave);
      const s = a < b ? 1 : -1;
      if (e) { e[0]++; e[1] += s; } else cuenta.set(clave, [1, s]);
    }
  }
  let bordes = 0, noVariedad = 0, malOrientadas = 0;
  const abiertas = [];
  for (const [clave, [n, s]] of cuenta) {
    if (n === 1) {
      bordes++;
      if (abiertas.length < 200000) abiertas.push([Math.floor(clave / nV), clave % nV]);
    } else if (n > 2) noVariedad++;
    else if (s !== 0) malOrientadas++;
  }
  return { bordes, noVariedad, malOrientadas, abiertas };
}

/** Cuántos cuerpos sueltos hay (grupos de caras unidas por vértices). */
function contarPiezas(caras, nV) {
  const padre = new Int32Array(nV).map((_, i) => i);
  const raiz = (i) => { while (padre[i] !== i) { padre[i] = padre[padre[i]]; i = padre[i]; } return i; };
  for (let f = 0; f < caras.length; f += 3) {
    const a = raiz(caras[f]), b = raiz(caras[f + 1]), c = raiz(caras[f + 2]);
    padre[b] = a; padre[raiz(c)] = a;
  }
  const usados = new Uint8Array(nV);
  for (let f = 0; f < caras.length; f++) usados[caras[f]] = 1;
  let n = 0;
  for (let i = 0; i < nV; i++) if (usados[i] && raiz(i) === i) n++;
  return n;
}

// ------------------------------------------------------------------
// Árbol de cajas (BVH) para lanzar rayos contra la malla deprisa.

export function construirBVH(pos, caras) {
  const nF = caras.length / 3;
  const cen = new Float64Array(nF * 3);
  const bmin = new Float64Array(nF * 3);
  const bmax = new Float64Array(nF * 3);
  for (let f = 0; f < nF; f++) {
    for (let k = 0; k < 3; k++) {
      const a = pos[caras[f * 3] * 3 + k], b = pos[caras[f * 3 + 1] * 3 + k], c = pos[caras[f * 3 + 2] * 3 + k];
      bmin[f * 3 + k] = Math.min(a, b, c);
      bmax[f * 3 + k] = Math.max(a, b, c);
      cen[f * 3 + k] = (a + b + c) / 3;
    }
  }
  const orden = new Uint32Array(nF).map((_, i) => i);
  const maxNodos = 2 * nF;
  const nMin = new Float64Array(maxNodos * 3);
  const nMax = new Float64Array(maxNodos * 3);
  const hijo = new Int32Array(maxNodos); // primer hijo; el segundo es hijo + 1. -1 si es hoja
  const ini = new Uint32Array(maxNodos);
  const cnt = new Uint32Array(maxNodos);
  let nNodos = 1;
  const pila = [[0, 0, nF]];
  while (pila.length) {
    const [nodo, i0, i1] = pila.pop();
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    const clo = [Infinity, Infinity, Infinity], chi = [-Infinity, -Infinity, -Infinity];
    for (let i = i0; i < i1; i++) {
      const f = orden[i];
      for (let k = 0; k < 3; k++) {
        if (bmin[f * 3 + k] < lo[k]) lo[k] = bmin[f * 3 + k];
        if (bmax[f * 3 + k] > hi[k]) hi[k] = bmax[f * 3 + k];
        if (cen[f * 3 + k] < clo[k]) clo[k] = cen[f * 3 + k];
        if (cen[f * 3 + k] > chi[k]) chi[k] = cen[f * 3 + k];
      }
    }
    for (let k = 0; k < 3; k++) { nMin[nodo * 3 + k] = lo[k]; nMax[nodo * 3 + k] = hi[k]; }
    if (i1 - i0 <= 8) { hijo[nodo] = -1; ini[nodo] = i0; cnt[nodo] = i1 - i0; continue; }
    let eje = 0;
    if (chi[1] - clo[1] > chi[eje] - clo[eje]) eje = 1;
    if (chi[2] - clo[2] > chi[eje] - clo[eje]) eje = 2;
    const corte = (clo[eje] + chi[eje]) / 2;
    let m = i0;
    for (let i = i0; i < i1; i++) {
      const f = orden[i];
      if (cen[f * 3 + eje] < corte) { orden[i] = orden[m]; orden[m] = f; m++; }
    }
    if (m === i0 || m === i1) m = (i0 + i1) >> 1; // todas en el mismo sitio
    const h = nNodos; nNodos += 2;
    hijo[nodo] = h;
    pila.push([h, i0, m], [h + 1, m, i1]);
  }
  return { pos, caras, orden, nMin, nMax, hijo, ini, cnt };
}

/** Primer triángulo que corta el rayo o + t·d (t > tMin), sin contar la cara `ignorar`. */
export function lanzarRayo(bvh, ox, oy, oz, dx, dy, dz, ignorar, tMin = 1e-6) {
  const { pos, caras, orden, nMin, nMax, hijo, ini, cnt } = bvh;
  const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz;
  let mejorT = Infinity, mejorF = -1;
  const pila = [0];
  while (pila.length) {
    const n = pila.pop();
    // Prueba de la caja (slabs)
    let t0 = (nMin[n * 3] - ox) * ix, t1 = (nMax[n * 3] - ox) * ix;
    let tmin = Math.min(t0, t1), tmax = Math.max(t0, t1);
    t0 = (nMin[n * 3 + 1] - oy) * iy; t1 = (nMax[n * 3 + 1] - oy) * iy;
    tmin = Math.max(tmin, Math.min(t0, t1)); tmax = Math.min(tmax, Math.max(t0, t1));
    t0 = (nMin[n * 3 + 2] - oz) * iz; t1 = (nMax[n * 3 + 2] - oz) * iz;
    tmin = Math.max(tmin, Math.min(t0, t1)); tmax = Math.min(tmax, Math.max(t0, t1));
    if (Number.isNaN(tmin) || Number.isNaN(tmax)) { tmin = -Infinity; tmax = Infinity; }
    if (tmax < Math.max(tmin, tMin) || tmin > mejorT) continue;
    if (hijo[n] >= 0) { pila.push(hijo[n], hijo[n] + 1); continue; }
    for (let i = ini[n]; i < ini[n] + cnt[n]; i++) {
      const f = orden[i];
      if (f === ignorar) continue;
      const a = caras[f * 3] * 3, b = caras[f * 3 + 1] * 3, c = caras[f * 3 + 2] * 3;
      const e1x = pos[b] - pos[a], e1y = pos[b + 1] - pos[a + 1], e1z = pos[b + 2] - pos[a + 2];
      const e2x = pos[c] - pos[a], e2y = pos[c + 1] - pos[a + 1], e2z = pos[c + 2] - pos[a + 2];
      const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
      const det = e1x * px + e1y * py + e1z * pz;
      if (Math.abs(det) < 1e-14) continue;
      const inv = 1 / det;
      const sx = ox - pos[a], sy = oy - pos[a + 1], sz = oz - pos[a + 2];
      const u = (sx * px + sy * py + sz * pz) * inv;
      if (u < 0 || u > 1) continue;
      const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
      const v = (dx * qx + dy * qy + dz * qz) * inv;
      if (v < 0 || u + v > 1) continue;
      const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
      if (t > tMin && t < mejorT) { mejorT = t; mejorF = f; }
    }
  }
  return mejorF < 0 ? null : { t: mejorT, cara: mejorF };
}

/** Elige como mucho `max` caras repartidas por toda la malla. */
function muestrear(lista, max) {
  if (lista.length <= max) return lista;
  const paso = lista.length / max;
  const r = [];
  for (let i = 0; i < max; i++) r.push(lista[Math.floor(i * paso)]);
  return r;
}

const centroide = (pos, caras, f) => {
  const a = caras[f * 3] * 3, b = caras[f * 3 + 1] * 3, c = caras[f * 3 + 2] * 3;
  return [(pos[a] + pos[b] + pos[c]) / 3, (pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3, (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3];
};

// ------------------------------------------------------------------
// Voladizos y soportes

function analizarVoladizos(pos, caras, normal, area, enCama, bvh, zCama) {
  const nF = area.length;
  const limite = -Math.sin((ANGULO_VOLADIZO * Math.PI) / 180);
  const marcadas = new Uint8Array(nF);
  const lista = [];
  let areaVoladizo = 0;
  for (let f = 0; f < nF; f++) {
    if (enCama[f] || !area[f]) continue;
    const nz = normal[f * 3 + 2] / (2 * area[f]);
    if (nz < limite) { marcadas[f] = 1; lista.push(f); areaVoladizo += area[f]; }
  }
  // Volumen bajo los voladizos: cada cara proyecta una columna hasta lo que
  // tenga debajo (la propia pieza o la cama).
  const muestra = muestrear(lista, 60000);
  let volumen = 0;
  let areaMuestra = 0;
  for (const f of muestra) {
    const [cx, cy, cz] = centroide(pos, caras, f);
    const golpe = lanzarRayo(bvh, cx, cy, cz, 0, 0, -1, f);
    const h = golpe ? golpe.t : cz - zCama;
    const proy = -normal[f * 3 + 2] / 2; // área proyectada en planta
    volumen += proy * Math.max(0, h);
    areaMuestra += area[f];
  }
  if (areaMuestra > 0) volumen *= areaVoladizo / areaMuestra;
  return { area: areaVoladizo, volumen, marcadas };
}

// ------------------------------------------------------------------
// Espesores: desde cada cara, un rayo hacia dentro hasta la cara de enfrente.

function medirEspesores(pos, caras, normal, area, bvh) {
  const nF = area.length;
  const medida = new Float32Array(nF).fill(NaN);
  const todas = [];
  for (let f = 0; f < nF; f++) if (area[f] > 0) todas.push(f);
  const muestra = muestrear(todas, 150000);
  let areaMuestra = 0;
  for (const f of muestra) {
    const l = 2 * area[f];
    const dx = -normal[f * 3] / l, dy = -normal[f * 3 + 1] / l, dz = -normal[f * 3 + 2] / l;
    const [cx, cy, cz] = centroide(pos, caras, f);
    areaMuestra += area[f];
    const golpe = lanzarRayo(bvh, cx, cy, cz, dx, dy, dz, f);
    if (!golpe) continue;
    // Solo vale si sale del sólido por una cara que mira hacia fuera en ese sentido.
    const g = golpe.cara;
    const sale = normal[g * 3] * dx + normal[g * 3 + 1] * dy + normal[g * 3 + 2] * dz > 0;
    if (sale) medida[f] = golpe.t;
  }
  const total = area.reduce((s, a) => s + a, 0);
  return { medida, factorMuestra: areaMuestra > 0 ? total / areaMuestra : 1, muestras: muestra.length };
}

/** Superficie con espesor por debajo de cada límite (mm²). */
export function resumenEspesores(espesor, area, limites) {
  const res = limites.map(() => 0);
  let minimo = Infinity;
  for (let f = 0; f < area.length; f++) {
    const e = espesor.medida[f];
    if (Number.isNaN(e)) continue;
    if (e < minimo) minimo = e;
    for (let i = 0; i < limites.length; i++) if (e < limites[i]) { res[i] += area[f]; break; }
  }
  return { areas: res.map((a) => a * espesor.factorMuestra), minimo };
}

// ------------------------------------------------------------------
// Modo vaso: una sola pared en espiral, sin tapa, sin relleno y sin soportes.

function analizarVaso(pos, caras, normal, area, enCama, { min, max, tam, cerrada, areaApoyo, soporte }) {
  const nF = area.length;
  const nV = pos.length / 3;
  let areaTapas = 0, areaLateral = 0;
  for (let f = 0; f < nF; f++) {
    if (enCama[f]) continue;
    const nz = normal[f * 3 + 2] / (2 * area[f] || 1);
    if (nz > 0.985) areaTapas += area[f];
    else areaLateral += area[f];
  }

  // Cortes horizontales: cuántos contornos hay a cada altura.
  let peor = { contornos: 0, z: null };
  if (cerrada && tam[2] > 0) {
    const fz0 = new Float64Array(nF), fz1 = new Float64Array(nF);
    for (let f = 0; f < nF; f++) {
      const za = pos[caras[f * 3] * 3 + 2], zb = pos[caras[f * 3 + 1] * 3 + 2], zc = pos[caras[f * 3 + 2] * 3 + 2];
      fz0[f] = Math.min(za, zb, zc); fz1[f] = Math.max(za, zb, zc);
    }
    const orden = Array.from({ length: nF }, (_, i) => i).sort((a, b) => fz0[a] - fz0[b]);
    const paso = Math.max(0.2, tam[2] / 300);
    let activas = [];
    let j = 0;
    for (let z = min[2] + paso / 2 + 1.37e-5; z < max[2]; z += paso) {
      while (j < nF && fz0[orden[j]] < z) activas.push(orden[j++]);
      activas = activas.filter((f) => fz1[f] > z);
      const n = contarContornos(pos, caras, activas, z, nV);
      if (n > peor.contornos) peor = { contornos: n, z: z - min[2] };
    }
  }

  return {
    areaLateral,
    areaTapas,
    areaBase: areaApoyo,
    contornos: peor.contornos,
    alturaContornos: peor.z,
  };
}

function contarContornos(pos, caras, activas, z, nV) {
  const ids = new Map();
  const padre = [];
  const id = (k) => { let i = ids.get(k); if (i === undefined) { i = padre.length; ids.set(k, i); padre.push(i); } return i; };
  const raiz = (i) => { while (padre[i] !== i) { padre[i] = padre[padre[i]]; i = padre[i]; } return i; };
  for (const f of activas) {
    const cortes = [];
    for (let k = 0; k < 3; k++) {
      const a = caras[f * 3 + k], b = caras[f * 3 + ((k + 1) % 3)];
      if ((pos[a * 3 + 2] < z) !== (pos[b * 3 + 2] < z)) cortes.push(claveArista(a, b, nV));
    }
    if (cortes.length === 2) {
      const r1 = raiz(id(cortes[0])), r2 = raiz(id(cortes[1]));
      if (r1 !== r2) padre[r2] = r1;
    }
  }
  let n = 0;
  for (let i = 0; i < padre.length; i++) if (raiz(i) === i) n++;
  return n;
}

/** Copia la malla a 9 números por triángulo (para el visor, con colores por cara). */
function expandir(pos, caras) {
  const r = new Float32Array(caras.length * 3);
  for (let i = 0; i < caras.length; i++) {
    r[i * 3] = pos[caras[i] * 3];
    r[i * 3 + 1] = pos[caras[i] * 3 + 1];
    r[i * 3 + 2] = pos[caras[i] * 3 + 2];
  }
  return r;
}
