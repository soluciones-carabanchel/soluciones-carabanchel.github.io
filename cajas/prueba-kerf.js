// Pieza de prueba de kerf: tres esquinas pequeñas (dos piezas cada una, con tres
// pestañas del ancho de la pestaña de la caja) cortadas con el kerf actual y con 0,05 mm
// menos y más. Cada pieza lleva grabado su kerf. Sin marco de plancha: está pensada para
// cortarse en un retal. Se monta cada pareja y se elige el kerf con el que encaja justa.
// Con divisores encajados se añade la prueba de lengüeta y agujero (ver filaEspigas).

import { contornoPieza, compensarKerf } from './geometria.js';
import { textoATrazos, anchoTexto } from '../comun/fuente-trazo.js';

const PASO = 0.05;
const HUECO = 4; // separación entre piezas (mm)

/** Los tres kerf que se prueban: el actual en medio (o empezando en él si es muy pequeño). */
export function kerfsDePrueba(kerf) {
  const r = (n) => Math.round(n * 1000) / 1000;
  return kerf >= PASO ? [r(kerf - PASO), r(kerf), r(kerf + PASO)] : [r(kerf), r(kerf + PASO), r(kerf + 2 * PASO)];
}

export const fmtKerf = (k) => k.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 3 });

/**
 * Dibujo de la prueba, con la misma forma que construirDibujo() pero sin marco.
 * cfg: { grosor, pestana, kerf }
 */
export function dibujoPruebaKerf(cfg, espigas = null) {
  const t = cfg.grosor;
  const s = Math.max(3, cfg.pestana || 3 * t); // ancho de cada tramo: la pestaña de verdad
  const L = 5 * s; // 3 pestañas y 2 huecos en la pieza A; al revés en la B
  const h = Math.max(22, 2 * t + 16);
  const cortes = [];
  const textos = [];
  const piezas = [];
  kerfsDePrueba(cfg.kerf).forEach((k, i) => {
    const x = HUECO + i * (L + HUECO);
    const etiqueta = fmtKerf(k);
    const tam = Math.min(5, (h - t - 6) / 2, (L - 6) / anchoTexto(etiqueta, 1));
    for (const [j, tipo] of [[0, 'A'], [1, 'B']]) {
      const y = HUECO + j * (h + HUECO);
      const bordes = {
        abajo: { tipo, n: 5 }, derecha: { tipo: 'liso', n: 1 },
        arriba: { tipo: 'liso', n: 1 }, izquierda: { tipo: 'liso', n: 1 },
      };
      const contorno = compensarKerf(contornoPieza(L, h, t, bordes), k);
      // A con las pestañas abajo; B girada 180° para que sus pestañas miren a las de A.
      const tr = tipo === 'A' ? ([px, py]) => [x + px, y + (h - py)] : ([px, py]) => [x + (L - px), y + py];
      cortes.push(contorno.map(tr));
      const nombre = `Prueba ${etiqueta} ${tipo}`;
      piezas.push({ nombre, x, y, w: L, h });
      const cy = tipo === 'A' ? y + (h - t) / 2 : y + t + (h - t) / 2;
      textos.push({ texto: etiqueta, tam, x: x + L / 2, y: cy, pieza: nombre, trazos: textoATrazos(etiqueta, x + L / 2, cy, tam) });
    }
  });
  let ancho = HUECO + 3 * (L + HUECO);
  let alto = HUECO + 2 * (h + HUECO);
  const interiores = [];
  if (espigas) {
    const f = filaEspigas(espigas, alto);
    cortes.push(...f.cortes); interiores.push(...f.interiores); textos.push(...f.textos); piezas.push(...f.piezas);
    ancho = Math.max(ancho, f.ancho); alto = f.alto;
  }
  return { ancho, alto, marco: null, cortes, interiores, textos, piezas };
}

/** Las tres holguras que se prueban: la elegida en medio (sin bajar de 0). */
export function holgurasDePrueba(h) {
  const r = (n) => Math.round(n * 1000) / 1000;
  return h >= 0.1 ? [r(h - 0.1), r(h), r(h + 0.1)] : [r(h), r(h + 0.1), r(h + 0.2)];
}

const texto = (t, x, y, tam, pieza) => ({ texto: t, tam, x, y, pieza, trazos: textoATrazos(t, x, y, tam) });

/**
 * Prueba de lengüeta y agujero de los divisores encajados, con sus medidas de verdad.
 * e: { td (grosor del divisor), alto (alto de la lengüeta), largo (lo que entra: el grosor de
 * la pared), holgura, kerfAgujero, kerfEspiga, agujeros: true, espigas: true }.
 * Agujeros: una tira con tres agujeros, con la holgura elegida y 0,1 mm menos y más, en el
 * material de la pared. Lengüeta: una pieza con la lengüeta del divisor, en el suyo. Con dos
 * materiales, cada parte va en la prueba de su material.
 */
export function filaEspigas(e, y0) {
  const cortes = [], interiores = [], textos = [], piezas = [];
  const tam = 3.5;
  let x = HUECO, alto = y0;
  if (e.agujeros) {
    const celda = Math.max(e.td + 2 * 0.4 + 8, 18);
    const W = 3 * celda, H = e.alto + tam + 14;
    const y = y0;
    const o = (e.kerfAgujero ?? 0) / 2;
    cortes.push(compensarKerf([[0, 0], [W, 0], [W, H], [0, H]], e.kerfAgujero ?? 0).map(([px, py]) => [x + px, y + (H - py)]));
    holgurasDePrueba(e.holgura).forEach((hg, i) => {
      const cx = x + celda * (i + 0.5);
      const g = hg - o; // agrandado por la holgura, encogido por el kerf
      const w2 = e.td / 2 + g, y1 = y + 5 - g, y2 = y + 5 + e.alto + g;
      interiores.push([[cx - w2, y1], [cx + w2, y1], [cx + w2, y2], [cx - w2, y2]]);
      const et = fmtKerf(hg);
      textos.push(texto(et, cx, y + H - 4 - tam / 2, Math.min(tam, (celda - 3) / anchoTexto(et, 1)), 'Prueba agujeros'));
    });
    piezas.push({ nombre: 'Prueba agujeros', x, y, w: W, h: H });
    x += W + HUECO;
    alto = Math.max(alto, y + H + HUECO);
  }
  if (e.espigas) {
    const B = 22, H = e.alto + 10;
    const y = y0;
    // cuerpo B × H y la lengüeta saliendo por la derecha, centrada, de lo que entra en la pared
    const a = (H - e.alto) / 2, b = a + e.alto;
    const c = [[0, 0], [B, 0], [B, a], [B + e.largo, a], [B + e.largo, b], [B, b], [B, H], [0, H]];
    cortes.push(compensarKerf(c, e.kerfEspiga ?? 0).map(([px, py]) => [x + px, y + (H - py)]));
    textos.push(texto('LENGÜETA', x + B / 2, y + H / 2, Math.min(tam, (B - 4) / anchoTexto('LENGÜETA', 1)), 'Prueba lengüeta'));
    piezas.push({ nombre: 'Prueba lengüeta', x, y, w: B + e.largo, h: H });
    x += B + e.largo + HUECO;
    alto = Math.max(alto, y + H + HUECO);
  }
  return { cortes, interiores, textos, piezas, ancho: x, alto };
}
