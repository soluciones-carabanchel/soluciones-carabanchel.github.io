// Uniones para CNC: interfaz. La geometría está en geometria.js y la exportación en exportar.js.
import { MATERIALES, FRESADORAS, materialesCNC, euros, notaGrosor } from '../../comun/materiales.js';
import { prepararUnidades } from '../../comun/unidades.js';
import { colocar } from '../../cajas/nesting.js';
import { piezasCruz, piezasPrueba, validar, ensamblarCruz, bloquesCNC, HOLGURAS_PRUEBA } from './geometria.js';
import { prepararVentana } from '../../comun/ventana.js';
import { aspectoDe } from '../../comun/materiales.js';
import { CAPAS, construirDibujo, corteFinal, aSVG, aDXF } from './exportar.js';

const $ = (id) => document.getElementById(id);
const f = $('f');
const fmt = (x) => (Math.round(x * 100) / 100).toLocaleString('es-ES');
const MATERIAL_INICIAL = 'chopo15';
let vista = 'plancha';
let hoja = 0; // plancha que se está descargando cuando hay varias
let ultimo = null; // { dibujo, prueba, nombre }
// Giros que la persona ha fijado pulsando piezas en el plano: { nombre: 'si' | 'no' }.
// El resto de piezas se recolocan solas para ocupar lo menos posible.
let girosFijados = {};

// --- Desplegables ---------------------------------------------------------------

function rellenarMateriales() {
  const grupos = {};
  for (const m of materialesCNC()) (grupos[m.tipo] ??= []).push(m);
  $('material').innerHTML = '<option value="propio">Retal o material propio (sin coste)</option>' +
    Object.entries(grupos).map(([tipo, ms]) => `<optgroup label="${tipo}">` +
      ms.map((m) => `<option value="${m.id}">${m.nombre}</option>`).join('') + '</optgroup>').join('');
  $('material').value = MATERIAL_INICIAL;
}

function rellenarMaquinas() {
  $('maquina').innerHTML = Object.entries(FRESADORAS).map(([id, q]) =>
    `<option value="${id}"${q.activa ? '' : ' disabled'}>${q.nombre} · ${q.cama.ancho} × ${q.cama.alto} mm${q.activa ? '' : ' (aún parada)'}</option>`).join('');
  $('maquina').value = 'teccam';
}

/**
 * Tableros para la fresadora como se colocan en Cut2D, con el 0,0 abajo a la izquierda:
 * el lado de 1220 o 1250 del tablero en horizontal (X) y el otro, sea cual sea, en vertical (Y).
 */
function cabeEnCama(ancho, alto, maquina) {
  const { ancho: W, alto: H } = maquina.cama;
  return (ancho <= W && alto <= H) || (ancho <= H && alto <= W);
}
function formatosCNC(material, maquina) {
  return material.formatos
    .map((fo) => {
      const ancho = [fo.ancho, fo.alto].find((l) => l >= 1200 && l <= 1250) ?? Math.max(fo.ancho, fo.alto);
      return { ...fo, ancho, alto: fo.ancho + fo.alto - ancho };
    })
    .filter((fo) => cabeEnCama(fo.ancho, fo.alto, maquina));
}

function rellenarFormatos(material, maquina) {
  const sel = $('formato');
  const formatos = material ? formatosCNC(material, maquina) : [];
  const clave = `${material?.id}|${maquina.nombre}`;
  if (sel.dataset.clave !== clave) {
    sel.dataset.clave = clave;
    const antes = sel.value;
    sel.innerHTML = '<option value="auto">La más barata en la que cabe</option>' +
      formatos.map((fo, i) => `<option value="${i}">${fo.ancho} × ${fo.alto} mm · ${euros(fo.precio)}</option>`).join('') +
      '<option value="otra">Otra medida (retal)</option>';
    sel.value = [...sel.options].some((o) => o.value === antes) ? antes : 'auto';
  }
  return formatos;
}

