// Instrucciones de montaje de la caja con divisores, para seguirlas en el móvil, la tableta
// o el portátil. Se abren en la misma página de la app con ?instrucciones delante del enlace
// de la caja (…/cajas/divisores/?instrucciones#ancho=…): no se guardan en ningún sitio, se
// fabrican cada vez a partir del enlace. Van paso a paso, cada uno con su 3D, que se puede girar.
// Los textos de los pasos salen del reparto (montaje.js).

import familia from './familia.js';
import { pasosMontaje } from './montaje.js';
import { grosorDivisores } from './geometria.js';
import { huecosDe } from './rejilla.js';
import { rotulo } from '../exportar.js';
import { aspectoDe } from '../../comun/materiales.js';
import qrcode from '../../comun/vendor/qrcode/qrcode.js';

const AZUL = '#0000ff', ROJO = '#ff0000'; // capas de la app: corte interior y grabado
const GRIS = '#dedad2'; // piezas ya puestas
const n1 = (x) => Number(x.toFixed(1)).toLocaleString('es-ES');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const esMeta = (m) => /metacrilato/i.test(m?.nombre ?? '');
const nombreMaterial = (m, grosor) => m?.nombre ?? `Retal o material propio de ${n1(grosor)} mm`;

/** ¿Está la página en modo instrucciones? */
export const enModoInstrucciones = () => new URLSearchParams(location.search).has('instrucciones');

/** Enlace a las instrucciones de una caja, a partir de su enlace de la app («ancho=…&…»). */
export const enlaceInstrucciones = (enlaceCaja) => `${location.origin}${location.pathname}?instrucciones${enlaceCaja ? `#${enlaceCaja}` : ''}`;

