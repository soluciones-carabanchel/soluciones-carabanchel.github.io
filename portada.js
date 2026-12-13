// Portada: en las fichas, una pieza en gris que gira sola (comun/giro3d.js).
// - Cajas: una caja montada con la geometría real del generador.
// - Revisa STL: el jarrón de ejemplo con un agujero, marcado como lo marca la app.
// - Estanterías: la Estantería MK montada, sin trasera.

import { fichas3D, GRIS } from './comun/giro3d.js';

async function caja(visor) {
  const MEDIDAS = { ancho: 150, fondo: 100, alto: 80, grosor: 3, pestana: 10, kerf: 0, tapa: false };
  const { ensamblarCaja } = await import('./cajas/geometria.js');
  visor.mostrar(ensamblarCaja(MEDIDAS).map((p) => ({ ...p, color: GRIS })), { encuadrar: true });
  return { x: MEDIDAS.ancho / 2, y: MEDIDAS.fondo / 2, z: MEDIDAS.alto / 2 };
}

async function jarronAbierto(visor) {
  const { leerSTL, analizar } = await import('./revisa-stl/analisis.js');
  const res = await fetch('revisa-stl/ejemplos/jarron.stl');
  if (!res.ok) throw new Error('No se encuentra el jarrón de ejemplo');
  const tris = leerSTL(await res.arrayBuffer());
  // Le quitamos una cuña de la tapa: el agujero se ve desde arriba en toda la vuelta.
  const zTapa = Math.max(...tris.filter((_, i) => i % 3 === 2));
  const quedan = [];
  for (let t = 0; t < tris.length; t += 9) {
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < 3; k++) { x += tris[t + k * 3]; y += tris[t + k * 3 + 1]; z += tris[t + k * 3 + 2]; }
    const ang = Math.atan2(y, x);
    const enTapa = z / 3 > zTapa - 0.01;
    if (!(enTapa && ang > -0.5 && ang < 0.7)) quedan.push(...tris.subarray(t, t + 9));
  }
  const r = analizar(Float32Array.from(quedan));
  visor.mostrarMalla({
    posiciones: r.posiciones,
    categorias: r.juntoAbierta,
    paleta: [GRIS, '#0057ff'],
    lineas: r.lineasAbiertas,
    colorLineas: '#0057ff',
    lineasEncima: false,
    colorInterior: '#3c3c39',
  }, { encuadrar: true });
  const { min, max } = r.caja;
  return { x: (min[0] + max[0]) / 2, y: (min[1] + max[1]) / 2, z: (min[2] + max[2]) / 2 };
}

async function estanteria(visor) {
  const { estanteriaMK } = await import('./cnc/estanterias/familia-estanterias.js');
  return estanteriaMK(visor);
}

fichas3D([['caja3d', caja], ['stl3d', jarronAbierto], ['estanteria3d', estanteria]]);
