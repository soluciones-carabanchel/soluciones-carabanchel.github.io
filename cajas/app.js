import { piezasCaja, validar, reparto, ensamblarCaja } from './geometria.js';
import { colocar } from './nesting.js';
import { construirDibujo, aSVG, aDXF } from './exportar.js';
import { dibujoPruebaKerf, kerfsDePrueba, fmtKerf } from './prueba-kerf.js';
import { prepararUnidades } from '../comun/unidades.js';
import { prepararVentana } from '../comun/ventana.js';
import { MAQUINAS, MATERIALES, materialesLaser, formatosPara, euros, aspectoDe, notaGrosor } from '../comun/materiales.js';

// Familias de cajas: todas usan esta misma app. La página de cada familia dice en
// <script data-familia="…"> qué módulo añade sus piezas y campos (ver divisores/familia.js).
// Sin data-familia, es la caja simple con pestañas.
const rutaFamilia = document.querySelector('script[data-familia]')?.dataset.familia;
const familia = rutaFamilia ? (await import(rutaFamilia)).default : {};
const piezasDe = familia.piezas ?? piezasCaja;
const ensamblar = familia.ensamblar ?? ensamblarCaja;

const $ = (id) => document.getElementById(id);
const form = $('formulario');
const fmt = (n, d = 1) => Number(n.toFixed(d)).toLocaleString('es-ES');

function leer() {
  const f = new FormData(form);
  const v = (k) => parseFloat(String(f.get(k)).replace(',', '.'));
  const maquina = f.get('maquina');
  const plancha = MAQUINAS[maquina] ?? { nombre: 'Plancha', ancho: v('planchaAncho'), alto: v('planchaAlto') };
  const material = MATERIALES.find((m) => m.id === f.get('material')) ?? null;
  // Las piezas se calculan siempre con las medidas exteriores. Con «interiores», lo
  // escrito es el hueco útil y se le suma el grosor de las paredes (y de la tapa).
  const interiores = f.get('modoMedidas') === 'interiores';
  const tapa = f.get('tapa') === 'si';
  const [ancho, fondo, alto] = interiores
    ? exteriorDe(v('ancho'), v('fondo'), v('alto'), v('grosor'), tapa).map((x) => Math.round(x * 1000) / 1000) // sin colas de coma flotante (p. ej. en el nombre del archivo)
    : [v('ancho'), v('fondo'), v('alto')];
  return {
    material, formato: f.get('formato') ?? 'auto',
    ancho, fondo, alto, interiores,
    grosor: v('grosor'), pestana: v('pestana'), kerf: v('kerf') || 0,
    pestanaExacta: f.get('modoPestana') === 'exacta',
    separacion: Math.max(0, v('separacion') || 0),
    tapa,
    etiquetas: f.get('etiquetas') === 'on', rotulos,
    maquina, plancha,
    ...familia.leer?.(f, v),
  };
}

/** Medidas exteriores a partir del hueco interior, y al revés. */
const exteriorDe = (a, f, h, t, tapa) => [a + 2 * t, f + 2 * t, h + (tapa ? 2 : 1) * t];
const interiorDe = (a, f, h, t, tapa) => [a - 2 * t, f - 2 * t, h - (tapa ? 2 : 1) * t];

let archivos = []; // un {nombre, svg, dxf} por plancha
// Textos cambiados en el plano: { [nombre de pieza]: { texto, tam } }. Sin entrada: el nombre, tamaño automático.
const rotulos = {};
let dibujos = []; // el dibujo de cada plancha, para saber dónde está cada pieza en el plano
let ultimaCfg = null;
/** Piezas de la caja montada para el visor, con el aspecto del material elegido. */
const piezas3D = (cfg) => ensamblar(cfg).map((p) => ({ ...p, acabado: p.acabado ?? aspectoDe(cfg.material) }));
let visor = null; // se crea la primera vez que se abre la vista 3D

// ---- Material y coste ----
// Se cobra siempre la plancha entera. Con «Otra medida» se entiende que es un
// retal o material que trae el alumno, y no se calcula coste.

const SEP = (cfg) => Math.max(cfg.separacion, cfg.kerf);

/** Coloca las piezas en cada formato del material que entra en la máquina y calcula su coste. */
function opcionesDeCompra(piezas, cfg, maquina) {
  return formatosPara(cfg.material, maquina).map((fo, i) => {
    const disposicion = colocar(piezas, fo.ancho, fo.alto, 5, SEP(cfg));
    const n = disposicion.planchas.length;
    return { i, formato: fo, disposicion, n, coste: n * fo.precio, valida: !disposicion.noCaben.length };
  });
}

/** La opción más barata; a igual precio, la de menos planchas y luego la más pequeña. */
function masBarata(opciones) {
  const validas = opciones.filter((o) => o.valida);
  return validas.sort((a, b) => a.coste - b.coste || a.n - b.n ||
    a.formato.ancho * a.formato.alto - b.formato.ancho * b.formato.alto)[0] ?? null;
}

/** Rellena el desplegable de planchas que se pueden comprar, conservando la elección si sigue existiendo. */
function rellenarFormatos(cfg) {
  const sel = $('formato');
  const conCoste = cfg.material && cfg.maquina !== 'otra';
  $('campoFormato').hidden = !conCoste;
  const formatos = conCoste ? formatosPara(cfg.material, MAQUINAS[cfg.maquina]) : [];
  const clave = `${cfg.material?.id}|${cfg.maquina}`;
  if (sel.dataset.clave === clave) return;
  sel.dataset.clave = clave;
  const antes = sel.value;
  sel.innerHTML = '<option value="auto">La más barata para esta caja</option>' +
    formatos.map((fo, i) => `<option value="${i}">${fo.ancho} × ${fo.alto} mm · ${euros(fo.precio)}</option>`).join('');
  sel.value = [...sel.options].some((o) => o.value === antes) ? antes : 'auto';
}