// --- Cálculo ----------------------------------------------------------------------

function leer() {
  const n = (k) => parseFloat(f.elements[k].value);
  const ent = (k) => Math.max(1, Math.min(20, Math.round(n(k)) || 1));
  return {
    largoX: n('largoX'), largoY: n('largoY'), alto: n('alto'), nX: ent('nX'), nY: ent('nY'),
    grosor: n('grosor'), holgura: n('holgura') || 0, fresa: n('fresa'),
    esquina: f.elements.esquina.value === 'tbone' && f.elements.hacia.value === 'lados' ? 'tboneLado' : f.elements.esquina.value,
    material: MATERIALES.find((m) => m.id === f.elements.material.value) ?? null,
    maquina: FRESADORAS[f.elements.maquina.value] ?? FRESADORAS.teccam,
    margen: Math.max(0, n('margen') || 0),
    separacion: Math.max(0, n('separacion') || 0),
    grupo: Math.max(1, Math.min(10, Math.round(n('grupo')) || 1)),
    final: f.elements.final.checked, grabar: f.elements.grabar.checked,
  };
}

/** Coloca las piezas en la plancha elegida o, en automático, en la más barata en la que caben. */
function elegirPlancha(cfg, piezas, sep) {
  const material = cfg.material;
  $('campoFormato').hidden = !material;
  const formatos = material ? rellenarFormatos(material, cfg.maquina) : [];
  const elegido = $('formato').value;
  const libre = !material || elegido === 'otra';
  $('campoPropia').hidden = !libre;
  if (libre) {
    const plancha = { ancho: parseFloat(f.elements.planchaAncho.value) || 0, alto: parseFloat(f.elements.planchaAlto.value) || 0, precio: null, libre: true };
    return { plancha, res: colocar(piezas, plancha.ancho, plancha.alto, cfg.margen, sep) };
  }
  if (!formatos.length) return { plancha: null, res: null };
  if (elegido !== 'auto') {
    const plancha = formatos[+elegido];
    return { plancha, res: colocar(piezas, plancha.ancho, plancha.alto, cfg.margen, sep) };
  }
  // Automático: lo que menos cuesta en total, aunque sean varias planchas;
  // a igual coste, menos planchas.
  let mejor = null;
  for (const plancha of formatos) {
    const res = colocar(piezas, plancha.ancho, plancha.alto, cfg.margen, sep);
    if (res.noCaben.length) continue;
    const coste = plancha.precio * res.planchas.length;
    if (!mejor || coste < mejor.coste || (coste === mejor.coste && res.planchas.length < mejor.res.planchas.length)) mejor = { plancha, res, coste };
  }
  if (mejor) return mejor;
  const plancha = [...formatos].sort((a, b) => b.ancho * b.alto - a.ancho * a.alto)[0];
  return { plancha, res: colocar(piezas, plancha.ancho, plancha.alto, cfg.margen, sep) };
}

