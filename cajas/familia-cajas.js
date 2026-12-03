// Página de la familia de cajas: en cada ficha, su caja en gris girando (comun/giro3d.js),
// hecha con la geometría real de cada app.

import { fichas3D, GRIS } from '../comun/giro3d.js';

const MEDIDAS = { ancho: 150, fondo: 100, alto: 80, grosor: 3, pestana: 10, kerf: 0 };
const centro = { x: MEDIDAS.ancho / 2, y: MEDIDAS.fondo / 2, z: MEDIDAS.alto / 2 };
const gris = (piezas) => piezas.map((p) => ({ ...p, color: GRIS, acabado: undefined }));

async function cajaPestanas(visor) {
  const { ensamblarCaja } = await import('./geometria.js');
  visor.mostrar(gris(ensamblarCaja({ ...MEDIDAS, tapa: false })), { encuadrar: true });
  return centro;
}

async function cajaDivisores(visor) {
  const { ensamblarConDivisores } = await import('./divisores/geometria.js');
  const { conTramos } = await import('./divisores/rejilla.js');
  // Un reparto con una L y una T, para que se vea que no tiene por qué ser una cuadrícula.
  const xs = [0, 1 / 3, 2 / 3, 1], ys = [0, 0.5, 1];
  const rejilla = conTramos(xs, ys, ['v,1,0', 'v,1,1', 'h,1,1', 'h,2,1', 'v,2,0']);
  visor.mostrar(gris(ensamblarConDivisores({ ...MEDIDAS, rejilla, rebaje: 10, montaje: 'sueltos' })), { encuadrar: true });
  return centro;
}

fichas3D([['caja3dPestanas', cajaPestanas], ['caja3dDivisores', cajaDivisores]]);