/** Código QR en SVG (con su margen blanco). */
export function svgQR(texto) {
  const qr = qrcode(0, 'M');
  qr.addData(texto);
  qr.make();
  const n = qr.getModuleCount(), m = 4;
  let d = '';
  for (let f = 0; f < n; f++) for (let c = 0; c < n; c++) if (qr.isDark(f, c)) d += `M${c + m} ${f + m}h1v1h-1z`;
  return `<svg class="qr" viewBox="0 0 ${n + 2 * m} ${n + 2 * m}" shape-rendering="crispEdges" role="img" aria-label="Código QR de las instrucciones"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

// Pegamento según el material, por si algo queda flojo: la cola blanca no agarra en el plástico.
const esPlastico = (m) => m?.tipo === 'Plástico';
const gota = (a, b) => (esPlastico(a) || esPlastico(b)
  ? (esPlastico(a) && esPlastico(b) ? 'pegamento para metacrilato' : 'cianoacrilato en gel')
  : 'cola blanca');
function pegamento(caja, div) {
  const p = esPlastico(caja), q = esPlastico(div);
  const base = 'solo si algo queda flojo: bien cortada, la caja se sujeta sola.';
  if (!p && !q) return `Cola blanca (de carpintero), ${base}`;
  if (p && q) return `Pegamento para metacrilato (cemento acrílico, tipo Acrifix) o cianoacrilato en gel, poca cantidad y con la habitación ventilada, ${base} La cola blanca no agarra en el plástico.`;
  return `Cianoacrilato en gel, que pega madera con plástico; poca cantidad, ${base} La cola blanca no agarra en el plástico.`;
}

/** Dibujo de una pieza: contorno, agujeros en azul y su texto grabado en rojo, como en el plano. */
function svgPieza(p, relleno, trazos, ancho) {
  const pts = (c) => c.map(([x, y]) => `${x.toFixed(2)},${(p.h - y).toFixed(2)}`).join(' ');
  const texto = trazos.map((t) => `<polyline points="${t.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ')}"/>`).join('');
  return `<svg viewBox="-1 -1 ${p.w + 2} ${p.h + 2}" style="width:calc(100% * ${(p.w / ancho).toFixed(4)})">
    <polygon points="${pts(p.contorno)}" fill="${relleno}" stroke="#000" stroke-width=".6" vector-effect="non-scaling-stroke"/>
    ${(p.agujeros ?? []).map((a) => `<polygon points="${pts(a)}" fill="#fff" stroke="${AZUL}" stroke-width="1" vector-effect="non-scaling-stroke"/>`).join('')}
    <g fill="none" stroke="${ROJO}" stroke-width=".45" stroke-linecap="round" stroke-linejoin="round">${texto}</g>
  </svg>`;
}

/** Las pantallas de las instrucciones: inicio, piezas, un paso por unión y comprobación final. */
function pantallas(cfg) {
  const otro = cfg.materialDiv !== 'igual';
  const td = grosorDivisores(cfg) || cfg.grosor;
  const matCaja = cfg.material, matDiv = otro ? cfg.materialDivisores : cfg.material;
  const enc = cfg.montaje === 'encajados';
  const piezas = familia.piezas(cfg);
  const P = (n) => piezas.find((p) => p.nombre === n);
  const nDiv = piezas.filter((x) => x.divisor).length;
  const { pasos } = pasosMontaje(cfg);

  // Inicio
  const datos = [
    ['Exterior', `${n1(cfg.ancho)} × ${n1(cfg.fondo)} × ${n1(cfg.alto)} mm`, ''],
    ['Material', esc(nombreMaterial(matCaja, cfg.grosor)), otro ? `divisores: ${esc(nombreMaterial(matDiv, td))}` : ''],
    ['Compartimentos', huecosDe(cfg.rejilla).n, `${nDiv} divisor${nDiv === 1 ? '' : 'es'}`],
    ['Divisores', enc ? 'Encajados' : 'Sueltos', enc ? (cfg.fondoEncajado ? 'en paredes y fondo' : 'en las paredes') : 'se pueden sacar'],
  ];
  const inicio = `<dl class="ins-datos">${datos.map(([k, v, s]) => `<div><dt>${k}</dt><dd>${v}${s ? `<small>${s}</small>` : ''}</dd></div>`).join('')}</dl>
    <h3>Antes de empezar</h3><ul>
      <li>Saca todas las piezas de la plancha y limpia los restos del corte de las ranuras${enc ? ' y agujeros' : ''}.</li>
      <li>${cfg.etiquetas ? 'Cada pieza lleva su nombre grabado' : 'Las piezas no llevan nombre grabado: guíate por los dibujos de la pantalla siguiente'}: P01–P04 las paredes, F01 el fondo y D01… los divisores.</li>
      ${esMeta(matCaja) || esMeta(matDiv) ? '<li>Quita el papel protector del metacrilato antes de montar (o después, si prefieres que no se raye).</li>' : ''}
      <li>Prueba un encaje antes de montar: si queda flojo, sube el kerf; si no entra, bájalo (o lija un poco).</li>
    </ul>
    <h3>Necesitas</h3><ul>
      <li>Las ${piezas.length} piezas.</li>
      <li>Un mazo de goma o un taco de madera (opcional).</li>
      <li>${pegamento(matCaja, matDiv)}</li>
    </ul>
    <p class="ins-aviso"><b>Aviso</b>Estas instrucciones se generan automáticamente a partir de tu diseño y pueden tener algún error. Si un paso no te cuadra, fíate de las piezas${cfg.etiquetas && enc ? ': los nombres grabados y los agujeros mandan' : ''}.</p>`;

  // Piezas
  const cfgDe = (p) => (p.divisor && otro ? { ...cfg, grosor: td } : cfg);
  const trazosDe = (p) => (cfg.etiquetas ? rotulo(cfgDe(p), p)?.trazos ?? [] : []);
  const relleno = (p) => (esMeta(p.divisor ? matDiv : matCaja) ? '#e3f0f3' : '#f3e6d2');
  const grupos = [
    { titulo: 'Fondo', ps: ['F01'] },
    { titulo: 'Frente y trasera', ps: ['P01', 'P03'] },
    { titulo: 'Laterales', ps: ['P04', 'P02'] },
  ].filter((g) => g.ps.every(P));
  const porMedida = new Map();
  for (const p of piezas.filter((x) => x.divisor)) {
    const k = `${n1(p.w)} × ${n1(p.h)}`;
    porMedida.set(k, [...(porMedida.get(k) ?? []), p.nombre]);
  }
  for (const [, ns] of porMedida) grupos.push({ titulo: `Divisor${ns.length > 1 ? 'es' : ''} ${ns.join(', ')}`, ps: ns });
  const ancho = Math.max(...piezas.map((p) => p.w)); // todas a la misma escala
  const piezasHTML = `<div class="ins-piezas">${grupos.map((g) => {
    const p0 = P(g.ps[0]);
    const mat = otro ? ` · ${esc(nombreMaterial(p0.divisor ? matDiv : matCaja, p0.divisor ? td : cfg.grosor))}` : '';
    return `<div class="ins-grupo"><h3>${g.titulo}</h3><span class="ins-medida">${g.ps.length} ud. · ${n1(p0.w)} × ${n1(p0.h)} mm${mat}</span>
      <div class="ins-figs">${g.ps.map((n) => { const p = P(n); return svgPieza(p, relleno(p), trazosDe(p), ancho); }).join('')}</div></div>`;
  }).join('')}</div>
    <p class="ins-leyenda">Todas a la misma escala.${enc ? ` En <b style="color:${AZUL}">azul</b>, los agujeros por los que pasan las lengüetas de los divisores.` : ''}${cfg.etiquetas ? ` En <b style="color:${ROJO}">rojo</b>, el nombre que lleva grabado cada pieza, con su letra, tamaño y sitio.` : ''}</p>`;

  // Comprobación final
  const comprueba = enc
    ? `<p>Todas las lengüetas tienen que quedar a ras por fuera: en las cuatro paredes${cfg.fondoEncajado ? ' y por debajo del fondo' : ''}.</p><p>La caja se sujeta sola. Si alguna unión baila, desmonta esa pieza y pon una gota de ${gota(matCaja, matDiv)} en la lengüeta.</p>`
    : `<p>La rejilla tiene que entrar y salir sin forzar, con un poco de holgura por cada lado.</p><p>Si la caja baila, pon una gota de ${gota(matCaja, matCaja)} en las pestañas; la rejilla, mejor sin pegar, para poder sacarla.</p>`;

  return [
    { etiqueta: 'Inicio', titulo: 'Caja con divisores', html: inicio, vista: null },
    { etiqueta: 'Piezas', titulo: 'Las piezas', html: piezasHTML, sin3d: true },
    ...pasos.map((p, i) => ({ etiqueta: `Paso ${i + 1}`, num: i + 1, titulo: p.titulo, html: `<p>${p.texto}</p><p class="ins-ojo">${p.ojo}</p>`, vista: p })),
    { etiqueta: 'Fin', titulo: 'Comprueba', html: comprueba, vista: null },
  ];
}

/** Sustituye la app por las instrucciones de esta caja. enlaceApp: la caja abierta en la app. */
export async function mostrarInstrucciones(cfg, enlaceApp) {
  document.body.classList.add('modo-instrucciones');
  document.title = 'Instrucciones de montaje · Caja con divisores · Soluciones Carabanchel';
  const lista = pantallas(cfg);
  const nPasos = lista.filter((x) => x.num).length;
  const raiz = document.createElement('main');
  raiz.className = 'instrucciones';
  raiz.innerHTML = `
    <div class="ins-cab">
      <div><span class="ins-sello">Instrucciones de montaje</span><a class="ins-app" href="${esc(enlaceApp)}">Abrir la caja en la app</a></div>
      <ol class="ins-progreso">${lista.map((x, i) => `<li><button type="button" data-ir="${i}" title="${esc(x.etiqueta)}: ${esc(x.titulo)}">${x.num ?? (i === 0 ? '·' : i === 1 ? 'P' : '✓')}</button></li>`).join('')}</ol>
    </div>
    <div class="ins-cuerpo">
      <div class="ins-3d"><div class="ins-visor"></div><span class="ins-gira">Arrastra para girar · pellizca para acercar</span></div>
      <article class="ins-texto"></article>
    </div>
    <nav class="ins-nav">
      <button type="button" class="boton secundario" data-mover="-1">← Anterior</button>
      <span class="ins-donde"></span>
      <button type="button" class="boton" data-mover="1">Siguiente →</button>
    </nav>`;
  document.querySelector('header.cabecera').after(raiz);

  const $ = (s) => raiz.querySelector(s);
  // 3D: un solo visor; cada paso cambia lo que se ve.
  const todas = familia.ensamblar(cfg).map((p) => ({ ...p, acabado: p.acabado ?? aspectoDe(cfg.material) }));
  const mover = (p, d) => ({ ...p, colocacion: { ...p.colocacion, origen: p.colocacion.origen.map((x, i) => x + d[i]) } });
  const gris = (p) => ({ ...p, acabado: undefined, color: GRIS });
  const vista = (P) => {
    if (!P) return todas;
    const mueve = new Map(P.mueven.map((m) => [m.nombre, m.d]));
    return todas.filter((p) => mueve.has(p.nombre) || P.puestas.includes(p.nombre))
      .map((p) => (mueve.has(p.nombre) ? mover(p, mueve.get(p.nombre)) : gris(p)));
  };
  let visor = null;
  try {
    const { crearVisor } = await import('../../comun/visor3d.js');
    visor = crearVisor($('.ins-visor'), { fondo: '#f2f2ee' });
  } catch { /* sin 3D: solo texto */ }

  let actual = 0;
  const ir = (i) => {
    actual = Math.max(0, Math.min(lista.length - 1, i));
    const x = lista[actual];
    $('.ins-texto').innerHTML = `<h2>${x.num ? `<span class="ins-num">${x.num}</span>` : ''}${x.titulo}</h2>${x.html}`;
    $('.ins-3d').hidden = !!x.sin3d;
    raiz.classList.toggle('sin3d', !!x.sin3d);
    if (!x.sin3d) visor?.mostrar(vista(x.vista), { encuadrar: true });
    raiz.querySelectorAll('[data-ir]').forEach((b, k) => {
      b.setAttribute('aria-current', String(k === actual));
      b.classList.toggle('hecho', k < actual);
    });
    $('.ins-donde').textContent = x.num ? `Paso ${x.num} de ${nPasos}` : x.etiqueta;
    $('[data-mover="-1"]').disabled = actual === 0;
    const sig = $('[data-mover="1"]');
    sig.disabled = actual === lista.length - 1;
    sig.textContent = actual === 0 ? 'Empezar →' : 'Siguiente →';
    window.scrollTo({ top: 0 });
  };
  raiz.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ir], [data-mover]');
    if (!b) return;
    ir(b.dataset.ir != null ? Number(b.dataset.ir) : actual + Number(b.dataset.mover));
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') ir(actual + 1);
    if (e.key === 'ArrowLeft') ir(actual - 1);
  });
  ir(0);
}
