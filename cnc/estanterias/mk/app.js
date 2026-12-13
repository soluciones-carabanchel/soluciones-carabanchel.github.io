// Estantería MK: interfaz. La geometría está en geometria.js; la exportación y el dibujo
// de las planchas se comparten con Uniones para CNC (../../uniones/exportar.js).
import { MATERIALES, FRESADORAS, materialesCNC, formatosCNC, euros, notaGrosor } from '../../../comun/materiales.js';
import { prepararUnidades } from '../../../comun/unidades.js';
import { colocar } from '../../../cajas/nesting.js';
import { piezas as piezasMueble, bloques, validar, ensamblar, huecos, medidaTrasera, refuerzos, zBaldas, piezasPrueba } from './geometria.js';
import { prepararVentana } from '../../../comun/ventana.js';
import { aspectoDe } from '../../../comun/materiales.js';
import { CAPAS, capasDe, construirDibujo, corteFinal, aSVG, aDXF } from '../../uniones/exportar.js';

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
  const nh = Math.max(1, Math.min(12, Math.round(n('huecos')) || 1));
  return {
    alto: n('alto'), ancho: n('ancho'), fondo: n('fondo'),
    huecos: nh, modo: f.elements.modo.value,
    alturas: Array.from({ length: nh - 1 }, (_, i) => parseFloat(f.elements[`hueco${i + 1}`]?.value)),
    grosor: n('grosor'), holgura: n('holgura') || 0, fresa: n('fresa'),
    rebajeFrontal: n('rebajeFrontal') || 0, rebajeFondo: n('rebajeFondo') || 0,
    altoRefuerzo: n('altoRefuerzo'), trasera: n('trasera') || 5,
    pestanas: Math.max(2, Math.min(8, Math.round(n('pestanas')) || 4)), pocket: n('pocket') || 0,
    esquina: f.elements.esquina.value, hacia: f.elements.hacia.value,
    material: MATERIALES.find((m) => m.id === f.elements.material.value) ?? null,
    maquina: FRESADORAS[f.elements.maquina.value] ?? FRESADORAS.teccam,
    margen: Math.max(0, n('margen') || 0),
    separacion: Math.max(0, n('separacion') || 0),
    juntar: f.elements.juntar.checked,
    final: f.elements.final.checked, grabar: f.elements.grabar.checked,
  };
}

