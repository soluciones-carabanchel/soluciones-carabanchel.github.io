// Ventanita flotante dentro de un visor (p. ej. la vista 3D de la disposición D3).
// - Se mueve arrastrando su cabecera (.asa), sin salirse del visor.
// - Se puede minimizar (solo queda la cabecera) y ampliar (ocupa el visor).
// - Cambia de tamaño con el tirador de la esquina inferior izquierda (doble clic:
//   tamaño y sitio por defecto). El tamaño se recuerda en este navegador.
// En móvil la ventanita no flota (ver estilos.css) y no se arrastra ni cambia de tamaño.
//
//   const v = prepararVentana(elemento, { alMinimizar(minima) {}, cuerpo, clave });
//   cuerpo: el elemento que crece en alto (por defecto .lienzo3d).
//   clave: nombre con que se guarda el tamaño (por defecto el id de la ventanita).
//   v.ampliar(true | false); v.minimizar(true | false);

const MIN_ANCHO = 240;
const MIN_ALTO = 160;

export function prepararVentana(ventana, { alMinimizar, cuerpo = ventana.querySelector('.lienzo3d'), clave = ventana.id } = {}) {
  const asa = ventana.querySelector('.asa');
  const contenedor = ventana.offsetParent ?? ventana.parentElement;
  let sitio = null; // { left, top } en px dentro del contenedor, si se ha movido
  const guardado = `ventana:${clave}`;
  let tam = null; // { ancho, alto } en px, si se ha cambiado el tamaño
  try { tam = JSON.parse(localStorage.getItem(guardado)) ?? null; } catch { tam = null; }

  const flota = () => getComputedStyle(ventana).position === 'absolute';
  const limitar = (left, top) => {
    const maxX = contenedor.clientWidth - ventana.offsetWidth;
    const maxY = contenedor.clientHeight - ventana.offsetHeight;
    return { left: Math.max(0, Math.min(maxX, left)), top: Math.max(0, Math.min(maxY, top)) };
  };
  const limitarTam = ({ ancho, alto }) => ({
    ancho: Math.max(MIN_ANCHO, Math.min(contenedor.clientWidth, ancho)),
    alto: Math.max(MIN_ALTO, Math.min(contenedor.clientHeight - (ventana.offsetHeight - (cuerpo?.offsetHeight ?? 0)), alto)),
  });
  const aplicar = () => {
    // Tamaño: solo cuando flota y no está ampliada (ampliada ocupa todo el visor).
    if (tam && flota() && !ventana.classList.contains('amplia')) {
      const t = limitarTam(tam);
      ventana.style.width = `${t.ancho}px`;
      if (cuerpo) cuerpo.style.height = `${t.alto}px`;
    } else {
      ventana.style.width = '';
      if (cuerpo) cuerpo.style.height = '';
    }
    if (sitio && !ventana.classList.contains('amplia')) {
      const { left, top } = limitar(sitio.left, sitio.top);
      Object.assign(ventana.style, { left: `${left}px`, top: `${top}px`, right: 'auto', bottom: 'auto' });
    } else {
      Object.assign(ventana.style, { left: '', top: '', right: '', bottom: '' });
    }
  };

  asa?.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button') || !flota() || ventana.classList.contains('amplia')) return;
    e.preventDefault();
    const inicio = { x: e.clientX, y: e.clientY, left: ventana.offsetLeft, top: ventana.offsetTop };
    ventana.classList.add('arrastrando');
    asa.setPointerCapture(e.pointerId);
    const mover = (ev) => {
      sitio = { left: inicio.left + ev.clientX - inicio.x, top: inicio.top + ev.clientY - inicio.y };
      aplicar();
    };
    const soltar = () => {
      ventana.classList.remove('arrastrando');
      asa.removeEventListener('pointermove', mover);
      asa.removeEventListener('pointerup', soltar);
      asa.removeEventListener('pointercancel', soltar);
    };
    asa.addEventListener('pointermove', mover);
    asa.addEventListener('pointerup', soltar);
    asa.addEventListener('pointercancel', soltar);
  });

  // Tirador de tamaño en la esquina inferior izquierda (la ventanita suele estar a la derecha).
  const tirador = document.createElement('span');
  tirador.className = 'tirador';
  tirador.title = 'Arrastra para cambiar el tamaño · doble clic: tamaño inicial';
  ventana.append(tirador);
  tirador.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !flota() || ventana.classList.contains('amplia') || ventana.classList.contains('minima')) return;
    e.preventDefault();
    const inicio = {
      x: e.clientX, y: e.clientY, left: ventana.offsetLeft, top: ventana.offsetTop,
      ancho: ventana.offsetWidth, alto: cuerpo?.offsetHeight ?? 0,
    };
    ventana.classList.add('redimensionando');
    tirador.setPointerCapture(e.pointerId);
    const mover = (ev) => {
      // El borde izquierdo sigue al puntero; el derecho se queda donde estaba.
      const t = limitarTam({ ancho: inicio.ancho - (ev.clientX - inicio.x), alto: inicio.alto + (ev.clientY - inicio.y) });
      const left = Math.max(0, inicio.left + inicio.ancho - t.ancho);
      tam = { ancho: inicio.left + inicio.ancho - left, alto: t.alto };
      sitio = { left, top: inicio.top };
      aplicar();
    };
    const soltar = () => {
      ventana.classList.remove('redimensionando');
      tirador.removeEventListener('pointermove', mover);
      tirador.removeEventListener('pointerup', soltar);
      tirador.removeEventListener('pointercancel', soltar);
      try { localStorage.setItem(guardado, JSON.stringify(tam)); } catch { /* sin almacenamiento: no pasa nada */ }
    };
    tirador.addEventListener('pointermove', mover);
    tirador.addEventListener('pointerup', soltar);
    tirador.addEventListener('pointercancel', soltar);
  });
  tirador.addEventListener('dblclick', () => {
    tam = null;
    sitio = null;
    try { localStorage.removeItem(guardado); } catch { /* nada */ }
    aplicar();
  });
  aplicar();

  // Si cambia el tamaño del visor, que la ventanita siga dentro.
  new ResizeObserver(aplicar).observe(contenedor);

  return {
    ampliar(si) {
      if (si) ventana.classList.remove('minima');
      ventana.classList.toggle('amplia', si);
      aplicar();
    },
    minimizar(si) {
      ventana.classList.toggle('minima', si);
      alMinimizar?.(si);
      aplicar();
    },
  };
}