let ultimaClave = '';
function calcular() {
  // El «change» que llega al salir de un campo repetiría el cálculo y volvería a dibujar
  // el plano justo cuando se pulsa una pieza: si nada ha cambiado, no se hace nada.
  const clave = JSON.stringify([[...new FormData(f)], girosFijados]);
  if (clave === ultimaClave) return;
  ultimaClave = clave;
  const cfg = leer();
  const mensajes = validar(cfg);
  $('notaGrosor').textContent = cfg.material ? notaGrosor(cfg.material, cfg.grosor) : 'Mide el tablero con el calibre y pon lo que dé.';
  $('notaEsquina').textContent = {
    dog: 'Vacía en diagonal: la esquina queda viva y la otra pieza entra hasta el fondo. Se ve poco desde fuera.',
    tbone: 'Vacía hacia el fondo de la ranura: no asoma por los lados. Mejor cuando la unión queda a la vista.',
    tboneLado: 'Vacía hacia los lados, a lo largo del fondo: la ranura no se alarga. Se ve en la cara de la pieza.',
    nada: `La fresa deja las esquinas redondas (radio ${fmt(cfg.fresa / 2)} mm): la otra pieza no entra hasta el fondo.`,
  }[cfg.esquina];
  $('campoHacia').hidden = f.elements.esquina.value !== 'tbone';

  const sep = cfg.separacion;
  if (cfg.grupo > 1 && sep >= cfg.fresa + 1 && sep < 1.5 * cfg.fresa + 2) mensajes.push({ tipo: 'aviso', texto: `El corte en línea sale ${fmt(cfg.fresa)} mm por cada lado del grupo: con ${fmt(sep)} mm de separación puede tocar la pieza de al lado. Pon al menos ${fmt(1.5 * cfg.fresa + 2)} mm.` });
  if (sep < cfg.fresa + 1) mensajes.push({ tipo: 'aviso', texto: `Separación de ${fmt(sep)} mm: con fresa de ${fmt(cfg.fresa)} mm la herramienta toca la pieza de al lado. Pon al menos ${fmt(cfg.fresa + 2)} mm.` });
  const hayError = mensajes.some((m) => m.tipo === 'error');
  let dibujos = [], plancha = null, piezas = [];
  if (!hayError) {
    piezas = piezasCruz(cfg);
    const bloques = bloquesCNC(piezas, cfg).map((b) => ({ ...b, giro: girosFijados[b.nombre] }));
    const r = elegirPlancha(cfg, bloques, sep);
    plancha = r.plancha;
    if (plancha?.libre && !cabeEnCama(plancha.ancho, plancha.alto, cfg.maquina)) {
      const { ancho: W, alto: H } = cfg.maquina.cama;
      mensajes.push({ tipo: 'aviso', texto: `Un tablero de ${fmt(plancha.ancho)} × ${fmt(plancha.alto)} mm no entra en la cama de la ${cfg.maquina.nombre} (${Math.min(W, H)} × ${Math.max(W, H)} mm).` });
    }
    if (!plancha || !r.res) {
      mensajes.push({ tipo: 'error', texto: 'Este material no se vende en un formato que entre en la fresadora.' });
    } else if (r.res.noCaben.some((p) => p.nombre in girosFijados)) {
      // un giro fijado que ya no cabe (p. ej. al alargar la pieza): se suelta y se vuelve a colocar
      for (const p of r.res.noCaben) delete girosFijados[p.nombre];
      ultimaClave = '';
      return calcular();
    } else if (r.res.noCaben.length) {
      mensajes.push({ tipo: 'error', texto: `No caben en la plancha: ${r.res.noCaben.map((p) => p.nombre).join(', ')}. Usa una plancha mayor o piezas más cortas.` });
    } else {
      dibujos = r.res.planchas.map((pl) => {
        const previo = construirDibujo(plancha, pl.colocadas);
        const fin = cfg.final ? corteFinal(plancha, previo.cajas, cfg.fresa) : null;
        const d = construirDibujo(plancha, pl.colocadas, { grabarNombres: cfg.grabar, final: fin });
        d.retal = fin?.retal ?? null;
        return d;
      });
      if (dibujos.length > 1) mensajes.push({ tipo: 'aviso', texto: `Hacen falta ${dibujos.length} planchas de ${plancha.ancho} × ${plancha.alto} mm: un DXF para cada una.` });
    }
  }

  // Prueba de ajuste: el peine y la tira, juntos en un trabajo pequeño.
  let prueba = null;
  if (cfg.grosor > 0 && cfg.fresa > 0 && cfg.grosor >= cfg.fresa) {
    const [peine, tira] = piezasPrueba(cfg);
    const m = 10;
    const colocadas = [{ pieza: peine, x: m, y: m, girada: false }, { pieza: tira, x: m, y: m + peine.h + Math.max(sep, cfg.fresa + 4), girada: false }];
    prueba = construirDibujo({ ancho: peine.w + 2 * m, alto: peine.h + Math.max(sep, cfg.fresa + 4) + tira.h + 2 * m }, colocadas);
    prueba.esPrueba = true;
  }

  if (!hayError && !mensajes.length) mensajes.push({ tipo: 'ok', texto: 'Pulsa una pieza para girarla 90°: las demás se recolocan. Antes de cortar, corta la prueba de ajuste.' });
  $('mensajes').innerHTML = mensajes.map((m) => `<li class="${m.tipo}">${m.texto}</li>`).join('');

  ultimo = { cfg, dibujos, prueba, piezas, plancha, error: hayError };
  if (visor) mostrar3D({ encuadrar: false });
  pintar();
  resumen(cfg, piezas, plancha, dibujos.length);
  tabla(cfg, piezas);
  detalle(cfg);
}

