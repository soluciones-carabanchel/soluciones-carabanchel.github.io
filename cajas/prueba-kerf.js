// Pieza de prueba de kerf: tres esquinas pequeñas (dos piezas cada una, con tres
// pestañas) cortadas con el kerf actual y con 0,05 mm menos y más. Cada pieza lleva
// grabado su kerf. Sin marco de plancha: está pensada para cortarse en un retal.
// Se monta cada pareja y se elige el kerf con el que encaja justa.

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
export function dibujoPruebaKerf(cfg) {
  const t = cfg.grosor;
  const s = Math.min(15, Math.max(5, cfg.pestana || 3 * t)); // ancho de cada tramo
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
  const ancho = HUECO + 3 * (L + HUECO);
  const alto = HUECO + 2 * (h + HUECO);
  return { ancho, alto, marco: null, cortes, textos, piezas };
}