function rellenarMateriales() {
  const grupos = {};
  // Las cajas con pestañas piden material rígido: los cartones se quedan fuera.
  for (const m of materialesLaser().filter((x) => x.tipo !== 'Cartón')) (grupos[m.tipo] ??= []).push(m);
  $('material').innerHTML = '<option value="propio">Retal o material propio (sin coste)</option>' +
    Object.entries(grupos).map(([tipo, ms]) => `<optgroup label="${tipo}">` +
      ms.map((m) => `<option value="${m.id}">${m.nombre}</option>`).join('') + '</optgroup>').join('');
  $('material').value = 'mdf3';
}

/**
 * Al elegir un material, el grosor se pone en el suyo (el nominal) y la pestaña en unas 3 veces
 * ese grosor. El grosor se puede cambiar por el medido: las planchas casi nunca miden lo que dicen
 * (un metacrilato «de 5» puede tener 5,4), y el material sigue mandando en aspecto y coste.
 */
function aplicarMaterial() {
  const m = MATERIALES.find((x) => x.id === $('material').value);
  if (m) {
    form.elements.grosor.value = m.grosor;
    form.elements.pestana.value = Math.round(3 * m.grosor); // recomendado: unas 3 veces el grosor
  }
}

function notaMaterial(cfg) {
  $('nombreGrosor').textContent = cfg.material && Math.abs(cfg.grosor - cfg.material.grosor) > 1e-6 ? 'Grosor medido' : 'Grosor';
  $('notaMaterial').textContent = !cfg.material ? 'Sin coste: pon el grosor real de tu material.'
    : cfg.maquina === 'otra' ? 'Con otra medida se entiende que es un retal o material propio: sin coste.'
      : 'Se cobra la plancha entera, aunque sobre material.';
  const nota = $('notaGrosor');
  if (nota) nota.textContent = notaGrosor(cfg.material, cfg.grosor);
}

/**
 * Cada máquina corta hasta un grosor (la Trotec, 6 mm): las que no sirven para el
 * grosor elegido se desactivan y, si estaba elegida una de ellas, se cambia a otra.
 * Devuelve el aviso que hay que mostrar, si se cambió de máquina.
 */
function limitarMaquinas() {
  const sel = form.elements.maquina;
  const grosor = parseFloat(String(form.elements.grosor.value).replace(',', '.'));
  for (const op of sel.options) {
    const q = MAQUINAS[op.value];
    op.disabled = !!q && grosor > q.grosorMax;
    if (q) op.title = op.disabled ? `Corta hasta ${q.grosorMax} mm de grosor` : '';
  }
  if (!sel.selectedOptions[0]?.disabled) return null;
  const antes = MAQUINAS[sel.value];
  const otra = [...sel.options].find((op) => !op.disabled);
  sel.value = otra.value;
  return `La ${antes.nombre} corta hasta ${antes.grosorMax} mm de grosor: se ha cambiado a ${MAQUINAS[otra.value]?.nombre ?? 'otra medida'}.`;
}

/**
 * Coloca unas piezas en planchas del material de cfg y calcula lo que cuesta. Añade sus
 * mensajes (con el título del grupo delante si lo hay). Devuelve { compra, planchas, dibujos }.
 */