// --- Dibujo en pantalla ----------------------------------------------------------

function pintar() {
  const cont = $('plano');
  const ds = vista === 'prueba' ? (ultimo?.prueba ? [ultimo.prueba] : []) : (ultimo?.dibujos ?? []);
  const n = ds.length;
  $('bajarDXF').disabled = $('bajarSVG').disabled = !n;
  $('bajarDXF').textContent = vista === 'prueba' ? '↓ DXF de la prueba' : n > 1 ? `↓ ${n} DXF para Cut2D` : '↓ DXF para Cut2D';
  $('bajarSVG').textContent = n > 1 && vista !== 'prueba' ? `↓ ${n} SVG` : '↓ SVG';
  if (!n) { cont.innerHTML = ''; $('leyenda').innerHTML = ''; return; }
  // Todas a la misma escala, pegadas a la izquierda; si no caben a lo ancho, siguen debajo.
  const hueco = 16;
  const W = Math.max(200, cont.clientWidth);
  const Hmax = Math.max(320, Math.min(680, window.innerHeight * 0.72));
  const maxAncho = Math.max(...ds.map((d) => d.ancho)), maxAlto = Math.max(...ds.map((d) => d.alto));
  const k = Math.min(Hmax / maxAlto, W / maxAncho);
  cont.innerHTML = ds.map((d, i) => {
    const cab = vista === 'prueba' ? '' :
      `<figcaption><span>${n > 1 ? `Plancha ${i + 1}/${n} · ` : ''}${fmt(d.ancho)}×${fmt(d.alto)}</span>` +
      (n > 1 ? `<span><button type="button" class="cab-boton" data-bajar="dxf" data-hoja="${i}">↓ DXF</button> <button type="button" class="cab-boton" data-bajar="svg" data-hoja="${i}">↓ SVG</button></span>` : '') + '</figcaption>';
    return `<figure class="plancha-vista" style="width:${Math.floor(d.ancho * k)}px">${cab}${svgPlancha(d, i, d.ancho * k, d.alto * k)}</figure>`;
  }).join('');
  cont.style.gap = `${hueco}px`;
  $('soltarGiros').hidden = vista === 'prueba' || !Object.keys(girosFijados).length;
  const usadas = Object.keys(CAPAS).filter((c) => ds.some((d) => d.entidades.some((e) => e.capa === c)));
  $('leyenda').innerHTML = usadas.map((c) => `<span><i style="background:${CAPAS[c].color}"></i>${CAPAS[c].dxf}</span>`).join('');
}

