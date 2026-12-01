// Acabados del visor 3D: cómo se ven los materiales del FabLab, hechos solo con
// código (sin imágenes). Cada acabado da dos materiales de three.js: uno para las
// caras de la plancha y otro para los cantos que deja el láser.
//
//   mdf                 DM crudo, con un grano fino; cantos tostados por el láser
//   chopo               contrachapado claro con veta; en el canto se ven las capas
//   metaTransparente    metacrilato transparente: deja ver lo de detrás, algo deformado
//   metaHielo           metacrilato hielo: translúcido, lo de detrás se ve borroso
//   metaBlanco, metaNegro   metacrilato opaco con brillo
//   metaEspejo          metacrilato espejo
//
// Las texturas (ruido, veta, capas) se pintan en un <canvas> al usarlas por primera
// vez. Las coordenadas de textura de las piezas van en milímetros, así que la escala
// de cada textura se da en mm.

import * as THREE from 'three';

const cache = new Map();

/** Ruido de valor suave (0..1) que se repite sin costura en un lado de `n` píxeles. */
function ruido(n, celdas, semilla) {
  let s = semilla;
  const azar = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const rejilla = Array.from({ length: celdas * celdas }, azar);
  const v = (i, j) => rejilla[((j + celdas) % celdas) * celdas + ((i + celdas) % celdas)];
  const suave = (t) => t * t * (3 - 2 * t);
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const fx = (x / n) * celdas, fy = (y / n) * celdas;
      const i = Math.floor(fx), j = Math.floor(fy);
      const tx = suave(fx - i), ty = suave(fy - j);
      const a = v(i, j) + (v(i + 1, j) - v(i, j)) * tx;
      const b = v(i, j + 1) + (v(i + 1, j + 1) - v(i, j + 1)) * tx;
      out[y * n + x] = a + (b - a) * ty;
    }
  }
  return out;
}

/** Pinta una textura gris a partir de una función (x, y) → 0..1 y la deja repitiéndose cada `mm` milímetros. */
function textura(clave, n, mmX, mmY, valor) {
  if (cache.has(clave)) return cache.get(clave);
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(n, n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const g = Math.round(Math.max(0, Math.min(1, valor(x, y))) * 255);
      const k = (y * n + x) * 4;
      img.data[k] = img.data[k + 1] = img.data[k + 2] = g;
      img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / mmX, 1 / mmY);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  cache.set(clave, t);
  return t;
}

// DM: grano fino y uniforme, con manchas muy suaves.
const granoMdf = () => {
  const n = 256;
  const fino = ruido(n, 64, 7), medio = ruido(n, 8, 11);
  return textura('mdf', n, 60, 60, (x, y) => 0.9 + 0.06 * fino[y * n + x] + 0.04 * medio[y * n + x]);
};

// Chopo: vetas alargadas en una dirección.
const vetaChopo = () => {
  const n = 256;
  const largo = ruido(n, 4, 3), fino = ruido(n, 64, 5);
  // Vetas casi rectas a lo largo de x, apenas onduladas.
  return textura('chopo', n, 240, 120, (x, y) => {
    const t = (y / n) * 16 + largo[y * n + x] * 1.2; // una veta cada ~7 mm
    const veta = 0.5 + 0.5 * Math.sin(t * Math.PI * 2);
    return 0.95 + 0.04 * veta ** 4 + 0.03 * fino[y * n + x];
  });
};

// Canto del contrachapado: capas paralelas a la cara (en el canto, v es el grosor).
const capasChopo = () => {
  const n = 128;
  const fino = ruido(n, 32, 13);
  return textura('capas', n, 40, 2, (x, y) => {
    const capa = Math.floor((y / n) * 2) % 2; // dos capas por cada 2 mm
    return (capa ? 0.62 : 0.8) + 0.1 * fino[y * n + x];
  });
};

/**
 * Materiales de un acabado: cara, canto, color de las aristas y, si las dos caras de
 * la plancha son distintas, caraInterior (la que queda hacia dentro del conjunto).
 */
export function materialesAcabado(nombre, grosor = 3) {
  const fisico = (o) => new THREE.MeshPhysicalMaterial({ polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, ...o });
  switch (nombre) {
    case 'chopo':
      return {
        cara: fisico({ color: '#ffe9c4', map: vetaChopo(), roughness: 0.75 }),
        canto: fisico({ color: '#b07d4c', map: capasChopo(), roughness: 0.9 }),
        arista: '#5a3d22',
      };
    // Los metacrilatos claros se hacen con transparencia (no con «transmisión» de
    // three.js) para que a través de una pared se vean las demás piezas de la caja.
    case 'metaTransparente':
      return {
        cara: fisico({
          color: '#eef8f5', transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide,
          roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, specularIntensity: 1,
        }),
        // El canto pulido por el láser se ve verdoso y más lleno.
        canto: fisico({ color: '#a9dccd', transparent: true, opacity: 0.7, depthWrite: false, roughness: 0.08 }),
        arista: '#7fa79b',
      };
    case 'metaHielo':
      return {
        cara: fisico({
          color: '#ffffff', transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide,
          roughness: 0.6, emissive: '#ffffff', emissiveIntensity: 0.12,
        }),
        canto: fisico({ color: '#d8ebe5', transparent: true, opacity: 0.75, depthWrite: false, roughness: 0.2 }),
        arista: '#a3bab3',
      };
    case 'metaBlanco':
      return {
        cara: fisico({ color: '#f4f4f0', roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.04 }),
        canto: fisico({ color: '#e8e8e2', roughness: 0.2 }),
        arista: '#9a9a94',
      };
    case 'metaNegro':
      return {
        cara: fisico({ color: '#141414', roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03 }),
        canto: fisico({ color: '#222222', roughness: 0.2 }),
        arista: '#000000',
      };
    case 'metaEspejo':
      return {
        // Fuera, espejo (refleja la sala que genera el visor); dentro, el reverso blanco.
        cara: fisico({ color: '#f2f4f6', metalness: 1, roughness: 0.02, envMapIntensity: 1.4 }),
        caraInterior: fisico({ color: '#f4f4f0', roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.04 }),
        canto: fisico({ color: '#8a8d90', roughness: 0.3 }),
        arista: '#55585b',
      };
    case 'mdf':
    default:
      return {
        cara: fisico({ color: '#d2a878', map: granoMdf(), roughness: 0.85 }),
        // Canto tostado por el láser.
        canto: fisico({ color: '#5b3b22', map: granoMdf(), roughness: 0.95 }),
        arista: '#3b2c1e',
      };
  }
}

/** ¿Hace falta el entorno de reflejos para este acabado? */
export const necesitaEntorno = (nombre) => !!nombre; // también da luz ambiente más natural a las maderas
