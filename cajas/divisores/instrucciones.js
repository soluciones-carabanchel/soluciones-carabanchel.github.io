// Instrucciones de montaje de la caja con divisores: una página aparte, lista para imprimir
// o guardar en PDF desde el navegador. Las imágenes salen del visor 3D (una por paso) y los
// textos, del reparto (montaje.js).

import familia from './familia.js';
import { pasosMontaje } from './montaje.js';
import { grosorDivisores } from './geometria.js';
import { huecosDe } from './rejilla.js';
import { rotulo } from '../exportar.js';
import { aspectoDe } from '../../comun/materiales.js';

const AZUL = '#0000ff', ROJO = '#ff0000'; // capas de la app: corte interior y grabado
const ROSA = '#ff2e93';
const GRIS = '#dedad2'; // piezas ya puestas
const n1 = (x) => Number(x.toFixed(1)).toLocaleString('es-ES');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const esMeta = (m) => /metacrilato/i.test(m?.nombre ?? '');
const otroMaterial = (cfg) => cfg.materialDiv !== 'igual';
const nombreMaterial = (m, grosor) => m?.nombre ?? `Retal o material propio de ${n1(grosor)} mm`;

const cuadro = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

/** Recorta el fondo blanco de una captura y la deja en 3:2, con un poco de aire. */
function recortar(lienzo) {
  const { width: W, height: H } = lienzo;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(lienzo, 0, 0);
  const px = g.getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
    const i = (y * W + x) * 4;
    if (255 * 3 - px[i] - px[i + 1] - px[i + 2] > 36) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  if (x1 <= x0) return c.toDataURL('image/jpeg', 0.9);
  const aire = W * 0.03;
  x0 -= aire; y0 -= aire; x1 += aire; y1 += aire;
  let w = x1 - x0, h = y1 - y0;
  if (w / h > 1.5) { const nh = w / 1.5; y0 -= (nh - h) / 2; h = nh; } else { const nw = h * 1.5; x0 -= (nw - w) / 2; w = nw; }
  const out = document.createElement('canvas');
  out.width = Math.round(Math.min(w, 1500)); out.height = Math.round(out.width / 1.5);
  const o = out.getContext('2d');
  o.fillStyle = '#fff'; o.fillRect(0, 0, out.width, out.height);
  o.drawImage(c, x0, y0, w, h, 0, 0, out.width, out.height);
  return out.toDataURL('image/jpeg', 0.9);
}

/** Una imagen por paso, más la caja montada al final. */
async function imagenes(cfg, pasos) {
  const caja = document.createElement('div');
  caja.style.cssText = 'position:fixed;left:-10000px;top:0;width:900px;height:600px;';
  document.body.appendChild(caja);
  const { crearVisor } = await import('../../comun/visor3d.js');
  const v = crearVisor(caja, { fondo: '#ffffff' });
  if (!v.renderer) { caja.remove(); return []; } // sin WebGL: instrucciones sin dibujos
  const todas = familia.ensamblar(cfg).map((p) => ({ ...p, acabado: p.acabado ?? aspectoDe(cfg.material) }));
  const mover = (p, d) => ({ ...p, colocacion: { ...p.colocacion, origen: p.colocacion.origen.map((x, i) => x + d[i]) } });
  const gris = (p) => ({ ...p, acabado: undefined, color: GRIS });
  const vista = (P) => {
    if (!P) return todas;
    const mueve = new Map(P.mueven.map((m) => [m.nombre, m.d]));
    return todas.filter((p) => mueve.has(p.nombre) || P.puestas.includes(p.nombre))
      .map((p) => (mueve.has(p.nombre) ? mover(p, mueve.get(p.nombre)) : gris(p)));
  };
  const fotos = [];
  for (const P of [...pasos, null]) {
    v.mostrar(vista(P), { encuadrar: true });
    await cuadro();
    v.renderer.render(v.escena, v.camara); // y se lee en el mismo instante, antes de que se borre
    fotos.push(recortar(v.renderer.domElement));
  }
  v.destruir();
  caja.remove();
  return fotos;
}

