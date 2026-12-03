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
  // Más baja y de base cuadrada, para que se vean bien los compartimentos. Un reparto
  // con L y T, para que se vea que no tiene por qué ser una cuadrícula.
  const m = { ...MEDIDAS, ancho: 120, fondo: 120, alto: 45 };
  const xs = [0, 1 / 3, 2 / 3, 1], ys = [0, 1 / 3, 2 / 3, 1];
  const rejilla = conTramos(xs, ys, ['v,1,0', 'v,1,1', 'v,1,2', 'h,1,1', 'h,2,1', 'v,2,0', 'h,0,2', 'h,1,2', 'v,2,2']);
  visor.mostrar(gris(ensamblarConDivisores({ ...m, rejilla, rebaje: 0, montaje: 'sueltos' })), { encuadrar: true });
  return { x: m.ancho / 2, y: m.fondo / 2, z: m.alto / 2 };
}

fichas3D([['caja3dPestanas', cajaPestanas], ['caja3dDivisores', cajaDivisores]]);