/** Campos de las alturas a mano: uno por hueco menos el último, que es lo que queda. */
function camposHuecos(cfg) {
  const lista = $('listaHuecos');
  const mano = cfg.modo === 'mano';
  const quiere = mano ? cfg.huecos : 0;
  if (lista.children.length !== quiere) {
    const antes = [...lista.querySelectorAll('input[name^="hueco"]')].map((i) => i.value);
    const iguales = huecos({ ...cfg, modo: 'iguales' })[0];
    let html = '';
    for (let i = 0; i < quiere; i++) {
      const ultimo = i === quiere - 1;
      const v = antes[i] ?? (Math.round(iguales * 10) / 10);
      html += ultimo
        ? `<label>Hueco ${i + 1} · arriba <span class="unidad"><input type="number" id="huecoResto" value="" readonly tabindex="-1"></span></label>`
        : `<label>Hueco ${i + 1} <span class="unidad"><input type="number" name="hueco${i + 1}" value="${v}" min="20" step="1" inputmode="decimal"></span></label>`;
    }
    lista.innerHTML = html;
    if (quiere) prepararUnidades(lista);
    return true;
  }
  return false;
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
  if (camposHuecos(leer())) ultimaClave = '';
  const clave = JSON.stringify([[...new FormData(f)], girosFijados]);
  if (clave === ultimaClave) return;
  ultimaClave = clave;
  const cfg = leer();
  const mensajes = validar(cfg);
  const hs = huecos(cfg);
  if ($('huecoResto')) $('huecoResto').value = fmt(hs.at(-1));
  $('notaHuecos').textContent = cfg.modo === 'iguales'
    ? `Altura libre entre baldas: ${fmt(hs[0])} mm (${cfg.huecos} hueco${cfg.huecos > 1 ? 's' : ''}, ${cfg.huecos - 1} balda${cfg.huecos === 2 ? '' : 's'}).`
    : `Alturas libres de abajo arriba. La de arriba es lo que queda hasta el techo: ${fmt(hs.at(-1))} mm.`;
  $('notaGrosor').textContent = cfg.material ? notaGrosor(cfg.material, cfg.grosor) : 'Mide el tablero con el calibre y pon lo que dé.';
  $('campoHacia').hidden = cfg.esquina !== 'tbone';
  $('notaEsquina').textContent = {
    dog: 'Las esquinas interiores (mortajas, muescas, raíz de las lengüetas y rebajes) se vacían en diagonal con la fresa: las piezas entran hasta el fondo.',
    tbone: cfg.hacia === 'lados'
      ? 'T-bone hacia los lados: el círculo va sobre la pared corta de cada esquina (los costados de muescas y lengüetas, los extremos de las mortajas).'
      : 'T-bone hacia el fondo: el círculo va sobre la pared larga de cada esquina (el fondo de muescas, el canto junto a las lengüetas, los lados largos de las mortajas).',
    nada: `Sin vaciar: la fresa deja las esquinas redondas (radio ${fmt(cfg.fresa / 2)} mm). Habría que añadir los dog-bones en Cut2D.`,
  }[cfg.esquina];

  const sep = cfg.separacion;
  if (sep < cfg.fresa + 1) mensajes.push({ tipo: 'aviso', texto: `Separación de ${fmt(sep)} mm: con fresa de ${fmt(cfg.fresa)} mm la herramienta toca la pieza de al lado. Pon al menos ${fmt(cfg.fresa + 2)} mm.` });
  else if (cfg.juntar && sep < 1.5 * cfg.fresa + 2) mensajes.push({ tipo: 'aviso', texto: `El corte en la línea sale ${fmt(cfg.fresa)} mm por cada lado: con ${fmt(sep)} mm de separación puede tocar la pieza de al lado. Pon al menos ${fmt(1.5 * cfg.fresa + 2)} mm.` });
  const hayError = mensajes.some((m) => m.tipo === 'error');
  let dibujos = [], plancha = null, piezas = [];
  if (!hayError) {
    piezas = piezasMueble(cfg);
    const bs = bloques(cfg, { juntar: cfg.juntar }).map((b) => ({ ...b, giro: girosFijados[b.nombre] }));
    const r = elegirPlancha(cfg, bs, sep);
    plancha = r.plancha;
    if (plancha?.libre && !cabeEnCama(plancha.ancho, plancha.alto, cfg.maquina)) {
      const { ancho: W, alto: H } = cfg.maquina.cama;
      mensajes.push({ tipo: 'aviso', texto: `Un tablero de ${fmt(plancha.ancho)} × ${fmt(plancha.alto)} mm no entra en la cama de la ${cfg.maquina.nombre} (${Math.min(W, H)} × ${Math.max(W, H)} mm).` });
    }
    if (!plancha || !r.res) {
      mensajes.push({ tipo: 'error', texto: 'Este material no se vende en un formato que entre en la fresadora.' });
    } else if (r.res.noCaben.some((p) => p.nombre in girosFijados)) {
      for (const p of r.res.noCaben) delete girosFijados[p.nombre];
      ultimaClave = '';
      return calcular();
    } else if (r.res.noCaben.length) {
      mensajes.push({ tipo: 'error', texto: `No caben en la plancha: ${r.res.noCaben.map((p) => p.nombre).join(', ')}. Usa una plancha mayor${cfg.juntar ? ' o no juntes las piezas' : ''}.` });
    } else {
      dibujos = r.res.planchas.map((pl) => {
        const previo = construirDibujo(plancha, pl.colocadas);
        const fin = cfg.final ? corteFinal(plancha, previo.cajas, cfg.fresa) : null;
        const d = construirDibujo(plancha, pl.colocadas, { grabarNombres: cfg.grabar, final: fin, tablero: true });
        d.retal = fin?.retal ?? null;
        return d;
      });
      if (dibujos.length > 1) mensajes.push({ tipo: 'aviso', texto: `Hacen falta ${dibujos.length} planchas de ${plancha.ancho} × ${plancha.alto} mm: un DXF para cada una.` });
    }
  }

  // Prueba de ajuste: mortajas con cada holgura y una lengüeta, en un trabajo pequeño.
  let prueba = null;
  if (!hayError && cfg.grosor > 0 && cfg.fresa > 0) {
    const [peine, tira] = piezasPrueba(cfg);
    const m = 10, s2 = Math.max(sep, cfg.fresa + 4);
    const colocadas = [{ pieza: peine, x: m, y: m, girada: false }, { pieza: tira, x: m, y: m + peine.h + s2, girada: false }];
    prueba = construirDibujo({ ancho: peine.w + 2 * m, alto: peine.h + s2 + tira.h + 2 * m }, colocadas);
    prueba.esPrueba = true;
  }

  if (!hayError && !mensajes.length) mensajes.push({ tipo: 'ok', texto: 'Pulsa un bloque de piezas para girarlo 90°: los demás se recolocan. Antes de cortar, corta la prueba de ajuste.' });
  $('mensajes').innerHTML = mensajes.map((m) => `<li class="${m.tipo}">${m.texto}</li>`).join('');

  ultimo = { cfg, dibujos, prueba, piezas, plancha, error: hayError };
  if (visor) mostrar3D({ encuadrar: false });
  pintar();
  resumen(cfg, piezas, plancha, dibujos.length);
  tabla(cfg, piezas);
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
  $('leyenda').innerHTML = capasDe(ds).map((c) => `<span><i style="background:${c.color}"></i>${c.dxf}</span>`).join('');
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
    if (e.capa === 'tablero') continue;
    const c = CAPAS[e.capa];
    const discontinua = e.capa === 'final' ? ' stroke-dasharray="8 5"' : '';
    const pz = e.pieza && !d.esPrueba ? ` class="pieza" data-pieza="${e.pieza}"` : '';
    const relleno = e.capa === 'pasante' || e.capa === 'cajeado' ? 'rgba(0,160,200,.18)' : e.cerrada ? '#fff' : 'none';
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
  const t = medidaTrasera(cfg);
  const datos = [
    ['Piezas', String(piezas.length || '—')],
    ['Plancha', plancha ? `${n > 1 ? `${n} × ` : ''}${plancha.ancho}×${plancha.alto}` : '—'],
    ['Trasera', `${fmt(t.ancho)}×${fmt(t.alto)}`],
  ];
  if (plancha?.precio != null && n) datos.push(['Coste', euros(plancha.precio * n)]);
  $('resumen').innerHTML = datos.map(([a, b]) => `<div class="dato"><span>${a}</span><b>${b}</b></div>`).join('');
}