function planchasDe(piezas, cfg, mensajes, grupo = '') {
  const pre = grupo ? `${grupo}: ` : '';
  cfg = { ...cfg, plancha: { ...cfg.plancha } };
  let compra = null; // { formato, n, coste } si el material se compra en el FabLab
  let disposicion;
  if (cfg.material && cfg.maquina !== 'otra') {
    const maquina = MAQUINAS[cfg.maquina];
    const opciones = opcionesDeCompra(piezas, cfg, maquina);
    if (!opciones.length) {
      const otra = Object.entries(MAQUINAS).find(([k, q]) => k !== cfg.maquina && cfg.grosor <= q.grosorMax && formatosPara(cfg.material, q).length);
      mensajes.push(['error', `${pre}El ${cfg.material.nombre} no se vende en ninguna plancha que entre en la ${maquina.nombre}.` +
        (otra ? ` Prueba con la ${otra[1].nombre}.` : '')]);
    } else {
      compra = cfg.formato === 'auto' ? masBarata(opciones) ?? opciones[0] : opciones[Number(cfg.formato)] ?? opciones[0];
      cfg.plancha = { nombre: cfg.material.nombre, ancho: compra.formato.ancho, alto: compra.formato.alto };
      disposicion = compra.disposicion;
    }
  }
  disposicion ??= colocar(piezas, cfg.plancha.ancho, cfg.plancha.alto, 5, SEP(cfg));
  const { planchas, noCaben } = disposicion;
  const medidaPlancha = `${cfg.plancha.ancho} × ${cfg.plancha.alto} mm`;
  if (noCaben.length) {
    const lista = noCaben.map((p) => `«${p.nombre}» (${fmt(p.w, 0)} × ${fmt(p.h, 0)} mm)`).join(', ');
    mensajes.push(['error', pre + (noCaben.length === 1 ? `La pieza ${lista} es más grande` : `Las piezas ${lista} son más grandes`) +
      ` que la plancha de ${medidaPlancha} y no caben ni giradas, así que no salen en el archivo.` +
      (cfg.maquina === 'trotec' ? ' Prueba con la Widlaser 900.' : '')]);
  }
  if (planchas.length === 1 && !noCaben.length) {
    const r = planchas[0].retal;
    const pct = Math.round(planchas[0].aprovechamiento * 100);
    mensajes.push(['ok', `${pre}Las ${piezas.length} piezas caben en una plancha de ${medidaPlancha} (ocupan el ${pct} % de la plancha).` +
      (r && r.ancho > 20 && r.alto > 20 ? ` Queda libre un retal de ${fmt(r.ancho, 0)} × ${fmt(r.alto, 0)} mm.` : '')]);
  } else if (planchas.length > 1) {
    let sugerencia = '';
    if (cfg.maquina === 'trotec' && !cfg.material) {
      const w = MAQUINAS.widlaser;
      const enWidlaser = colocar(piezas, w.ancho, w.alto, 5, SEP(cfg));
      if (enWidlaser.cabe) sugerencia = ' En la Widlaser 900 cabrían en una sola plancha.';
    }
    mensajes.push(['aviso', `${pre}No caben en una sola plancha: se reparten en ${planchas.length} planchas de ${medidaPlancha}` +
      ` (${planchas.map((pl) => pl.colocadas.length).join(' + ')} piezas). Al descargar sale un archivo por plancha.${sugerencia}`]);
  }
  if (compra) {
    let texto = `${pre}Material: ${compra.n === 1 ? 'una plancha' : `${compra.n} planchas`} de ${cfg.material.nombre} de ${medidaPlancha}` +
      ` a ${euros(compra.formato.precio)}${compra.n > 1 ? ` = ${euros(compra.coste)}` : ''}. Se cobra la plancha entera.`;
    // ¿Saldría más barato en la otra máquina?
    for (const [k, q] of Object.entries(MAQUINAS)) {
      if (k === cfg.maquina || cfg.grosor > q.grosorMax) continue;
      const otra = masBarata(opcionesDeCompra(piezas, cfg, q));
      if (otra && otra.coste < compra.coste - 1e-9) {
        texto += ` En la ${q.nombre} saldría por ${euros(otra.coste)} (${otra.n === 1 ? 'una plancha' : `${otra.n} planchas`} de ${otra.formato.ancho} × ${otra.formato.alto} mm).`;
      }
    }
    mensajes.push(['ok', texto]);
  }
  return { compra, planchas, dibujos: planchas.map((pl) => construirDibujo(cfg, pl)) };
}

