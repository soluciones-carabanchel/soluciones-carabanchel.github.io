// Máquinas del FabLab y materiales en plancha que se venden al alumnado.
// Precios: «Venta de materiales 26/27» del FabLab. Medidas en mm, precios en euros.
//
// Cada material lleva los formatos en que se vende. Una herramienta solo debe
// ofrecer los formatos que entran en la cama de la máquina elegida (ver
// `formatosPara`). Se cobra siempre la plancha entera, se use lo que se use.
// En los láseres no se corta nada de más de 10 mm ni el contrachapado de abedul.

export const CURSO_PRECIOS = '26/27';

// ancho/alto: plancha habitual de la máquina (la que se usa con material propio).
// cama: lo más grande que acepta la máquina. grosorMax: lo más grueso que se corta en ella.
export const MAQUINAS = {
  trotec: { nombre: 'Trotec Speedy 100', ancho: 600, alto: 300, cama: { ancho: 600, alto: 300 }, grosorMax: 6 },
  widlaser: { nombre: 'Widlaser 900', ancho: 1200, alto: 800, cama: { ancho: 1300, alto: 900 }, grosorMax: 10 },
};

export const GROSOR_MAX_LASER = 10;

// Fresadoras CNC del FabLab. activa: false = aún sin poner en marcha.
// El trabajo se prepara en DXF (un archivo por trabajo, capas por trayectoria) y se lanza desde Cut2D.
export const FRESADORAS = {
  teccam: { nombre: 'Tec Cam', cama: { ancho: 2500, alto: 1250 }, activa: true },
  stepcraft: { nombre: 'Stepcraft', cama: { ancho: 800, alto: 600 }, activa: false },
  roland: { nombre: 'Roland', cama: { ancho: 200, alto: 150 }, activa: false },
};

const f = (ancho, alto, precio) => ({ ancho, alto, precio });