function tabla(cfg, piezas) {
  if (!piezas.length) { $('tabla').innerHTML = ''; return; }
  const e = cfg.grosor;
  const nb = zBaldas(cfg).length, nr = refuerzos(cfg).length;
  const b = piezas.find((p) => p.clave === 'B1');
  const r = piezas.find((p) => p.clave === 'R1');
  const t = medidaTrasera(cfg);
  const filas = [
    ['LI, LD', 'Laterales (en espejo)', `${fmt(cfg.fondo)} × ${fmt(cfg.alto)}`, fmt(e), 2, 'Rebaje trasero de ' + fmt(cfg.pocket) + ' mm y mortajas de las baldas'],
    ['S, T', 'Suelo y techo', `${fmt(cfg.ancho)} × ${fmt(cfg.fondo)}`, fmt(e), 2, `${cfg.pestanas} lengüetas en cada esquina y rebaje trasero`],
  ];
  if (nb) filas.push([nb > 1 ? `B1–B${nb}` : 'B1', 'Baldas', `${fmt(b.w)} × ${fmt(b.h)}`, fmt(e), nb, `Lengüetas de ${fmt(e + cfg.holgura)} mm que atraviesan los laterales`]);
  filas.push([`R1–R${nr}`, 'Refuerzos traseros', `${fmt(r.w)} × ${fmt(r.h)}`, fmt(e), nr, 'Entran en el rebaje de los laterales']);
  filas.push(['—', 'Trasera (aparte)', `${fmt(t.ancho)} × ${fmt(t.alto)}`, fmt(cfg.trasera), 1, 'Medida del rebaje: réstale un poco para que entre']);
  const hs = huecos(cfg);
  $('tabla').innerHTML = `<thead><tr><th>Clave</th><th>Pieza</th><th class="num">Medida (mm)</th><th class="num">Grosor</th><th class="num">Uds.</th><th>Notas</th></tr></thead><tbody>` +
    filas.map(([c, n, m, g, u, x]) => `<tr><td>${c}</td><td>${n}</td><td class="num">${m}</td><td class="num">${g}</td><td class="num">${u}</td><td>${x}</td></tr>`).join('') +
    `</tbody><tfoot><tr><td colspan="6" style="color:var(--suave);font-size:13px;padding-top:10px">Huecos de abajo arriba (altura libre): ${hs.map(fmt).join(' · ')} mm. Holgura de ${fmt(cfg.holgura)} mm a cada lado en mortajas y muescas. Fresa de ${fmt(cfg.fresa)} mm.</td></tr></tfoot>`;
}