function actualizar() {
  const cambioMaquina = limitarMaquinas();
  const cfg = leer();
  recordar();
  familia.alActualizar?.(cfg);
  {
    const esp = familia.pruebaEspigas?.(cfg) ?? null;
    const d = dibujoPruebaKerf(cfg, esp);
    const ks = kerfsDePrueba(cfg.kerf).map(fmtKerf).join(' · ');
    $('notaPrueba').textContent = `Tres esquinas con pestañas de ${fmt(Math.max(3, cfg.pestana || 3 * cfg.grosor))} mm y kerf ${ks} mm, grabado en cada pieza.${familia.notaPruebaEspigas?.(esp) ?? ''} Ocupa ${fmt(d.ancho, 0)} × ${fmt(d.alto, 0)} mm, sin marco: córtala en un retal y quédate con la que encaje justa.`;
  }
  const queMedidas = cfg.interiores ? 'interiores' : 'exteriores';
  $('nombreMedidas').textContent = `Medidas ${queMedidas}`;
  $('botonMedidas').setAttribute('aria-pressed', String(cfg.interiores));
  const otraMedida = `Cambiar a medidas ${cfg.interiores ? 'exteriores' : 'interiores'}`;
  $('botonMedidas').title = otraMedida;
  $('botonMedidas').setAttribute('aria-label', otraMedida);
  $('notaMedidas').textContent = cfg.interiores
    ? `Hueco útil dentro de la caja. Por fuera mide ${fmt(cfg.ancho)} × ${fmt(cfg.fondo)} × ${fmt(cfg.alto)} mm.`
    : 'Medidas de la caja por fuera, con el grosor de las paredes incluido.';
  $('nombrePestana').textContent = cfg.pestanaExacta ? 'Pestaña exacta' : 'Pestaña aprox.';
  $('botonPestana').setAttribute('aria-pressed', String(cfg.pestanaExacta));
  const otro = cfg.pestanaExacta ? 'Cambiar a pestaña aproximada' : 'Cambiar a pestaña exacta';
  $('botonPestana').title = otro;
  $('botonPestana').setAttribute('aria-label', otro);
  $('notaPestana').textContent = cfg.pestanaExacta
    ? 'Pestaña exacta: miden justo eso y lo que sobra se reparte entre las de los extremos.'
    : 'Pestaña aprox.: el ancho se ajusta en cada borde para que todas sean iguales.';
  $('plancha').hidden = cfg.maquina !== 'otra';

  const { errores, avisos } = validar(cfg);
  if (familia.validar && !errores.length) {
    const extra = familia.validar(cfg);
    errores.push(...extra.errores);
    avisos.push(...extra.avisos);
  }
  const mensajes = [];
  errores.forEach((m) => mensajes.push(['error', m]));

  const resumen = $('resumen');
  const lienzo = $('lienzo');
  const tabla = $('tabla');
  const boton = $('descargar');

  if (errores.length) {
    $('mensajes').innerHTML = mensajes.map(([c, m]) => `<li class="${c}">${m}</li>`).join('');
    resumen.innerHTML = '';
    lienzo.innerHTML = '';
    tabla.innerHTML = '';
    boton.disabled = true;
    $('descargarDXF').disabled = true;
    return;
  }

  const piezas = piezasDe(cfg);
  ultimaCfg = cfg;
  if (visor) visor.mostrar(piezas3D(cfg), { encuadrar: false });
  rellenarFormatos(cfg);
  notaMaterial(cfg);
  avisos.forEach((m) => mensajes.push(['aviso', m]));
  if (cambioMaquina) mensajes.push(['aviso', cambioMaquina]);
  // Una familia puede repartir las piezas en varios materiales (p. ej. divisores de otro
  // grosor): cada grupo va en sus propias planchas, con su coste.
  const grupos = familia.grupos?.(piezas, cfg) ?? [{ titulo: '', piezas, cfg }];
  const hechos = grupos.map((g, i) => ({ ...g, ...planchasDe(g.piezas, i === 0 ? g.cfg : { ...g.cfg, formato: 'auto' }, mensajes, g.titulo) }));
  dibujos = hechos.flatMap((h) => h.dibujos);
  const grandes = dibujos.flatMap((d) => d.textos.filter((t) => !t.cabe).map((t) => `«${t.pieza}»`));
  if (grandes.length) {
    mensajes.push(['aviso', `El texto de ${grandes.join(', ')} se sale de la pieza o llega a las pestañas: hazlo más pequeño o más corto.`]);
  }
  $('mensajes').innerHTML = mensajes.map(([c, m]) => `<li class="${c}">${m}</li>`).join('');

  const t = cfg.grosor;
  const interior = [cfg.ancho - 2 * t, cfg.fondo - 2 * t, cfg.alto - (cfg.tapa ? 2 : 1) * t];
  const compras = hechos.filter((h) => h.compra);
  const coste = compras.reduce((s, h) => s + h.compra.coste, 0);
  const detalle = compras.map((h) => `${h.compra.n} × ${euros(h.compra.formato.precio)}`).join(' + ');
  const sinVenta = hechos.some((h) => h.cfg.material && h.cfg.maquina !== 'otra' && !h.compra);
  resumen.innerHTML = `
    <div class="dato"><b>${fmt(cfg.ancho)} × ${fmt(cfg.fondo)} × ${fmt(cfg.alto)}</b><span>exterior (mm)</span></div>
    <div class="dato"><b>${interior.map((v) => fmt(v)).join(' × ')}</b><span>interior útil (mm)</span></div>
    <div class="dato"><b>${piezas.length}</b><span>piezas</span></div>
    <div class="dato"><b>${compras.length ? euros(coste) : '—'}</b><span>${compras.length ? `material (${detalle})${sinVenta ? ', y parte sin precio' : ''}`
      : sinVenta ? 'material: no se vende para esta máquina' : 'material: retal o propio, sin coste'}</span></div>
    ${familia.datos?.(cfg, fmt) ?? ''}`;

  const titulo = `${familia.titulo ?? 'Caja'} ${cfg.ancho}×${cfg.fondo}×${cfg.alto} mm, grosor ${cfg.grosor} mm, kerf ${cfg.kerf} mm`;
  const base = `${familia.archivo ?? 'caja'}_${cfg.ancho}x${cfg.fondo}x${cfg.alto}_e${cfg.grosor}${cfg.tapa ? '' : '_abierta'}`.replace(/,/g, '.');
  archivos = [];
  const figuras = [];
  for (const h of hechos) {
    const n = h.planchas.length;
    h.planchas.forEach((pl, i) => {
      const dibujo = h.dibujos[i];
      const sufijo = (h.archivo ? `_${h.archivo}` : '') + (n > 1 ? `_plancha${i + 1}de${n}` : '');
      const que = [h.titulo, n > 1 ? `plancha ${i + 1} de ${n}` : ''].filter(Boolean).join(' · ');
      archivos.push({
        nombre: base + sufijo,
        dibujo,
        titulo: que ? `${titulo} · ${que}` : titulo,
        svg: aSVG(dibujo, que ? `${titulo} · ${que}` : titulo),
      });
      figuras.push(`${h.titulo ? `${h.titulo} · ` : ''}${n > 1 ? `Plancha ${i + 1} de ${n} · ` : ''}${pl.colocadas.map((c) => c.pieza.nombre).join(', ')}`);
    });
  }
  // En la vista previa se deja 1 mm de aire alrededor para que la línea del marco,
  // que va justo en el borde, no quede cortada por la mitad (sobre todo la de abajo).
  const sinXml = (svg) => svg.replace(/^<\?xml[^>]*>\s*/, '')
    .replace(/viewBox="0 0 ([\d.]+) ([\d.]+)"/, (_, w, h) => `viewBox="-1 -1 ${+w + 2} ${+h + 2}"`);
  const n = archivos.length;
  lienzo.innerHTML = n === 1
    ? sinXml(archivos[0].svg)
    : archivos.map((a, i) => `<figure class="plancha">
        <figcaption>${figuras[i]}</figcaption>
        ${sinXml(a.svg)}
      </figure>`).join('');
  marcarPiezas(cfg.etiquetas);
  boton.disabled = !n;
  $('descargarDXF').disabled = !n;

  const pest = (L) => {
    const r = reparto(L, cfg.pestana, cfg.pestanaExacta);
    return r.e > 1e-6 ? `${r.n} × ${fmt(r.s)} (extremos ${fmt(r.s + r.e)})` : `${r.n} × ${fmt(r.s)}`;
  };
  // Códigos de pieza de la familia (p. ej. P01, F01), entre paréntesis tras el nombre.
  const cod = (...ns) => (familia.codigos ? ` (${ns.map((n) => familia.codigos[n] ?? n).join(', ')})` : '');
  tabla.innerHTML = `
    <thead><tr><th>Pieza</th><th class="num">Medida (mm)</th><th class="num">Uds.</th></tr></thead>
    <tbody>
      <tr><td>${cfg.tapa ? 'Fondo y tapa' : 'Fondo'}${cod('Fondo')}</td><td class="num">${fmt(cfg.ancho)} × ${fmt(cfg.fondo)}</td><td class="num">${cfg.tapa ? 2 : 1}</td></tr>
      <tr><td>Frente y trasera${cod('Frente', 'Trasera')}</td><td class="num">${fmt(cfg.ancho)} × ${fmt(cfg.alto)}</td><td class="num">2</td></tr>
      <tr><td>Laterales${cod('Lateral izq.', 'Lateral der.')}</td><td class="num">${fmt(cfg.fondo)} × ${fmt(cfg.alto)}</td><td class="num">2</td></tr>
      ${familia.filasTabla?.(cfg, piezas, fmt) ?? ''}
    </tbody>
    <tfoot><tr><td colspan="3" style="color:var(--suave);font-size:13px;padding-top:10px">
      Tramos de pestaña: ancho ${pest(cfg.ancho)} mm · fondo ${pest(cfg.fondo)} mm · alto ${pest(cfg.alto)} mm
    </td></tr></tfoot>`;
}

