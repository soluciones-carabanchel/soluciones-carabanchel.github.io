// Revisa STL: la página. El análisis va en analisis.js (en un Worker si se puede)
// y el veredicto en revision.js.
import { TECNOLOGIAS, CATEGORIAS, revisar } from './revision.js';

const $ = (id) => document.getElementById(id);
const form = $('formulario');
const ESCALAS = { mm: 1, cm: 10, m: 1000, pulg: 25.4 };
const num = (n, d = 0) => Number(n.toFixed(d)).toLocaleString('es-ES');
const mm = (n) => num(n, n < 10 ? 2 : 1);
const COLOR_ABIERTA = '#0057ff';

let buffer = null;    // el archivo tal cual
let resultado = null; // lo que devuelve analizar()
let visor = null;
let trabajador = null; // Worker, o false si el navegador no deja usarlo
let turno = 0;         // para descartar análisis viejos
let encuadrar = true;
let materialAntes = null;

function opciones() {
  const f = new FormData(form);
  return { unidad: f.get('unidad'), material: f.get('material'), vaso: f.get('vaso') === 'on' };
}

// ------------------------------------------------------------------
// Cargar y analizar

function cargar(buf, nombre) {
  buffer = buf;
  const kb = buf.byteLength / 1024;
  $('nombreArchivo').textContent = `${nombre} · ${kb > 1024 ? `${num(kb / 1024, 1)} MB` : `${num(kb)} KB`}`;
  encuadrar = true;
  analizarArchivo();
}

function analizarArchivo() {
  if (!buffer) return;
  const id = ++turno;
  const escala = ESCALAS[opciones().unidad] ?? 1;
  estado('Analizando…');
  if (trabajador === null) {
    try {
      trabajador = new Worker(new URL('./trabajador.js', import.meta.url), { type: 'module' });
      trabajador.onmessage = recibir;
      trabajador.onerror = (e) => { e.preventDefault?.(); trabajador.terminate(); trabajador = false; analizarArchivo(); };
    } catch {
      trabajador = false;
    }
  }
  if (trabajador) {
    trabajador.postMessage({ id, buffer: buffer.slice(0), escala });
  } else {
    // Sin Worker: en la propia página (se queda quieta unos segundos con archivos grandes).
    setTimeout(async () => {
      const { leerSTL, analizar } = await import('./analisis.js');
      try {
        recibir({ data: { id, resultado: analizar(leerSTL(buffer), { escala }) } });
      } catch (e) {
        recibir({ data: { id, error: e.message } });
      }
    }, 30);
  }
}

function recibir({ data }) {
  if (data.id !== turno) return;
  if (data.progreso) return estado(`Analizando… ${data.progreso.toLowerCase()}`);
  if (data.error) {
    resultado = null;
    $('veredicto').className = 'veredicto error';
    $('veredicto').textContent = 'No se ha podido leer';
    $('veredicto').hidden = false;
    $('mensajes').innerHTML = `<li class="error">${escapar(data.error)}</li>`;
    $('datos').hidden = true;
    return;
  }
  resultado = data.resultado;
  pintar();
}

function estado(texto) {
  const v = $('veredicto');
  v.className = 'veredicto pensando';
  v.textContent = texto;
  v.hidden = false;
}

// ------------------------------------------------------------------
// Mostrar el resultado