// --- Descargas -----------------------------------------------------------------------

function nombreArchivo(ext) {
  const c = ultimo.cfg;
  const n = ultimo.dibujos.length;
  if (vista === 'prueba') return `estanteria-mk-prueba-ajuste-${fmt(c.grosor)}mm-fresa${fmt(c.fresa)}.${ext}`.replace(/,/g, '_');
  return `estanteria-mk-${c.alto}x${c.ancho}x${c.fondo}-${c.huecos}huecos${n > 1 ? `-plancha${hoja + 1}de${n}` : ''}.${ext}`;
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
  else descargar(aSVG(d, 'Estantería MK · Soluciones Carabanchel'), 'image/svg+xml', nombreArchivo('svg'));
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

let visor = null, cargando = null, THREE = null, cotas = null;
function mostrar3D(op) {
  if (!visor || !ultimo) return;
  const c = ultimo.cfg;
  visor.mostrar(ultimo.error ? [] : ensamblar(c).map((p) => (p.color ? p : { ...p, acabado: aspectoDe(c.material) })), op);
  ponerCotas();
  visor.despiece($('despiece').value);
}

// --- Cotas en el 3D: medidas generales y altura libre de cada hueco --------------------

const V = (p) => new THREE.Vector3(...p);

function lienzoTexto(texto, { color = '#000', fondo = null, peso = 600 } = {}) {
  const lienzo = document.createElement('canvas');
  const px = 96;
  const ctx = lienzo.getContext('2d');
  const fuente = `${peso} ${px}px "IBM Plex Mono", monospace`;
  ctx.font = fuente;
  const w = Math.ceil(ctx.measureText(texto).width) + (fondo ? px * 0.7 : px * 0.1);
  lienzo.width = w; lienzo.height = Math.round(px * (fondo ? 1.45 : 1.15));
  ctx.font = fuente;
  if (fondo) { ctx.fillStyle = fondo; ctx.fillRect(0, 0, lienzo.width, lienzo.height); }
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(texto, lienzo.width / 2, lienzo.height / 2 + px * 0.05);
  const tex = new THREE.CanvasTexture(lienzo);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { tex, aspecto: lienzo.width / lienzo.height };
}

/** Texto que mira siempre a la cámara. */
function textoSprite(g, texto, centro, alto, op) {
  const { tex, aspecto } = lienzoTexto(texto, op);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sp.scale.set(alto * aspecto, alto, 1);
  sp.position.copy(centro);
  sp.renderOrder = 11;
  g.add(sp);
}

/** Texto apoyado en un plano, como en un plano dibujado: u = sentido de lectura, n = normal. */
function textoPlano(g, texto, centro, alto, u, n, op, encima = true) {
  const { tex, aspecto } = lienzoTexto(texto, op);
  const geo = new THREE.PlaneGeometry(alto * aspecto, alto);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: !encima, side: THREE.DoubleSide }));
  const x = V(u).normalize(), z = V(n).normalize(), y = new THREE.Vector3().crossVectors(z, x);
  m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  m.position.copy(centro);
  m.renderOrder = 11;
  g.add(m);
}