function descargar(contenido, tipo, nombre) {
  const blob = new Blob([contenido], { type: tipo });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/**
 * Descarga un archivo por plancha, con una pausa para que el navegador no se salte ninguno.
 * marco: con el rectángulo magenta de la plancha (no se corta) o solo las piezas.
 */
function descargarTodo(formato, tipo, marco = true) {
  archivos.forEach((a, i) => {
    const d = marco ? a.dibujo : { ...a.dibujo, marco: null };
    const contenido = formato === 'svg' ? aSVG(d, a.titulo) : aDXF(d);
    setTimeout(() => descargar(contenido, tipo, `${a.nombre}${marco ? '' : '_sin-marco'}.${formato}`), i * 400);
  });
}

// Al pulsar SVG o DXF sale un menú para elegir con o sin el marco de la plancha.
const menuDescarga = document.createElement('div');
menuDescarga.className = 'menu-descarga';
menuDescarga.hidden = true;
menuDescarga.setAttribute('role', 'menu');
menuDescarga.innerHTML = `
  <button type="button" role="menuitem" data-marco="1"><i class="con-marco"></i>Con el marco de la plancha<small>Para colocar las piezas tal cual en la plancha</small></button>
  <button type="button" role="menuitem" data-marco="0"><i class="sin-marco"></i>Sin marco<small>Solo las piezas, para moverlas a tu gusto</small></button>`;
$('descargar').closest('.barra-descargas').appendChild(menuDescarga);
let formatoMenu = null;
function cerrarMenuDescarga() {
  menuDescarga.hidden = true;
  [$('descargar'), $('descargarDXF')].forEach((b) => b.setAttribute('aria-expanded', 'false'));
  formatoMenu = null;
}
function abrirMenuDescarga(boton, formato) {
  const otra = formatoMenu !== formato;
  cerrarMenuDescarga();
  if (!otra) return; // segundo clic en el mismo botón: se cierra
  formatoMenu = formato;
  boton.setAttribute('aria-expanded', 'true');
  menuDescarga.dataset.formato = formato.toUpperCase();
  menuDescarga.hidden = false;
  const barra = boton.closest('.barra-descargas').getBoundingClientRect();
  const r = boton.getBoundingClientRect();
  const ancho = menuDescarga.offsetWidth;
  menuDescarga.style.left = `${Math.max(0, Math.min(r.left - barra.left, barra.width - ancho))}px`;
  menuDescarga.querySelector('button').focus();
}
[['descargar', 'svg'], ['descargarDXF', 'dxf']].forEach(([id, f]) => {
  const b = $(id);
  b.setAttribute('aria-haspopup', 'menu');
  b.setAttribute('aria-expanded', 'false');
  b.addEventListener('click', (ev) => { ev.stopPropagation(); abrirMenuDescarga(b, f); });
});
menuDescarga.addEventListener('click', (ev) => {
  const b = ev.target.closest('button[data-marco]');
  if (!b || !formatoMenu) return;
  const f = formatoMenu;
  descargarTodo(f, f === 'svg' ? 'image/svg+xml' : 'application/dxf', b.dataset.marco === '1');
  cerrarMenuDescarga();
});
document.addEventListener('click', (ev) => { if (!menuDescarga.hidden && !menuDescarga.contains(ev.target)) cerrarMenuDescarga(); });
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !menuDescarga.hidden) cerrarMenuDescarga(); });