function svgPlancha(d, i, w, h) {
  const m = Math.max(d.ancho, d.alto) * 0.01;
  const camino = (e) => e.pts.map(([x, y], j) => `${j ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('') + (e.cerrada ? 'Z' : '');
  let s = `<rect x="0" y="0" width="${d.ancho}" height="${d.alto}" fill="${d.esPrueba ? '#fff' : '#f3eee2'}" stroke="#999" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  if (d.retal) {
    const { x: rx, y: ry } = d.retal;
    s += `<rect x="${rx}" y="${ry}" width="${d.retal.ancho}" height="${d.retal.alto}" fill="url(#rayado${i})"/>`;
    const tam = Math.min(d.retal.ancho, d.retal.alto) / 8;
    s += `<text x="${rx + d.retal.ancho / 2}" y="${ry + d.retal.alto / 2}" font-size="${Math.min(tam, 40)}" text-anchor="middle" dominant-baseline="middle" fill="#888" font-family="IBM Plex Mono, monospace">RETAL ${Math.round(d.retal.ancho)} × ${Math.round(d.retal.alto)}</text>`;
  }
  for (const e of d.entidades) {
    const c = CAPAS[e.capa];
    const discontinua = e.capa === 'final' ? ' stroke-dasharray="8 5"' : '';
    const pz = e.pieza && !d.esPrueba ? ` class="pieza" data-pieza="${e.pieza}"` : '';
    const relleno = e.capa === 'pasante' ? 'rgba(0,160,200,.18)' : e.cerrada ? '#fff' : 'none';
    const raton = e.pieza ? '' : ' pointer-events="none"';
    s += `<path${pz}${raton} d="${camino(e)}" fill="${relleno}" stroke="${c.color}" stroke-width="1.4" vector-effect="non-scaling-stroke"${discontinua}/>`;
  }
  // El perímetro exterior es cerrado y pasa por debajo de las ranuras: se repasa encima,
  // fino y discontinuo, para que se vea que sigue entero.
  for (const e of d.entidades) if (e.capa === 'exterior') {
    s += `<path pointer-events="none" d="${camino(e)}" fill="none" stroke="${CAPAS.exterior.color}" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>`;
  }
  if (!d.esPrueba && !ultimo.cfg.grabar) {
    for (const c of d.cajas) for (const et of c.etiquetas) {
      const fija = c.nombre in girosFijados;
      s += `<text x="${et.x}" y="${et.y}" font-size="${et.tam}" text-anchor="middle" dominant-baseline="middle" fill="${fija ? '#ff2e93' : '#bbb'}" font-family="IBM Plex Mono, monospace" pointer-events="none">${et.nombre}${fija ? ' ↻' : ''}</text>`;
    }
  }
  // origen del DXF: abajo a la izquierda, como en Cut2D
  const k = Math.max(d.ancho, d.alto) * 0.04;
  s += `<g pointer-events="none" stroke="#ff2e93" stroke-width="2" vector-effect="non-scaling-stroke" fill="none"><path d="M0 ${d.alto}h${k}M0 ${d.alto}v${-k}"/></g>` +
    `<text x="${k * 0.15}" y="${d.alto - k * 0.25}" font-size="${k * 0.32}" fill="#ff2e93" font-family="IBM Plex Mono, monospace" pointer-events="none">0,0</text>`;
  return `<svg viewBox="${-m} ${-m} ${d.ancho + 2 * m} ${d.alto + 2 * m}" width="${Math.floor(w)}" height="${Math.floor(h)}" aria-label="Plancha ${i + 1}">` +
    `<defs><pattern id="rayado${i}" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="12" height="12" fill="#f3eee2"/><line x1="0" y1="0" x2="0" y2="12" stroke="#d8d0bd" stroke-width="4"/></pattern></defs>${s}</svg>`;
}

const buscarCaja = (nombre) => {
  for (const d of ultimo?.dibujos ?? []) { const c = d.cajas.find((x) => x.nombre === nombre); if (c) return c; }
  return null;
};

function resumen(cfg, piezas, plancha, n = 1) {
  const w = cfg.grosor + 2 * cfg.holgura;
  const datos = [
    ['Ranura', `${fmt(w)}×${fmt(cfg.alto / 2)}`],
    ['Piezas', String(piezas.length || '—')],
    ['Plancha', plancha ? `${n > 1 ? `${n} × ` : ''}${plancha.ancho}×${plancha.alto}` : '—'],
  ];
  if (plancha?.precio != null && n) datos.push(['Coste', euros(plancha.precio * n)]);
  $('resumen').innerHTML = datos.map(([a, b]) => `<div class="dato"><span>${a}</span><b>${b}</b></div>`).join('');
}

function tabla(cfg, piezas) {
  if (!piezas.length) { $('tabla').innerHTML = ''; return; }
  const filas = [
    ['X01' + (cfg.nX > 1 ? `–X${String(cfg.nX).padStart(2, '0')}` : ''), cfg.largoX, cfg.nY, cfg.nX, 'hacia arriba'],
    ['Y01' + (cfg.nY > 1 ? `–Y${String(cfg.nY).padStart(2, '0')}` : ''), cfg.largoY, cfg.nX, cfg.nY, 'hacia abajo'],
  ];
  $('tabla').innerHTML = `<thead><tr><th>Pieza</th><th class="num">Medida (mm)</th><th class="num">Ranuras</th><th>Se monta con las ranuras</th><th class="num">Uds.</th></tr></thead><tbody>` +
    filas.map(([n, L, r, u, s]) => `<tr><td>${n}</td><td class="num">${fmt(L)} × ${fmt(cfg.alto)}</td><td class="num">${r}</td><td>${s}</td><td class="num">${u}</td></tr>`).join('') +
    `</tbody><tfoot><tr><td colspan="5" style="color:var(--suave);font-size:13px;padding-top:10px">Ranuras de ${fmt(cfg.grosor + 2 * cfg.holgura)} mm de ancho (grosor ${fmt(cfg.grosor)} + ${fmt(cfg.holgura)} de holgura a cada lado) y ${fmt(cfg.alto / 2)} mm de fondo, con fresa de ${fmt(cfg.fresa)} mm. Prueba de ajuste: holguras de ${HOLGURAS_PRUEBA.map(fmt).join(', ')} mm a cada lado.</td></tr></tfoot>`;
}

/** Esquina de una ranura muy ampliada, con la fresa dibujada donde vacía. */
function detalle(cfg) {
  const r = cfg.fresa / 2, w = cfg.grosor + 2 * cfg.holgura;
  if (!(r > 0) || !(w > 0)) { $('detalle').innerHTML = ''; return; }
  const vb = Math.max(6, r * 2.4);
  const k = Math.SQRT2 * r;
  const fondo = vb * 0.4; // y de la esquina, en el sistema del detalle
  const y0 = fondo - 3 * vb;
  const tramo = cfg.esquina === 'dog' ? `L0,${fondo - k} A${r},${r} 0 0 0 ${k},${fondo}`
    : cfg.esquina === 'tbone' ? `L0,${fondo} A${r},${r} 0 0 0 ${2 * r},${fondo}`
    : cfg.esquina === 'tboneLado' ? `L0,${fondo - 2 * r} A${r},${r} 0 0 0 0,${fondo}`
    : `L0,${fondo - r} A${r},${r} 0 0 0 ${r},${fondo}`;
  const centro = cfg.esquina === 'dog' ? [r / Math.SQRT2, fondo - r / Math.SQRT2]
    : cfg.esquina === 'tbone' ? [r, fondo] : cfg.esquina === 'tboneLado' ? [0, fondo - r] : [r, fondo - r];
  const x0 = -vb * 0.6;
  let s = `<rect x="${x0}" y="${-vb}" width="${4 * vb}" height="${2 * vb}" fill="#fff"/>`;
  s += `<path d="M${x0 - 1},${y0} L0,${y0} ${tramo} L${3 * vb},${fondo} L${3 * vb},${3 * vb} L${x0 - 1},${3 * vb} Z" fill="#ead9b0" stroke="#00c000" stroke-width="${vb / 30}"/>`;
  s += `<circle cx="${centro[0]}" cy="${centro[1]}" r="${r}" fill="rgba(255,46,147,.25)" stroke="#ff2e93" stroke-width="${vb / 45}" stroke-dasharray="${vb / 12} ${vb / 20}"/>`;
  s += `<circle cx="${centro[0]}" cy="${centro[1]}" r="${vb / 26}" fill="#ff2e93"/>`;
  s += `<path d="M0,${y0} L0,${fondo} L${3 * vb},${fondo}" fill="none" stroke="#000" stroke-width="${vb / 60}" stroke-dasharray="${vb / 18} ${vb / 22}"/>`;
  $('detalle').setAttribute('viewBox', `${x0} ${-vb * 0.6} ${3 * vb} ${1.55 * vb}`);
  $('detalle').setAttribute('preserveAspectRatio', 'xMidYMid slice');
  $('detalle').innerHTML = s;
  $('notaDetalle').textContent = `Fresa de ${fmt(cfg.fresa)} mm (rosa). Puntos: la esquina viva que necesita la otra pieza.`;
}

// --- Descargas -----------------------------------------------------------------------

function nombreArchivo(ext) {
  const c = ultimo.cfg;
  if (vista === 'prueba') return `prueba-ajuste-${fmt(c.grosor)}mm-fresa${fmt(c.fresa)}.${ext}`.replace(/,/g, '_');
  const n = ultimo.dibujos.length;
  return `uniones-cruz-${c.largoX}x${c.largoY}x${c.alto}-${c.nX}x${c.nY}${n > 1 ? `-plancha${hoja + 1}de${n}` : ''}.${ext}`;
}

function descargar(contenido, tipo, nombre) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function bajar(tipo, i) {
  const d = vista === 'prueba' ? ultimo.prueba : ultimo.dibujos[i];
  if (!d) return;
  hoja = i;
  if (tipo === 'dxf') descargar(aDXF(d), 'application/dxf', nombreArchivo('dxf'));
  else descargar(aSVG(d, 'Uniones para CNC · Soluciones Carabanchel'), 'image/svg+xml', nombreArchivo('svg'));
}
/** Desde la barra: la prueba o todas las planchas, una tras otra. */
async function bajarTodas(tipo) {
  const n = vista === 'prueba' ? 1 : ultimo.dibujos.length;
  for (let i = 0; i < n; i++) {
    bajar(tipo, i);
    if (i < n - 1) await new Promise((r) => setTimeout(r, 400));
  }
}
$('bajarDXF').addEventListener('click', () => bajarTodas('dxf'));
$('bajarSVG').addEventListener('click', () => bajarTodas('svg'));
$('plano').addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-bajar]');
  if (b) bajar(b.dataset.bajar, +b.dataset.hoja);
});
let anchoAntes = 0;
new ResizeObserver(() => {
  const w = $('plano').clientWidth;
  if (ultimo && Math.abs(w - anchoAntes) > 4) { anchoAntes = w; pintar(); }
}).observe($('plano'));