function segmentos(g, pts, color, { trazos = false, opacidad = 1, encima = true } = {}) {
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = trazos
    ? new THREE.LineDashedMaterial({ color, dashSize: 12, gapSize: 8, depthTest: !encima, transparent: opacidad < 1, opacity: opacidad })
    : new THREE.LineBasicMaterial({ color, depthTest: !encima, transparent: opacidad < 1, opacity: opacidad });
  const l = new THREE.LineSegments(geo, mat);
  if (trazos) l.computeLineDistances();
  l.renderOrder = 10;
  g.add(l);
}

function triangulo(g, punta, dir, perp, largo, color) {
  const p = V(punta), d = V(dir).normalize(), q = V(perp).normalize();
  const b = p.clone().addScaledVector(d, -largo);
  const pts = [p, b.clone().addScaledVector(q, largo * 0.3), b.clone().addScaledVector(q, -largo * 0.3)];
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, depthTest: false, side: THREE.DoubleSide }));
  m.renderOrder = 10;
  g.add(m);
}

/**
 * Una cota de a a b (puntos del mueble). fuera: hacia dónde se aparta la línea de cota
 * (vector con la distancia); n: normal del plano en que se dibuja.
 */
function cota(g, a, b, texto, fuera, n, est) {
  const A = V(a).add(V(fuera)), B = V(b).add(V(fuera));
  const d = B.clone().sub(A).normalize();
  const f = V(fuera).length() > 0 ? V(fuera).normalize() : new THREE.Vector3().crossVectors(V(n), d).normalize();
  const k = est.k;
  const pts = [A, B];
  if (est.referencias && V(fuera).length() > 0) {
    // líneas de referencia desde el mueble hasta pasar un poco la línea de cota
    for (const [p, q] of [[a, A], [b, B]]) pts.push(V(p).addScaledVector(f, k * 0.4), q.clone().addScaledVector(f, k * 0.8));
  }
  if (est.remate === 'oblicua') {
    const o = d.clone().add(f).normalize().multiplyScalar(k * 0.7);
    for (const p of [A, B]) pts.push(p.clone().sub(o), p.clone().add(o));
  } else if (est.remate === 'raya') {
    for (const p of [A, B]) pts.push(p.clone().addScaledVector(f, -k * 0.6), p.clone().addScaledVector(f, k * 0.6));
  }
  segmentos(g, pts, est.color, { opacidad: est.opacidad ?? 1, encima: !est.suelo });
  if (est.remate === 'flecha') {
    triangulo(g, A, d.clone().negate(), f, k * 1.6, est.color);
    triangulo(g, B, d, f, k * 1.6, est.color);
  }
  const medio = A.clone().add(B).multiplyScalar(0.5);
  if (est.plano) {
    // el texto, encima de la línea (hacia fuera), leyéndose de abajo arriba o de izquierda a derecha
    const u = est.u ? V(est.u) : Math.abs(d.z) > 0.9 ? new THREE.Vector3(0, 0, 1) : d.x < -0.1 || d.y < -0.1 ? d.clone().negate() : d;
    const c = medio.clone().addScaledVector(f, est.letra * 0.62);
    textoPlano(g, texto, c, est.letra, u, n, est.texto, !est.suelo);
  } else {
    textoSprite(g, texto, medio, est.letra, est.texto);
  }
}

/**
 * Altura libre de un hueco, en la pared de dentro (plano x = x0, mirando hacia +X): una
 * línea vertical rosa con topes que se corta para dejar sitio al texto, que va de abajo arriba.
 * Se tapa con el resto del mueble como si estuviera pintada en la madera.
 */