export const MATERIALES = [
  // Maderas
  { id: 'mdf3', tipo: 'Madera', nombre: 'MDF 3 mm', grosor: 3, formatos: [f(600, 300, 2), f(1200, 800, 5.5), f(1220, 610, 4.5), f(1220, 1220, 6.5), f(1220, 1830, 10), f(1220, 2440, 13)] },
  { id: 'mdf5', tipo: 'Madera', nombre: 'MDF 5 mm', grosor: 5, formatos: [f(600, 300, 2.5), f(1200, 800, 6), f(1220, 610, 4.5), f(1220, 1220, 9), f(1220, 1830, 14), f(1220, 2440, 18)] },
  { id: 'mdf7', tipo: 'Madera', nombre: 'MDF 7 mm', grosor: 7, formatos: [f(1220, 800, 8), f(1220, 610, 6), f(1220, 1220, 12.5), f(1220, 1830, 19), f(1220, 2440, 25)] },
  { id: 'mdf10', tipo: 'Madera', nombre: 'MDF 10 mm', grosor: 10, formatos: [f(1200, 800, 10), f(1220, 610, 7), f(1220, 1220, 14), f(1220, 1830, 21), f(1220, 2440, 28)] },
  { id: 'mdf16', tipo: 'Madera', nombre: 'MDF 16 mm', grosor: 16, formatos: [f(1220, 610, 11.5), f(1220, 1220, 23), f(1220, 1830, 34.5), f(1220, 2440, 46)] },
  { id: 'mdf22', tipo: 'Madera', nombre: 'MDF 22 mm', grosor: 22, formatos: [f(1220, 610, 16), f(1220, 1220, 32), f(1220, 1830, 48), f(1220, 2440, 63.5)] },
  { id: 'mdf30', tipo: 'Madera', nombre: 'MDF 30 mm', grosor: 30, formatos: [f(1220, 610, 22), f(1220, 1220, 43.5), f(1220, 1830, 65), f(1220, 2440, 87)] },
  { id: 'chopo5', tipo: 'Madera', nombre: 'Contrachapado de chopo 5 mm', grosor: 5, formatos: [f(600, 300, 4), f(1220, 610, 8.5), f(1220, 1220, 17), f(1220, 1830, 25), f(1220, 2440, 33.5)] },
  { id: 'chopo15', tipo: 'Madera', nombre: 'Contrachapado de chopo 15 mm', grosor: 15, formatos: [f(1220, 610, 18), f(1220, 1220, 36), f(1220, 1830, 54.5), f(1220, 2440, 73)] },
  { id: 'chopo18', tipo: 'Madera', nombre: 'Contrachapado de chopo 18 mm', grosor: 18, formatos: [f(1220, 610, 21.5), f(1220, 1220, 43), f(1220, 1830, 65), f(1220, 2440, 86.5)] },
  { id: 'abedul9', noLaser: true, tipo: 'Madera', nombre: 'Contrachapado de abedul 9 mm', grosor: 9, formatos: [f(1250, 625, 22.5), f(1250, 1250, 45), f(1250, 1875, 67), f(1250, 2500, 87.5)] },
  { id: 'abedul15', noLaser: true, tipo: 'Madera', nombre: 'Contrachapado de abedul 15 mm', grosor: 15, formatos: [f(1250, 625, 31), f(1250, 1250, 62), f(1250, 1875, 93.5), f(1250, 2500, 122)] },
  { id: 'abedul18', noLaser: true, tipo: 'Madera', nombre: 'Contrachapado de abedul 18 mm', grosor: 18, formatos: [f(1250, 625, 37), f(1250, 1250, 74), f(1250, 1875, 111.5), f(1250, 2500, 145.3)] },
  { id: 'abedul30', noLaser: true, tipo: 'Madera', nombre: 'Contrachapado de abedul 30 mm', grosor: 30, formatos: [f(1250, 625, 68), f(1250, 1250, 136), f(1250, 1875, 204.5), f(1250, 2500, 266.5)] },
  // Plásticos
  { id: 'meta2', tipo: 'Plástico', nombre: 'Metacrilato transparente 2 mm', grosor: 2, formatos: [f(600, 300, 8.5)] },
  { id: 'meta3', tipo: 'Plástico', nombre: 'Metacrilato transparente 3 mm', grosor: 3, formatos: [f(600, 300, 10)] },
  { id: 'meta4', tipo: 'Plástico', nombre: 'Metacrilato transparente 4 mm', grosor: 4, formatos: [f(600, 300, 11)] },
  { id: 'meta5', tipo: 'Plástico', nombre: 'Metacrilato transparente 5 mm', grosor: 5, formatos: [f(600, 300, 12)] },
  { id: 'metaHielo3', tipo: 'Plástico', nombre: 'Metacrilato hielo 3 mm', grosor: 3, formatos: [f(600, 300, 10)] },
  { id: 'metaHielo5', tipo: 'Plástico', nombre: 'Metacrilato hielo 5 mm', grosor: 5, formatos: [f(600, 300, 15)] },
  { id: 'metaBlanco3', tipo: 'Plástico', nombre: 'Metacrilato blanco opaco 3 mm', grosor: 3, formatos: [f(600, 300, 10)] },
  { id: 'metaNegro3', tipo: 'Plástico', nombre: 'Metacrilato negro opaco 3 mm', grosor: 3, formatos: [f(600, 300, 10)] },
  { id: 'metaEspejo2', tipo: 'Plástico', nombre: 'Metacrilato espejo 2 mm', grosor: 2, formatos: [f(600, 300, 12)] },
  // Cartones
  { id: 'gris1', tipo: 'Cartón', nombre: 'Cartón gris 1 mm', grosor: 1, formatos: [f(1050, 750, 2)] },
  { id: 'gris2', tipo: 'Cartón', nombre: 'Cartón gris 2 mm', grosor: 2, formatos: [f(1050, 750, 3.2)] },
  { id: 'blanco125', tipo: 'Cartón', nombre: 'Cartón blanco 1,25 mm', grosor: 1.25, formatos: [f(1050, 750, 3)] },
  { id: 'blanco175', tipo: 'Cartón', nombre: 'Cartón blanco 1,75 mm', grosor: 1.75, formatos: [f(1050, 750, 4.5)] },
  { id: 'pancaster115', tipo: 'Cartón', nombre: 'Pancaster 1,15 mm', grosor: 1.15, formatos: [f(1020, 720, 1.7)] },
  { id: 'pancaster155', tipo: 'Cartón', nombre: 'Pancaster 1,55 mm', grosor: 1.55, formatos: [f(1020, 720, 2.5)] },
  { id: 'corrugado15', tipo: 'Cartón', nombre: 'Cartón corrugado 1,5 mm', grosor: 1.5, formatos: [f(1050, 750, 1.6)] },
];

