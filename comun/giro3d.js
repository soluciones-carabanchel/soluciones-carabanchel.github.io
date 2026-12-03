// Fichas con una pieza en gris que gira sola (portada y páginas de familia). No es interactiva.
// Usa el visor 3D común. El dibujo SVG de cada ficha está oculto y solo se muestra si
// no hay WebGL o falla la carga (clase .sin3d).

export const GRIS = '#b9b9b4';
const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
const VUELTA = 16; // segundos por vuelta

/** Pone un visor en `contenedor`, deja que `montar(visor)` muestre algo y lo hace girar. */
async function animar(contenedor, montar) {
  const { crearVisor, hayWebGL } = await import('./visor3d.js');
  if (!hayWebGL()) { contenedor.classList.add('sin3d'); return; }
  const marco = document.createElement('div');
  marco.className = 'lienzo-portada';
  marco.setAttribute('aria-hidden', 'true');
  const extra = [...contenedor.querySelectorAll('.etiqueta')];
  contenedor.replaceChildren(marco, ...extra);
  const visor = crearVisor(marco, { suelo: false, fondo: '#ffffff' });
  const centro = await montar(visor);
  const { camara } = visor;
  const dx = camara.position.x - centro.x;
  const dy = camara.position.y - centro.y;
  const radio = Math.hypot(dx, dy);
  const altura = camara.position.z;
  let angulo = Math.atan2(dy, dx);
  const colocar = () => camara.position.set(centro.x + radio * Math.cos(angulo), centro.y + radio * Math.sin(angulo), altura);
  colocar();
  if (quieto) return;
  let antes = performance.now();
  function paso(ahora) {
    angulo += (Math.min(0.1, (ahora - antes) / 1000) * 2 * Math.PI) / VUELTA;
    antes = ahora;
    colocar();
    requestAnimationFrame(paso);
  }
  requestAnimationFrame(paso);
}

/** Monta una pieza giratoria en cada contenedor: [[id, montar], ...]. */
export function fichas3D(lista) {
  for (const [id, montar] of lista) {
    const contenedor = document.getElementById(id);
    if (!contenedor) continue;
    animar(contenedor, montar).catch((e) => {
      contenedor.classList.add('sin3d');
      console.error('No se ha podido cargar la pieza 3D de la ficha', e);
    });
  }
}