// --- Vista 3D (three.js solo se descarga si alguien la abre) ------------------------

let visor = null, cargando = null;
function mostrar3D(op) {
  if (!visor || !ultimo) return;
  const c = ultimo.cfg;
  visor.mostrar(ultimo.error ? [] : ensamblarCruz(c).map((p) => ({ ...p, acabado: aspectoDe(c.material) })), op);
  visor.despiece($('despiece').value);
}
function abrir3D() {
  if (cargando) return cargando;
  const contenedor = $('vista3d');
  cargando = (async () => {
    $('abrir3d').remove();
    try {
      const { crearVisor } = await import('../../comun/visor3d.js');
      visor = crearVisor(contenedor, { fondo: '#f2f2ee' });
    } catch (e) {
      contenedor.innerHTML = '<p class="visor3d-aviso">No se ha podido cargar la vista 3D.</p>';
      console.error(e);
      return;
    }
    mostrar3D({ encuadrar: true });
  })();
  return cargando;
}
const ICONO_AMPLIAR = '<svg class="icono-ventana" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 13L13 3M8.5 3H13V7.5M3 8.5V13H7.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
const ICONO_REDUCIR = '<svg class="icono-ventana" viewBox="0 0 16 16" aria-hidden="true"><path d="M14 2L9.5 6.5M9.5 2.5V6.5H13.5M2 14L6.5 9.5M2.5 9.5H6.5V13.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
async function ampliar3D(amplia) {
  if (amplia && $('ventana3d').classList.contains('minima')) ventana.minimizar(false);
  ventana.ampliar(amplia);
  $('ampliar3d').setAttribute('aria-expanded', String(amplia));
  $('ampliar3d').innerHTML = amplia ? `${ICONO_REDUCIR} Reducir` : `${ICONO_AMPLIAR} Ampliar`;
  if (amplia) await abrir3D();
  else if (Number($('despiece').value) > 0) { $('despiece').value = 0; visor?.despiece(0); }
  requestAnimationFrame(() => visor?.encuadrar());
}
const ventana = prepararVentana($('ventana3d'), {
  alMinimizar: (minima) => {
    $('minimizar3d').setAttribute('aria-expanded', String(!minima));
    $('minimizar3d').textContent = minima ? '+' : '–';
    $('minimizar3d').setAttribute('aria-label', minima ? 'Mostrar la vista 3D' : 'Minimizar la vista 3D');
    if (minima && $('ventana3d').classList.contains('amplia')) ampliar3D(false);
  },
});
$('minimizar3d').addEventListener('click', () => ventana.minimizar(!$('ventana3d').classList.contains('minima')));
$('abrir3d').addEventListener('click', abrir3D);
$('ampliar3d').addEventListener('click', () => ampliar3D(!$('ventana3d').classList.contains('amplia')));
$('despiece').addEventListener('input', (e) => visor?.despiece(e.target.value));
$('encuadrar').addEventListener('click', () => visor?.encuadrar());
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('ventana3d').classList.contains('amplia')) ampliar3D(false);
});