// Pieza de prueba de kerf: solo las piezas, sin marco, para cortarlas en un retal.
function descargarPrueba(formato, tipo, cfg = leer()) {
  const d = dibujoPruebaKerf(cfg, familia.pruebaEspigas?.(cfg) ?? null);
  const nombre = `prueba-kerf-${cfg.material?.id ?? `${fmt(cfg.grosor)}mm`}`;
  descargar(formato === 'svg' ? aSVG(d, 'Prueba de kerf') : aDXF(d), tipo, `${nombre}.${formato}`);
}
$('pruebaSVG').addEventListener('click', () => descargarPrueba('svg', 'image/svg+xml'));
$('pruebaDXF').addEventListener('click', () => descargarPrueba('dxf', 'application/dxf'));


// Vista 3D en la ventanita: three.js solo se descarga si alguien la abre.
let cargando = null;
function abrir3D() {
  if (cargando) return cargando;
  const contenedor = $('vista3d');
  cargando = (async () => {
    $('abrir3d').remove();
    try {
      const { crearVisor } = await import('../comun/visor3d.js');
      visor = crearVisor(contenedor, { fondo: '#f2f2ee' });
    } catch (e) {
      contenedor.innerHTML = '<p class="visor3d-aviso">No se ha podido cargar la vista 3D.</p>';
      console.error(e);
      return;
    }
    if (ultimaCfg) {
      visor.mostrar(piezas3D(ultimaCfg), { encuadrar: true });
      visor.despiece($('despiece').value);
    }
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
  // Al volver a la ventanita, la caja se ve siempre montada (el despiece es para la vista grande).
  else if (Number($('despiece').value) > 0) { $('despiece').value = 0; visor?.despiece(0); }
  // El visor se redimensiona solo; encuadramos para que la caja llene el nuevo tamaño.
  requestAnimationFrame(() => visor?.encuadrar());
}

// La ventanita 3D se puede mover arrastrando su cabecera y minimizar.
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

prepararUnidades(form);

// ── Textos editables sobre el plano ───────────────────────────────────────────
// Con «Grabar texto» marcado, cada pieza del plano se puede pulsar: encima sale
// una cajita para escribir su texto y elegir el tamaño (vacío = automático).
const editor = $('editorTexto');
const plano = $('lienzo');
let editando = null; // nombre de la pieza cuyo texto se está editando

function marcarPiezas(activo) {
  plano.classList.toggle('editable', activo);
  plano.querySelectorAll('svg').forEach((svg, i) => {
    const d = dibujos[i];
    if (!d || !activo) return;
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('class', 'zonas-texto');
    for (const p of d.piezas) {
      const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      Object.entries({ x: p.x, y: p.y, width: p.w, height: p.h }).forEach(([k, v]) => r.setAttribute(k, v));
      r.dataset.pieza = p.nombre;
      if (p.nombre === editando) r.classList.add('activa');
      const t = document.createElementNS('http://www.w3.org/2000/svg', 'title');
      t.textContent = `${p.nombre}: pulsa para cambiar el texto`;
      r.append(t);
      g.append(r);
    }
    svg.append(g);
  });
  if (editando) colocarEditor();
}

function textoDe(nombre) {
  for (const d of dibujos) {
    const t = d.textos.find((x) => x.pieza === nombre);
    if (t) return t;
  }
  return null;
}

// Si se ha arrastrado el editor, se queda donde se dejó (también al pasar a otra pieza)
// hasta que se hace doble clic en su cabecera.
let editorMovido = null; // { left, top } dentro del visor

function colocarEditor() {
  const zona = plano.querySelector(`.zonas-texto rect[data-pieza="${CSS.escape(editando)}"]`);
  if (!zona) { cerrarEditor(); return; }
  const visor = editor.offsetParent.getBoundingClientRect();
  if (editorMovido) { moverEditor(editorMovido.left, editorMovido.top, visor); return; }
  const caja = zona.getBoundingClientRect();
  const ancho = editor.offsetWidth;
  const left = Math.max(16, Math.min(visor.width - ancho - 16, caja.left - visor.left + caja.width / 2 - ancho / 2));
  // Debajo de la pieza si hay sitio; si no, encima.
  let top = caja.bottom - visor.top + 6;
  if (top + editor.offsetHeight > visor.height) top = Math.max(0, caja.top - visor.top - editor.offsetHeight - 6);
  Object.assign(editor.style, { left: `${left}px`, top: `${top}px` });
}

/** Coloca el editor en (left, top) sin que se salga del visor. */
function moverEditor(left, top, visor = editor.offsetParent.getBoundingClientRect()) {
  const l = Math.max(0, Math.min(visor.width - editor.offsetWidth, left));
  const t = Math.max(0, Math.min(visor.height - editor.querySelector('.panel-flotante-cab').offsetHeight, top));
  Object.assign(editor.style, { left: `${l}px`, top: `${t}px` });
  return { left: l, top: t };
}

{
  const cab = editor.querySelector('.panel-flotante-cab');
  let inicio = null;
  cab.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    e.preventDefault();
    cab.setPointerCapture(e.pointerId);
    inicio = { x: e.clientX, y: e.clientY, left: editor.offsetLeft, top: editor.offsetTop };
    editor.classList.add('arrastrando');
  });
  cab.addEventListener('pointermove', (e) => {
    if (!inicio) return;
    editorMovido = moverEditor(inicio.left + e.clientX - inicio.x, inicio.top + e.clientY - inicio.y);
  });
  const soltar = () => { inicio = null; editor.classList.remove('arrastrando'); };
  cab.addEventListener('pointerup', soltar);
  cab.addEventListener('pointercancel', soltar);
  cab.addEventListener('dblclick', (e) => {
    if (e.target.closest('button')) return;
    editorMovido = null;
    colocarEditor();
  });
}

