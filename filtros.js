// Portada: filtros de herramientas por especialidad, tecnología y tipología.
// Cada ficha lleva sus valores en data-especialidad, data-tecnologia y data-tipologia
// (varios separados por espacios). Dentro de una taxonomía los valores marcados
// suman (uno u otro); entre taxonomías restringen (uno y otro).
// Los filtros marcados se guardan en la dirección (?tecnologia=laser) para poder compartirla.
// Solo se muestran los valores que tiene alguna herramienta: el resto espera «en el banquillo»
// y aparece solo en cuanto una ficha lo use.

const TAXONOMIAS = [
  { clave: 'especialidad', nombre: 'Especialidad', valores: {
    producto: 'Producto', visual: 'Visual', interiores: 'Interiores', moda: 'Moda',
  } },
  { clave: 'tecnologia', nombre: 'Tecnología', valores: {
    impresion3d: 'Impresión 3D', laser: 'Láser', cnc: 'CNC', vinilo: 'Plotter de vinilo', textil: 'Bordado y textil',
  } },
  { clave: 'tipologia', nombre: 'Tipología', valores: {
    objeto: 'Objeto final', util: 'Útil de fabricación', evaluacion: 'Evaluación de archivos', prueba: 'Prueba de material',
  } },
];

const caja = document.getElementById('filtros');
const fichas = [...document.querySelectorAll('.herramientas .ficha[data-tecnologia]')];
const cuenta = document.getElementById('cuenta');
const limpiar = document.getElementById('limpiar');
const marcados = Object.fromEntries(TAXONOMIAS.map((t) => [t.clave, new Set()]));
const valoresDe = (ficha, clave) => (ficha.dataset[clave] || '').split(/\s+/).filter(Boolean);

// Lo que viene en la dirección
const params = new URLSearchParams(location.search);
for (const t of TAXONOMIAS) {
  for (const v of (params.get(t.clave) || '').split(',')) if (v in t.valores) marcados[t.clave].add(v);
}

// Etiquetas al pie de cada ficha
for (const ficha of fichas) {
  const linea = document.createElement('p');
  linea.className = 'etiquetas';
  linea.textContent = TAXONOMIAS.map((t) => valoresDe(ficha, t.clave).map((v) => t.valores[v] ?? v).join(' · ')).filter(Boolean).join(' / ');
  ficha.append(linea);
}

// Una fila de botones por taxonomía
const pie = caja.querySelector('.filtros-pie');
for (const t of TAXONOMIAS) {
  const grupo = document.createElement('div');
  grupo.className = 'grupo';
  grupo.setAttribute('role', 'group');
  grupo.setAttribute('aria-label', t.nombre);
  const nombre = document.createElement('span');
  nombre.className = 'nombre';
  nombre.textContent = t.nombre;
  const chips = document.createElement('div');
  chips.className = 'chips';
  for (const [v, texto] of Object.entries(t.valores)) {
    const n = fichas.filter((f) => valoresDe(f, t.clave).includes(v)).length;
    if (n === 0) continue; // en el banquillo
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.valor = v;
    b.innerHTML = `${texto}<small>${n}</small>`;
    b.addEventListener('click', () => {
      const s = marcados[t.clave];
      s.has(v) ? s.delete(v) : s.add(v);
      aplicar();
    });
    chips.append(b);
  }
  grupo.append(nombre, chips);
  caja.insertBefore(grupo, pie);
}

function aplicar() {
  let visibles = 0;
  for (const f of fichas) {
    const pasa = TAXONOMIAS.every((t) => {
      const s = marcados[t.clave];
      return s.size === 0 || valoresDe(f, t.clave).some((v) => s.has(v));
    });
    f.hidden = !pasa;
    if (pasa) visibles++;
  }
  for (const b of caja.querySelectorAll('.chips button')) {
    const clave = b.closest('.grupo').getAttribute('aria-label');
    const t = TAXONOMIAS.find((x) => x.nombre === clave);
    b.setAttribute('aria-pressed', String(marcados[t.clave].has(b.dataset.valor)));
  }
  const hayFiltro = TAXONOMIAS.some((t) => marcados[t.clave].size);
  limpiar.hidden = !hayFiltro;
  cuenta.textContent = visibles === 0
    ? 'Todavía no hay ninguna herramienta así. ¿La propones?'
    : `${visibles} ${visibles === 1 ? 'herramienta' : 'herramientas'}${hayFiltro ? ` de ${fichas.length}` : ''}`;
  const q = new URLSearchParams();
  for (const t of TAXONOMIAS) if (marcados[t.clave].size) q.set(t.clave, [...marcados[t.clave]].join(','));
  const busqueda = q.toString().replace(/%2C/g, ',');
  try { history.replaceState(null, '', busqueda ? `?${busqueda}` : location.pathname); } catch { /* sin dirección, sigue funcionando */ }
}

limpiar.addEventListener('click', () => {
  for (const s of Object.values(marcados)) s.clear();
  aplicar();
});

caja.hidden = false;
aplicar();