// --- Eventos -------------------------------------------------------------------------

for (const b of document.querySelectorAll('.pestana-vista')) {
  b.addEventListener('click', () => {
    vista = b.dataset.vista;
    for (const o of document.querySelectorAll('.pestana-vista')) o.setAttribute('aria-pressed', String(o === b));
    pintar();
  });
}

// Nesting en directo: al pulsar una pieza se gira 90° y se queda así; las demás se recolocan.
$('plano').addEventListener('click', (e) => {
  const nombre = e.target.closest?.('[data-pieza]')?.dataset.pieza;
  const caja = nombre && buscarCaja(nombre);
  if (!caja) return;
  girosFijados[nombre] = caja.girada ? 'no' : 'si';
  calcular();
  const ahora = buscarCaja(nombre);
  if (!ahora || ahora.girada === caja.girada) {
    // no cabe girada: se deja como estaba
    delete girosFijados[nombre];
    calcular();
    $('mensajes').insertAdjacentHTML('afterbegin', `<li class="aviso">${nombre} no cabe girada en esta plancha.</li>`);
  }
});
$('soltarGiros').addEventListener('click', () => { girosFijados = {}; calcular(); });

$('material').addEventListener('change', () => {
  const m = MATERIALES.find((x) => x.id === $('material').value);
  if (m) f.elements.grosor.value = m.grosor;
});

$('deCero').addEventListener('click', () => {
  f.reset();
  girosFijados = {};
  $('material').value = MATERIAL_INICIAL;
  $('maquina').value = 'teccam';
  $('formato').value = 'auto';
  calcular();
});

f.addEventListener('input', calcular);
f.addEventListener('change', calcular);

rellenarMateriales();
rellenarMaquinas();
prepararUnidades(f);
calcular();