function abrirEditor(nombre) {
  editando = nombre;
  const r = rotulos[nombre] ?? {};
  const t = textoDe(nombre);
  $('nombreEditor').textContent = nombre;
  $('textoPieza').value = r.texto ?? nombre;
  $('tamTexto').value = r.tam > 0 ? r.tam : '';
  $('tamTexto').placeholder = t ? fmt(t.auto) : 'auto';
  pintarColocacion(r.pos ?? t?.pos ?? 'mc', r.giro ?? 0);
  editor.hidden = false;
  plano.querySelectorAll('.zonas-texto rect').forEach((z) => z.classList.toggle('activa', z.dataset.pieza === nombre));
  colocarEditor();
  $('textoPieza').focus();
  $('textoPieza').select();
}

function cerrarEditor() {
  editando = null;
  editor.hidden = true;
  plano.querySelectorAll('.zonas-texto rect.activa').forEach((z) => z.classList.remove('activa'));
}

function pintarColocacion(pos, giro) {
  editor.querySelectorAll('.rejilla-pos button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pos === pos)));
  $('giroTexto').dataset.giro = giro;
  $('giroTexto').querySelector('span').textContent = `${giro}°`;
  $('giroTexto').querySelector('svg').style.transform = `rotate(${giro}deg)`;
}

function guardarRotulo() {
  if (!editando) return;
  const texto = $('textoPieza').value;
  const tam = parseFloat($('tamTexto').value.replace(',', '.'));
  const pos = editor.querySelector('.rejilla-pos [aria-pressed=true]')?.dataset.pos ?? 'mc';
  const giro = Number($('giroTexto').dataset.giro) || 0;
  rotulos[editando] = { texto, tam: tam > 0 ? tam : null, pos, giro };
  if (texto === editando && !(tam > 0) && pos === 'mc' && !giro) delete rotulos[editando];
  actualizar();
  const t = textoDe(editando);
  $('tamTexto').placeholder = t ? fmt(t.auto) : 'auto';
}

// Lleva el tamaño, la posición y el giro de la pieza que se edita a todas las demás.
// El texto de cada pieza no se toca.
$('aplicarTodas').addEventListener('click', () => {
  if (!editando) return;
  const r = rotulos[editando] ?? {};
  const nombres = new Set(dibujos.flatMap((d) => d.piezas.map((p) => p.nombre)));
  for (const nombre of nombres) {
    if (nombre === editando) continue;
    const nuevo = { ...rotulos[nombre], tam: r.tam > 0 ? r.tam : null, pos: r.pos ?? 'mc', giro: r.giro ?? 0 };
    const porDefecto = (nuevo.texto ?? nombre) === nombre && !(nuevo.tam > 0) && nuevo.pos === 'mc' && !nuevo.giro;
    if (porDefecto) delete rotulos[nombre];
    else rotulos[nombre] = nuevo;
  }
  actualizar();
  const b = $('aplicarTodas');
  b.textContent = `Aplicado a ${nombres.size - 1} piezas ✓`;
  setTimeout(() => { b.textContent = 'Aplicar a todas las piezas'; }, 1800);
});

plano.addEventListener('click', (e) => {
  const zona = e.target.closest?.('.zonas-texto rect');
  if (zona) abrirEditor(zona.dataset.pieza);
  else cerrarEditor();
});
$('textoPieza').addEventListener('input', guardarRotulo);
$('tamTexto').addEventListener('input', guardarRotulo);
$('tamAuto').addEventListener('click', () => { $('tamTexto').value = ''; guardarRotulo(); });
$('nombreOriginal').addEventListener('click', () => { $('textoPieza').value = editando; guardarRotulo(); });
$('cerrarEditor').addEventListener('click', cerrarEditor);
editor.querySelectorAll('.rejilla-pos button').forEach((b) => b.addEventListener('click', () => {
  pintarColocacion(b.dataset.pos, Number($('giroTexto').dataset.giro) || 0);
  guardarRotulo();
}));
$('giroTexto').addEventListener('click', () => {
  const pos = editor.querySelector('.rejilla-pos [aria-pressed=true]')?.dataset.pos ?? 'mc';
  pintarColocacion(pos, ((Number($('giroTexto').dataset.giro) || 0) + 90) % 360);
  guardarRotulo();
});
editor.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); cerrarEditor(); } });
document.addEventListener('pointerdown', (e) => {
  if (editando && !editor.contains(e.target) && !plano.contains(e.target)) cerrarEditor();
});
window.addEventListener('resize', () => { if (editando) colocarEditor(); });
prepararUnidades(editor);
// Botón junto al nombre del campo: alterna pestaña aproximada / exacta.
// Botón junto a «Medidas»: alterna exteriores / interiores. Los campos se pasan a la
// otra forma de medir para que la caja no cambie.
$('botonMedidas').addEventListener('click', () => {
  const modo = form.elements.modoMedidas;
  const cfg = leer();
  const nuevas = modo.value === 'interiores'
    ? [cfg.ancho, cfg.fondo, cfg.alto]
    : interiorDe(cfg.ancho, cfg.fondo, cfg.alto, cfg.grosor, cfg.tapa);
  modo.value = modo.value === 'interiores' ? 'exteriores' : 'interiores';
  ['ancho', 'fondo', 'alto'].forEach((k, i) => { form.elements[k].value = Number(nuevas[i].toFixed(2)); });
  actualizar();
});
$('botonPestana').addEventListener('click', () => {
  const modo = form.elements.modoPestana;
  modo.value = modo.value === 'exacta' ? 'orientativa' : 'exacta';
  actualizar();
});