/**
 * Formatos de un material que entran en la cama de la máquina, girados si hace
 * falta para que coincidan con la orientación de la cama.
 */
export function formatosPara(material, maquina) {
  const { ancho: W, alto: H } = maquina.cama;
  return material.formatos.flatMap((fo) => {
    if (fo.ancho <= W && fo.alto <= H) return [{ ...fo }];
    if (fo.alto <= W && fo.ancho <= H) return [{ ...fo, ancho: fo.alto, alto: fo.ancho }];
    return [];
  });
}

/** Materiales que se cortan en láser y entran en alguna de las máquinas. */
export function materialesLaser() {
  return MATERIALES.filter((m) => !m.noLaser && m.grosor <= GROSOR_MAX_LASER &&
    Object.values(MAQUINAS).some((q) => formatosPara(m, q).length));
}

/**
 * Tableros para la fresadora tal como se colocan en Cut2D, con el 0,0 abajo a la izquierda:
 * el lado de 1220 o 1250 en horizontal (X) y el otro en vertical (Y).
 * El chopo entero para la CNC llega en 1250 × 2500 (según el suministrador; JiM, 2026-12-13):
 * se ofrece esa medida en lugar de 1220 × 2440, con el mismo precio.
 */
export function formatosCNC(material, maquina) {
  const { ancho: W, alto: H } = maquina.cama;
  return material.formatos
    .map((fo) => (material.id.startsWith('chopo') && fo.ancho === 1220 && fo.alto === 2440 ? { ...fo, ancho: 1250, alto: 2500 } : fo))
    .map((fo) => {
      const ancho = [fo.ancho, fo.alto].find((l) => l >= 1200 && l <= 1250) ?? Math.max(fo.ancho, fo.alto);
      return { ...fo, ancho, alto: fo.ancho + fo.alto - ancho };
    })
    .filter((fo) => (fo.ancho <= W && fo.alto <= H) || (fo.ancho <= H && fo.alto <= W));
}

/** Materiales para fresar: maderas y plásticos (sin cartones) que entran en alguna fresadora activa. */
export function materialesCNC() {
  return MATERIALES.filter((m) => m.tipo !== 'Cartón' &&
    Object.values(FRESADORAS).some((q) => q.activa && formatosPara(m, q).length));
}

export const euros = (n) => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });

/**
 * Cómo se ve el material en el visor 3D: nombre de un acabado de comun/acabados.js.
 * Sin material (retal o material propio) se muestra como DM.
 */
export function aspectoDe(material) {
  const id = material?.id ?? '';
  if (id.startsWith('chopo') || id.startsWith('abedul')) return 'chopo';
  if (id.startsWith('metaHielo')) return 'metaHielo';
  if (id.startsWith('metaBlanco')) return 'metaBlanco';
  if (id.startsWith('metaNegro')) return 'metaNegro';
  if (id.startsWith('metaEspejo')) return 'metaEspejo';
  if (id.startsWith('meta')) return 'metaTransparente';
  return 'mdf';
}

/**
 * Nota para el grosor de un material del catálogo: si es el nominal, pide medirlo; si se ha
 * cambiado, recuerda el nominal. Las planchas casi nunca miden lo que dicen (un metacrilato
 * «de 5» puede tener 5,4): el material manda en aspecto y coste, el grosor medido en las piezas.
 */
export function notaGrosor(m, g) {
  if (!m) return '';
  const f = (x) => Number(x.toFixed(2)).toLocaleString('es-ES');
  return Math.abs(g - m.grosor) < 1e-6
    ? `Grosor nominal: ${f(m.grosor)} mm. Mide la plancha con un calibre y pon lo que dé: casi nunca es exacto.`
    : `Grosor medido: ${f(g)} mm (nominal ${f(m.grosor)} mm). Las piezas se ajustan a este grosor.`;
}