/** Dibujo de una pieza a escala S (px por mm): contorno, agujeros en azul y su texto grabado en rojo. */
function svgPieza(p, S, relleno, trazos) {
  const pts = (c) => c.map(([x, y]) => `${(x * S).toFixed(2)},${((p.h - y) * S).toFixed(2)}`).join(' ');
  // el texto viene con la y hacia abajo, como el dibujo
  const texto = trazos.map((t) => `<polyline points="${t.map(([x, y]) => `${(x * S).toFixed(2)},${(y * S).toFixed(2)}`).join(' ')}"/>`).join('');
  return `<svg width="${(p.w * S + 2).toFixed(1)}" height="${(p.h * S + 2).toFixed(1)}" viewBox="-1 -1 ${p.w * S + 2} ${p.h * S + 2}">
    <polygon points="${pts(p.contorno)}" fill="${relleno}" stroke="#000" stroke-width="1"/>
    ${(p.agujeros ?? []).map((a) => `<polygon points="${pts(a)}" fill="#fff" stroke="${AZUL}" stroke-width="1"/>`).join('')}
    <g fill="none" stroke="${ROJO}" stroke-width="0.8" stroke-linecap="round" stroke-linejoin="round">${texto}</g>
  </svg>`;
}

function documento(cfg, pasos, fotos, base) {
  const otro = otroMaterial(cfg);
  const td = grosorDivisores(cfg) || cfg.grosor;
  const matCaja = cfg.material, matDiv = otro ? cfg.materialDivisores : cfg.material;
  const piezas = familia.piezas(cfg);
  const P = (n) => piezas.find((p) => p.nombre === n);
  const cfgDe = (p) => (p.divisor && otro ? { ...cfg, grosor: td } : cfg);
  const trazosDe = (p) => (cfg.etiquetas ? rotulo(cfgDe(p), p)?.trazos ?? [] : []);
  const relleno = (p) => (esMeta(p.divisor ? matDiv : matCaja) ? '#e3f0f3' : '#f3e6d2');
  // Escala: que la pieza más ancha quepa en media hoja (unos 330 px de 96 por pulgada).
  const S = Math.min(1.2, 330 / Math.max(...piezas.map((p) => p.w)));
  const fig = (p) => svgPieza(p, S, relleno(p), trazosDe(p));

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
  const matDe = (g) => (otro ? ` · ${esc(nombreMaterial(P(g.ps[0]).divisor ? matDiv : matCaja, P(g.ps[0]).divisor ? td : cfg.grosor))}` : '');
  const nDiv = piezas.filter((x) => x.divisor).length;

  const enc = cfg.montaje === 'encajados';
  const foto = (i) => (fotos[i] ? `<img src="${fotos[i]}" alt="">` : '');
  const final = fotos[pasos.length];
  const paso = (p, i) => `<section class="paso${fotos[i] ? '' : ' sin-foto'}"><div class="num">${i + 1}</div><div class="txt"><h3>${p.titulo}</h3><p>${p.texto}</p><p class="ojo">${p.ojo}</p></div>${foto(i)}</section>`;
  const comprueba = enc
    ? `<p>Todas las espigas tienen que quedar a ras por fuera: en las cuatro paredes${cfg.fondoEncajado ? ' y por debajo del fondo' : ''}.</p><p>La caja se sujeta sola. Si alguna unión baila, desmonta esa pieza y pon una gota de cola blanca en la espiga.</p>`
    : '<p>La rejilla tiene que entrar y salir sin forzar, con un poco de holgura por cada lado.</p><p>Si la caja baila, pon una gota de cola blanca en las pestañas; la rejilla, mejor sin cola, para poder sacarla.</p>';

  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Instrucciones de montaje · Caja con divisores</title>
<base href="${esc(base)}">
<link rel="icon" href="../../favicon.svg" type="image/svg+xml">
<link href="https://fonts.googleapis.com/css2?family=Big+Shoulders+Display:wght@800;900&family=IBM+Plex+Mono:wght@400;600&display=swap" rel="stylesheet">
<style>
@page { size: A4; margin: 14mm 14mm 16mm; }
* { box-sizing: border-box; }
html { background: #e8e8e2; }
body { font: 10.5pt/1.45 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; color: #000; margin: 0; }
.hoja { background: #fff; width: 210mm; max-width: 100%; margin: 0 auto 8mm; padding: 14mm; }
img { display: block; max-width: 100%; }
h1, h2, h3 { font-family: 'Big Shoulders Display', 'Arial Narrow', sans-serif; text-transform: uppercase; margin: 0; line-height: 1; }
h1 { font-size: 40pt; } h2 { font-size: 22pt; margin: 0 0 4mm; } h3 { font-size: 16pt; margin-bottom: 2mm; }
.barra { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 10px 16px; background: #000; color: #fff; font: 13px 'IBM Plex Mono', monospace; margin-bottom: 8mm; }
.barra button { font: 900 18px 'Big Shoulders Display', sans-serif; text-transform: uppercase; background: ${ROSA}; color: #000; border: 0; padding: 8px 16px; cursor: pointer; }
.barra button:hover { background: #fff; }
.marca { display: inline-block; background: ${ROSA}; font: 900 13pt 'Big Shoulders Display', sans-serif; text-transform: uppercase; padding: 2mm 3mm; margin-bottom: 5mm; }
.mono { font-family: 'IBM Plex Mono', monospace; font-size: 8.5pt; text-transform: uppercase; letter-spacing: .03em; }
.datos { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); border: 1.5px solid #000; margin: 5mm 0; }
.datos div { padding: 2.5mm 3mm; border-right: 1.5px solid #000; } .datos div:last-child { border-right: 0; }
.datos b { display: block; font: 900 15pt 'Big Shoulders Display', sans-serif; }
.datos small { font-size: 8.5pt; }
.portada > img { width: 100%; height: 100mm; object-fit: cover; border-top: 1.5px solid #000; border-bottom: 1.5px solid #000; }
.antes { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 6mm; margin-top: 5mm; }
.antes ul { margin: 0; padding-left: 4.5mm; } .antes li { margin-bottom: 1.2mm; }
.aviso { margin-top: 5mm; border: 1.5px solid #000; border-left: 3mm solid ${ROSA}; padding: 2.5mm 3mm; font-size: 9pt; line-height: 1.4; }
.aviso b { display: block; font: 900 12pt 'Big Shoulders Display', sans-serif; text-transform: uppercase; margin-bottom: 1mm; }
.piezas { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 5mm 6mm; }
.grupo { border-top: 1.5px solid #000; padding-top: 2mm; break-inside: avoid; }
.grupo .figs { display: flex; gap: 4mm; flex-wrap: wrap; align-items: flex-end; margin-top: 2mm; }
.grupo svg { max-width: 100%; height: auto; }
.leyenda { margin-top: 5mm; font-size: 9pt; color: #444; }
.paso { display: grid; grid-template-columns: 11mm minmax(0, 1fr) minmax(0, 1.15fr); gap: 4mm; align-items: start; border-top: 1.5px solid #000; padding: 4mm 0 5mm; break-inside: avoid; }
.paso.sin-foto { grid-template-columns: 11mm minmax(0, 1fr); }
.paso .num { background: ${ROSA}; font: 900 22pt/11mm 'Big Shoulders Display', sans-serif; text-align: center; height: 11mm; }
.paso img, .final img { width: 100%; border: 1px solid #ccc; }
.paso p { margin: 0 0 2mm; } .ojo { font-size: 9pt; border-left: 3px solid ${ROSA}; padding-left: 2.5mm; color: #333; }
.final { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 6mm; border-top: 1.5px solid #000; padding-top: 4mm; break-inside: avoid; }
.pie { margin-top: 6mm; font: 8pt 'IBM Plex Mono', monospace; color: #555; }
@media (max-width: 640px) {
  .hoja { padding: 16px; }
  .datos, .antes, .piezas, .final { grid-template-columns: minmax(0, 1fr); }
  .datos div { border-right: 0; border-bottom: 1.5px solid #000; } .datos div:last-child { border-bottom: 0; }
  .paso { grid-template-columns: 11mm minmax(0, 1fr); } .paso img { grid-column: 1 / -1; }
}
@media print {
  html { background: #fff; }
  .barra { display: none; }
  .hoja { width: auto; margin: 0; padding: 0; }
  .hoja + .hoja { break-before: page; }
}
</style></head><body>
<div class="barra"><button type="button" onclick="print()">Imprimir o guardar PDF</button><span>En la ventana de imprimir, elige «Guardar como PDF» si lo quieres en archivo.</span></div>
<section class="hoja portada">
  <div class="marca">Soluciones Carabanchel</div>
  <h1>Caja con divisores</h1>
  <p class="mono" style="margin:2mm 0 0">Instrucciones de montaje</p>
  <div class="datos">
    <div><span class="mono">Exterior</span><b>${n1(cfg.ancho)} × ${n1(cfg.fondo)} × ${n1(cfg.alto)} mm</b></div>
    <div><span class="mono">Material</span><b>${esc(nombreMaterial(matCaja, cfg.grosor).replace(' transparente', ''))}</b>${otro ? `<small>divisores: ${esc(nombreMaterial(matDiv, td))}</small>` : ''}</div>
    <div><span class="mono">Compartimentos</span><b>${huecosDe(cfg.rejilla).n}</b><small>${nDiv} divisor${nDiv === 1 ? '' : 'es'}</small></div>
    <div><span class="mono">Divisores</span><b>${enc ? 'Encajados' : 'Sueltos'}</b><small>${enc ? (cfg.fondoEncajado ? 'en paredes y fondo' : 'en las paredes') : 'se pueden sacar'}</small></div>
  </div>
  ${final ? `<img src="${final}" alt="La caja montada">` : ''}
  <div class="antes">
    <div><h3>Antes de empezar</h3><ul>
      <li>Saca todas las piezas de la plancha y limpia los restos del corte de las ranuras${enc ? ' y agujeros' : ''}.</li>
      ${cfg.etiquetas ? '<li>Cada pieza lleva su nombre grabado: P01–P04 las paredes, F01 el fondo y D01… los divisores.</li>' : '<li>Las piezas no llevan nombre grabado: guíate por los dibujos de la página siguiente (P01–P04 las paredes, F01 el fondo y D01… los divisores).</li>'}
      ${esMeta(matCaja) || esMeta(matDiv) ? '<li>Quita el papel protector del metacrilato antes de montar (o después, si prefieres que no se raye).</li>' : ''}
      <li>Prueba un encaje antes de montar: si queda flojo, sube el kerf; si no entra, bájalo (o lija un poco).</li>
    </ul></div>
    <div><h3>Necesitas</h3><ul>
      <li>Las ${piezas.length} piezas de la página siguiente.</li>
      <li>Un mazo de goma o un taco de madera (opcional).</li>
      <li>Cola blanca, solo si algo queda flojo. Bien cortada, la caja se sujeta sola.</li>
    </ul>
    <div class="aviso"><b>Aviso</b>Este manual se genera automáticamente a partir de tu diseño y puede tener algún error. Si un paso no te cuadra, fíate de las piezas${cfg.etiquetas && enc ? ': los nombres grabados y los agujeros mandan' : ''}.</div></div>
  </div>
</section>
<section class="hoja">
  <h2>Las piezas</h2>
  <div class="piezas">${grupos.map((g) => `<div class="grupo"><h3>${g.titulo}</h3><span class="mono">${g.ps.length} ud. · ${n1(P(g.ps[0]).w)} × ${n1(P(g.ps[0]).h)} mm${matDe(g)}</span>
    <div class="figs">${g.ps.map((n) => fig(P(n))).join('')}</div></div>`).join('')}</div>
  <p class="leyenda">Dibujo a escala 1:${n1(1 / (S * 0.2646))} si se imprime al 100 %. ${enc ? `En <b style="color:${AZUL}">azul</b>, los agujeros por los que pasan las espigas de los divisores` : ''}${enc && cfg.etiquetas ? '; en ' : cfg.etiquetas ? 'En ' : ''}${cfg.etiquetas ? `<b style="color:${ROJO}">rojo</b>, el nombre que lleva grabado cada pieza, con su letra, tamaño y sitio` : ''}${enc || cfg.etiquetas ? '.' : ''}</p>
</section>
<section class="hoja">
  <h2>Montaje</h2>
  ${pasos.map(paso).join('')}
  <div class="final">${final ? `<img src="${final}" alt="">` : ''}<div><h3>Comprueba</h3>${comprueba}</div></div>
  <p class="pie">Soluciones Carabanchel · soluciones-carabanchel.github.io/cajas/divisores · Los pasos salen del reparto de tu caja.</p>
</section>
</body></html>`;
}

/** Escribe las instrucciones de esta caja en una pestaña ya abierta. */
export async function escribirInstrucciones(ventana, cfg) {
  const { pasos } = pasosMontaje(cfg);
  const fotos = await imagenes(cfg, pasos).catch(() => []);
  ventana.document.open();
  ventana.document.write(documento(cfg, pasos, fotos, new URL('.', location.href).href));
  ventana.document.close();
}