// Guardar y compartir: la caja va en la dirección de la página (#ancho=200&material=chopo5…,
// solo lo que cambia respecto a la caja de ejemplo) y se recuerda la última en este navegador.
const CAMPOS = ['modoMedidas', 'ancho', 'fondo', 'alto', 'material', 'grosor', 'pestana', 'modoPestana',
  'tapa', 'etiquetas', 'maquina', 'formato', 'planchaAncho', 'planchaAlto', 'separacion', 'kerf', ...familia.campos ?? []];
const MEMORIA = familia.memoria ?? 'cajas:ultima';
// Con ?instrucciones la página enseña las instrucciones de la caja del enlace: ni lee ni
// guarda la última caja de este navegador (en otro aparato sería otra caja).
const soloEnlace = new URLSearchParams(location.search).has('instrucciones');
let porDefecto = null; // la caja de ejemplo, para no repetir en el enlace lo que no cambia
let enlaceActual = '';

const esCasilla = (k) => form.elements[k]?.type === 'checkbox';

function estado() {
  const f = new FormData(form);
  return Object.fromEntries(CAMPOS.map((k) => [k, esCasilla(k) ? (f.get(k) === 'on' ? 'si' : 'no') : String(f.get(k) ?? (k === 'formato' ? 'auto' : ''))]));
}

function recordar() {
  if (!porDefecto) return;
  const e = estado();
  const p = new URLSearchParams();
  for (const k of CAMPOS) if (e[k] !== porDefecto[k]) p.set(k, e[k]);
  if (Object.keys(rotulos).length) p.set('textos', JSON.stringify(rotulos));
  enlaceActual = p.toString();
  const esCaja = location.hash.includes('=');
  if (enlaceActual || esCaja) history.replaceState(null, '', enlaceActual ? `#${enlaceActual}` : location.pathname + location.search);
  if (!soloEnlace) try { localStorage.setItem(MEMORIA, enlaceActual); } catch { /* sin memoria: no pasa nada */ }
}

/** Pone en el formulario una caja guardada (enlace o memoria). */
function cargar(texto) {
  const p = new URLSearchParams(texto);
  const el = form.elements;
  if (p.has('material') && [...el.material.options].some((o) => o.value === p.get('material'))) {
    el.material.value = p.get('material');
    aplicarMaterial();
  }
  for (const k of CAMPOS) {
    if (!p.has(k) || k === 'material' || k === 'formato') continue;
    if (esCasilla(k)) el[k].checked = p.get(k) === 'si';
    else el[k].value = p.get(k);
  }
  try { Object.assign(rotulos, JSON.parse(p.get('textos') ?? '{}')); } catch { /* textos estropeados: se ignoran */ }
  actualizar(); // rellena las planchas que se pueden comprar antes de elegir una
  if (p.has('formato') && [...el.formato.options].some((o) => o.value === p.get('formato'))) el.formato.value = p.get('formato');
}

// La familia prepara lo suyo (campos propios, editores) antes de leer la caja de ejemplo.
familia.iniciar?.({ form, actualizar: () => actualizar(), leer, descargarPrueba, enlace: () => enlaceActual });
rellenarMateriales();
aplicarMaterial();
porDefecto = estado();
{
  let guardada = location.hash.includes('=') ? location.hash.slice(1) : '';
  if (!guardada && !soloEnlace) try { guardada = localStorage.getItem(MEMORIA) ?? ''; } catch { /* sin memoria */ }
  if (guardada) cargar(guardada);
}
$('material').addEventListener('change', aplicarMaterial);
form.addEventListener('input', actualizar);
form.addEventListener('change', actualizar);
actualizar();
familia.listo?.(); // con la caja ya cargada
// Si se pega otro enlace de caja con la página abierta, se carga esa caja.
window.addEventListener('hashchange', () => {
  if (location.hash.includes('=') && location.hash.slice(1) !== enlaceActual) location.reload();
});

$('copiarEnlace').addEventListener('click', async () => {
  const b = $('copiarEnlace');
  const t = b.querySelector('.texto') ?? b; // con icono, el texto va en su propio span
  try {
    await navigator.clipboard.writeText(location.origin + location.pathname + (enlaceActual ? `#${enlaceActual}` : ''));
    t.textContent = 'Copiado ✓';
    b.classList.add('copiado'); // en el móvil solo se ve el icono: se marca el botón
  } catch {
    t.textContent = 'Cópialo de la barra de direcciones';
  }
  setTimeout(() => { t.textContent = 'Copiar enlace'; b.classList.remove('copiado'); }, 2000);
});
$('deCero').addEventListener('click', () => {
  try { localStorage.removeItem(MEMORIA); } catch { /* sin memoria */ }
  history.replaceState(null, '', location.pathname + location.search);
  location.reload();
});

// Los desplegables se abren siempre hacia abajo (ver estilos.css). Si queda poco
// sitio debajo, antes de abrirlos se sube la página lo justo para que quepa la lista.
for (const sel of form.querySelectorAll('select')) {
  sel.addEventListener('pointerdown', () => {
    const falta = sel.getBoundingClientRect().bottom + 260 - innerHeight;
    if (falta > 0) window.scrollBy({ top: falta, behavior: 'instant' });
  });
}
