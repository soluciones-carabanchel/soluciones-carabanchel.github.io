// Página de la familia de estanterías: en cada ficha, su estantería en gris girando
// (comun/giro3d.js), hecha con la geometría real de cada app.

import { fichas3D, GRIS } from '../../comun/giro3d.js';

export async function estanteriaMK(visor) {
  const { PARAMETROS, ensamblar } = await import('./mk/geometria.js');
  // Más baja que la de partida, para que se vea bien en la ficha; sin trasera, para ver las baldas.
  const cfg = { ...PARAMETROS, alto: 1200, ancho: 800, fondo: 400, huecos: 3 };
  const piezas = ensamblar(cfg).filter((p) => p.nombre !== 'Trasera').map((p) => ({ ...p, color: GRIS, acabado: undefined }));
  visor.mostrar(piezas, { encuadrar: true });
  return { x: cfg.ancho / 2, y: cfg.fondo / 2, z: cfg.alto / 2 };
}

if (document.getElementById('estanteriaMK')) fichas3D([['estanteriaMK', (v) => estanteriaMK(v)]]);