function cotaHueco(g, x0, y, z0, z1, texto, letra, k, nx = 1) {
  const { tex, aspecto } = lienzoTexto(texto, { color: '#ff2e93', peso: 600 });
  const largoTexto = letra * aspecto;
  const zm = (z0 + z1) / 2;
  const hueco = Math.min(largoTexto / 2 + letra * 0.4, (z1 - z0) / 2 - k);
  const P = (yy, zz) => new THREE.Vector3(x0, yy, zz);
  const tope = k * 1.6;
  const pts = [P(y, z0), P(y, zm - hueco), P(y, zm + hueco), P(y, z1),
    P(y - tope, z0), P(y + tope, z0), P(y - tope, z1), P(y + tope, z1)];
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  g.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#ff2e93' })));
  if ((z1 - z0) < largoTexto + letra) return; // no cabe el texto: solo la línea
  const m = new THREE.Mesh(new THREE.PlaneGeometry(largoTexto, letra),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide }));
  // lee de abajo arriba, de cara al interior del hueco (nx: +1 lateral izquierdo, −1 derecho)
  m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -nx, 0), new THREE.Vector3(nx, 0, 0)));
  m.position.copy(P(y, zm));
  g.add(m);
}

/**
 * Desde dónde se mira: a qué lado del mueble está la cámara (sx, sy). Ancho, fondo y huecos
 * cambian de sitio cuando cambia; el alto se recoloca a cada movimiento (orientarAlto).
 */
let ultimaVista = '';
let cotaAlto = null;
function vistaCotas() {
  const { alto: A, ancho: W, fondo: F } = ultimo.cfg;
  const cam = visor.camara;
  cam.updateMatrixWorld(); // al orbitar, la matriz aún no se ha puesto al día
  const sx = cam.position.x > W / 2, sy = cam.position.y > F / 2;
  // sentido de lectura de las cotas del suelo: que la cabeza del texto (Z × u) apunte hacia
  // arriba en pantalla, o hacia la izquierda si la línea se ve casi vertical (se lee de abajo arriba)
  const sentido = (base, cabeza) => {
    const p = new THREE.Vector3(...base).project(cam);
    const q = new THREE.Vector3(base[0] + cabeza[0] * 100, base[1] + cabeza[1] * 100, base[2]).project(cam);
    const dx = (q.x - p.x) * cam.aspect, dy = q.y - p.y; // en proporción de píxeles
    return dy - 0.5 * dx >= 0 ? 1 : -1;
  };
  const yA = sy ? F : 0, xF = sx ? W : 0;
  const uA = sentido([W / 2, yA, 0], [0, 1, 0]), uF = sentido([xF, F / 2, 0], [-1, 0, 0]);
  return { sx, sy, uA, uF, clave: `${+sx}${+sy}${uA}${uF}` };
}

/**
 * El alto, siempre en la arista vertical que queda más a la izquierda en pantalla, por
 * fuera del mueble y de cara a la cámara (gira solo alrededor de Z, así sigue vertical).
 */
function orientarAlto() {
  if (!cotaAlto || !ultimo) return;
  const { alto: A, ancho: W, fondo: F } = ultimo.cfg;
  const cam = visor.camara;
  cam.updateMatrixWorld(); // al orbitar, la matriz aún no se ha puesto al día
  let esquina = [0, 0], minX = Infinity;
  for (const c of [[0, 0], [W, 0], [W, F], [0, F]]) {
    const x = new THREE.Vector3(c[0], c[1], A / 2).project(cam).x;
    if (x < minX) { minX = x; esquina = c; }
  }
  const hacia = new THREE.Vector2(cam.position.x - esquina[0], cam.position.y - esquina[1]).normalize();
  cotaAlto.position.set(esquina[0], esquina[1], 0);
  cotaAlto.rotation.set(0, 0, Math.atan2(hacia.x, -hacia.y));
}