function pintar() {
  const op = opciones();
  const esResina = op.material === 'resina';
  const esArcilla = op.material === 'arcilla';
  // La resina no tiene modo vaso; la arcilla (JetClay) siempre va en modo vaso.
  if (esArcilla) $('vaso').checked = true;
  else if (materialAntes === 'arcilla') $('vaso').checked = false;
  materialAntes = op.material;
  $('vaso').disabled = esResina || esArcilla;
  $('ayudaVaso').hidden = esResina;
  $('ayudaVaso').textContent = esArcilla
    ? 'La JetClay imprime siempre en modo vaso: una sola pared en espiral, sin tapa, sin relleno y sin soportes.'
    : 'Una sola pared en espiral, sin tapa, sin relleno y sin soportes. Envía el cuerpo cerrado: el modo vaso lo activamos en el taller.';
  if (!resultado) return;
  const r = resultado;
  const rev = revisar(r, op);

  const v = $('veredicto');
  v.className = `veredicto ${rev.veredicto}`;
  v.innerHTML = `${rev.titulo}<small>${rev.vaso ? 'En modo vaso · ' : ''}${{ pla: 'PLA', petg: 'PETG', tpu: 'TPU', resina: 'Resina', arcilla: 'Arcilla' }[op.material]}</small>`;
  $('mensajes').innerHTML = rev.mensajes.map(([c, m]) => `<li class="${c}">${escapar(m)}</li>`).join('');

  const [tx, ty, tz] = r.caja.tam;
  $('resumen').innerHTML = [
    ['Medidas · mm', `${mm(tx)}×${mm(ty)}×${mm(tz)}`],
    ['Volumen', r.cerrada ? `${num(r.volumen / 1000, 1)} cm³` : '—'],
    ['Caras', num(r.caras)],
  ].map(([k, b]) => `<div class="dato"><span>${k}</span><b>${b}</b></div>`).join('');

  // ¿Dónde cabe?
  const tipo = esResina ? 'resina' : esArcilla ? 'ldm' : 'fdm';
  const filas = [...rev.maquinas].sort((a, b) => (b.tipo === tipo) - (a.tipo === tipo));
  $('maquinas').innerHTML = '<thead><tr><th>Impresora</th><th class="num">Volumen · mm</th><th>Cabe</th></tr></thead><tbody>' +
    filas.map((m) => `<tr class="${m.tipo === tipo ? '' : 'ajena'}"><td>${m.nombre}${m.uds > 1 ? ` <small>×${m.uds}</small>` : ''}<small>${TECNOLOGIAS[m.tipo]}${m.soloVaso ? ' · solo modo vaso' : ''}</small></td>` +
      `<td class="num">${m.diametro ? `Ø${m.diametro} × ${m.z}` : `${m.x} × ${m.y} × ${m.z}`}</td>` +
      `<td class="${m.cabe ? 'si' : 'no'}">${m.cabe ? '✓ Sí' : '✗ No'}</td></tr>`).join('') + '</tbody>';

  // Material y tiempo
  const e = rev.estimacion;
  $('estimacion').innerHTML = e
    ? `<tbody><tr><td>Material</td><td>≈ ${e.material}</td></tr>` +
      (e.tiempo ? `<tr><td>Tiempo</td><td>≈ ${e.tiempo}</td></tr>` : '') +
      (e.soporte ? `<tr><td>Soportes</td><td>+ ${e.soporte}<small>No incluidos arriba</small></td></tr>` : '') +
      `<tr><td colspan="2"><small>${e.nota} Orientativo: lo exacto lo da el laminador.</small></td></tr></tbody>`
    : '<tbody><tr><td><small>Sin estimación: la malla no está cerrada y su volumen no es fiable.</small></td></tr></tbody>';
  $('datos').hidden = false;
  $('inicio').hidden = true;

  // Leyenda: solo lo que aparece en la pieza
  const hay = new Set(rev.categorias);
  const piezas = CATEGORIAS.map((c, i) => [c, i]).filter(([, i]) => i === 0 || hay.has(i))
    .map(([c]) => `<span><i style="background:${c.color}"></i>${c.nombre}</span>`);
  $('leyenda').innerHTML = piezas.join('');
  $('leyenda').hidden = false;

  mostrar3D(rev);
}

async function mostrar3D(rev) {
  if (!visor) {
    try {
      const { crearVisor } = await import('../comun/visor3d.js');
      visor = crearVisor($('vista3d'), { fondo: '#f2f2ee' });
    } catch {
      $('vacio').innerHTML = 'No se ha podido cargar la vista 3D';
      return;
    }
  }
  $('vacio').hidden = true;
  $('botones3d').hidden = false;
  visor.mostrarMalla({
    posiciones: resultado.posiciones,
    categorias: rev.categorias,
    paleta: CATEGORIAS.map((c) => c.color),
    lineas: resultado.lineasAbiertas,
    colorLineas: COLOR_ABIERTA,
  }, { encuadrar });
  encuadrar = false;
}

function escapar(t) {
  return String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

// ------------------------------------------------------------------
// Eventos

$('archivo').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (f) cargar(await f.arrayBuffer(), f.name);
});

for (const zona of [$('soltar'), $('salida')]) {
  zona.addEventListener('dragover', (e) => { e.preventDefault(); zona.classList.add('encima'); });
  zona.addEventListener('dragleave', () => zona.classList.remove('encima'));
  zona.addEventListener('drop', async (e) => {
    e.preventDefault();
    zona.classList.remove('encima');
    const f = e.dataTransfer.files[0];
    if (f) cargar(await f.arrayBuffer(), f.name);
  });
}

$('ejemplos').addEventListener('click', async (e) => {
  const nombre = e.target.dataset?.ejemplo;
  if (!nombre) return;
  try {
    const res = await fetch(new URL(`ejemplos/${nombre}`, import.meta.url));
    if (!res.ok) throw new Error();
    cargar(await res.arrayBuffer(), nombre);
  } catch {
    $('mensajes').innerHTML = '<li class="error">No se ha podido cargar el ejemplo.</li>';
  }
});

form.addEventListener('change', (e) => {
  if (e.target.name === 'unidad') { encuadrar = true; analizarArchivo(); } else pintar();
});
$('encuadrar').addEventListener('click', () => visor?.encuadrar());

pintar();