function ponerCotas() {
  if (!THREE || !visor?.escena) return;
  if (cotas) {
    visor.escena.remove(cotas);
    cotas.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); });
    cotas = null;
  }
  if (!ultimo || ultimo.error || !$('verCotas').checked) return;
  const { alto: A, ancho: W, fondo: F, grosor: e } = ultimo.cfg;
  const grande = Math.max(A, W, F);
  const k = grande * 0.008;
  const g = new THREE.Group();
  const hs = huecos(ultimo.cfg);
  const arriba = [0, 0, 1];
  const mul = (v, s) => v.map((x) => x * s);
  const vista = vistaCotas();
  ultimaVista = vista.clave;
  const { sx, sy, uA, uF } = vista;

  // Generales, como en un plano de taller (en azul; los huecos, en rosa): líneas finas,
  // líneas de referencia, remate oblicuo y el texto apoyado en el plano. Ancho y fondo, en
  // el suelo. Al orbitar, cada cota pasa a la arista que mejor se ve y el texto se gira para
  // leerse siempre de frente.
  const gen = { color: '#0057ff', referencias: true, remate: 'oblicua', plano: true, k, letra: grande * 0.03, texto: { color: '#0057ff' } };
  const off = grande * 0.08;
  // alto: se dibuja una vez mirando desde −Y y se gira con la cámara (orientarAlto)
  cotaAlto = new THREE.Group();
  cota(cotaAlto, [0, 0, 0], [0, 0, A], fmt(A), mul([-1, 0, 0], off), [0, -1, 0], gen);
  g.add(cotaAlto);
  orientarAlto();
  // en el suelo se tapan con el mueble, como el suelo mismo (1 mm por encima, sin parpadeo)
  const suelo = { ...gen, suelo: true };
  const yA = sy ? F : 0, xF = sx ? W : 0;
  cota(g, [0, yA, 1], [W, yA, 1], fmt(W), mul([0, sy ? 1 : -1, 0], off), arriba, { ...suelo, u: [uA, 0, 0] });
  cota(g, [xF, 0, 1], [xF, F, 1], fmt(F), mul([sx ? 1 : -1, 0, 0], off), arriba, { ...suelo, u: [0, uF, 0] });
  // Huecos: dibujados en la cara de dentro del lateral que se ve, cerca del frente, como
  // una medida escrita en la pared de cada hueco.
  const yL = ultimo.cfg.rebajeFrontal + grande * 0.03;
  const xL = sx ? e + 1.5 : W - e - 1.5;
  let z = e;
  // desde detrás, la trasera los tapa: no se dibujan
  if (!sy) for (const h of hs) { cotaHueco(g, xL, yL, z, z + h, fmt(h), grande * 0.028, k, sx ? 1 : -1); z += h + e; }
  cotas = g;
  cotas.visible = Number($('despiece').value) === 0;
  visor.escena.add(cotas);
}
function abrir3D() {
  if (cargando) return cargando;
  const contenedor = $('vista3d');
  cargando = (async () => {
    $('abrir3d').remove();
    try {
      const { crearVisor } = await import('../../../comun/visor3d.js');
      THREE = await import('three');
      visor = crearVisor(contenedor, { fondo: '#f2f2ee' });
    } catch (e) {
      contenedor.innerHTML = '<p class="visor3d-aviso">No se ha podido cargar la vista 3D.</p>';
      console.error(e);
      return;
    }
    // las cotas buscan la arista que mejor se ve al orbitar
    visor.controles?.addEventListener('change', () => {
      if (!cotas || !ultimo || ultimo.error) return;
      if (vistaCotas().clave !== ultimaVista) ponerCotas(); else orientarAlto();
    });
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
  else if (Number($('despiece').value) > 0) { $('despiece').value = 0; if (cotas) cotas.visible = true; visor?.despiece(0); }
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
$('despiece').addEventListener('input', (e) => {
  if (cotas) cotas.visible = Number(e.target.value) === 0;
  visor?.despiece(e.target.value);
});
$('verCotas').addEventListener('change', () => { ponerCotas(); visor?.despiece($('despiece').value); });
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
    $('mensajes').insertAdjacentHTML('afterbegin', `<li class="aviso">${nombre} no cabe girado en esta plancha.</li>`);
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
  $('listaHuecos').innerHTML = '';
  calcular();
});

f.addEventListener('input', calcular);
f.addEventListener('change', calcular);

rellenarMateriales();
rellenarMaquinas();
prepararUnidades(f);
calcular();
