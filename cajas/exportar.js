// Exportación del despiece a SVG y DXF. Medidas en milímetros.
//
// Capas según las plantillas del FabLab:
//   corte exterior   → verde   (SVG #00FF00, DXF color 3)
//   corte interior   → azul    (SVG #0000FF, DXF color 5; agujeros dentro de las piezas)
//   grabado vectorial → rojo    (SVG #FF0000, DXF color 1)
//   marco de plancha → magenta (SVG #FF00FF, DXF color 6)

export const CAPAS = {
  corte: { svg: 'corte-exterior', dxf: 'CORTE_EXTERIOR', color: '#00FF00', aci: 3 },
  interior: { svg: 'corte-interior', dxf: 'CORTE_INTERIOR', color: '#0000FF', aci: 5 },
  grabado: { svg: 'grabado-vectorial', dxf: 'GRABADO_VECTORIAL', color: '#FF0000', aci: 1 },
  marco: { svg: 'marco', dxf: 'MARCO', color: '#FF00FF', aci: 6 },
};

import { textoATrazos, anchoTexto } from '../comun/fuente-trazo.js';

const num = (n) => Number(n.toFixed(3));
const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Posiciones del texto en la pieza: fila (a arriba, m medio, b abajo) y columna
// (i izquierda, c centro, d derecha). Giro en grados, en sentido horario.
export const POSICIONES = ['ai', 'ac', 'ad', 'mi', 'mc', 'md', 'bi', 'bc', 'bd'];

/**
 * Texto de una pieza en su propio sistema (mm, y hacia abajo, origen arriba a la
 * izquierda de la pieza montada). Devuelve null si la pieza va sin texto.
 * cfg.rotulos[nombre] = { texto, tam, pos, giro }: lo que falte toma el valor por
 * defecto (el nombre, tamaño automático, centro, 0°).
 */
export function rotulo(cfg, p) {
  const r = cfg.rotulos?.[p.nombre] ?? {};
  const texto = r.texto ?? p.nombre;
  if (!texto.trim()) return null;
  const giro = ((r.giro ?? 0) % 360 + 360) % 360;
  const pos = POSICIONES.includes(r.pos) ? r.pos : p.posTexto ?? 'mc'; // cada pieza puede traer su sitio por defecto
  const tumbado = giro % 180 !== 0;
  // Medidas de la pieza vistas en la dirección del texto.
  const W = tumbado ? p.h : p.w;
  const H = tumbado ? p.w : p.h;
  // tamaño automático: el que trae la pieza (p. ej. 3,5 mm en los divisores) o según su tamaño
  const auto = p.tamTexto ?? Math.max(3, Math.min(8, H / 7, (W * 0.8) / anchoTexto(texto, 1)));
  const tam = r.tam > 0 ? r.tam : auto;
  const largo = anchoTexto(texto, tam);
  const caja = tumbado ? { w: tam, h: largo } : { w: largo, h: tam }; // en la pieza
  const m = cfg.grosor + 2; // margen: fuera de la zona de pestañas
  const cx = pos[1] === 'i' ? m + caja.w / 2 : pos[1] === 'd' ? p.w - m - caja.w / 2 : p.w / 2;
  const cy = pos[0] === 'a' ? m + caja.h / 2 : pos[0] === 'b' ? p.h - m - caja.h / 2 : p.h / 2;
  const girar = {
    0: ([a, b]) => [a, b], 90: ([a, b]) => [-b, a], 180: ([a, b]) => [-a, -b], 270: ([a, b]) => [b, -a],
  }[giro] ?? (([a, b]) => [a, b]);
  const trazos = textoATrazos(texto, 0, 0, tam).map((tr) => tr.map((q) => {
    const [a, b] = girar(q);
    return [cx + a, cy + b];
  }));
  const cabe = caja.w <= p.w - 2 * m + 1e-6 && caja.h <= p.h - 2 * m + 1e-6;
  return { texto, tam, auto, pos, giro, cx, cy, cabe, trazos };
}

/**
 * Pasa las piezas colocadas a un dibujo neutro (y hacia abajo, origen arriba a la izquierda).
 * Devuelve { ancho, alto, marco: {ancho, alto}, cortes: [[x,y]...][], textos: [{x,y,tam,auto,pos,giro,cabe,pieza,texto,trazos}],
 *   piezas: [{nombre,x,y,w,h}] }
 * cfg.rotulos: ver rotulo().
 * Los textos van en fuente de trazo único: `trazos` son polilíneas abiertas que el
 * láser graba en una sola pasada.
 */
export function construirDibujo(cfg, disposicion) {
  const ancho = Math.max(cfg.plancha.ancho, disposicion.ancho);
  const alto = Math.max(cfg.plancha.alto, disposicion.alto);
  const cortes = [];
  const interiores = []; // agujeros de las piezas (corte interior), si los hay
  const textos = [];
  const piezas = []; // rectángulo de cada pieza en la plancha (para editar su texto en el plano)
  for (const { pieza: p, x, y, girada } of disposicion.colocadas) {
    const tr = girada
      ? ([px, py]) => [x + py, y + px]
      : ([px, py]) => [x + px, y + (p.h - py)];
    cortes.push(p.contorno.map(tr));
    for (const a of p.agujeros ?? []) interiores.push(a.map(tr));
    const w = girada ? p.h : p.w;
    const h = girada ? p.w : p.h;
    piezas.push({ nombre: p.nombre, x, y, w, h });
    if (cfg.etiquetas) {
      const t = rotulo(cfg, p);
      if (t) {
        // El texto se coloca en el sistema de la pieza (x a la derecha, y hacia abajo,
        // con la pieza derecha como queda montada) y luego se lleva a la plancha.
        const aPlancha = girada ? ([u, v]) => [x + p.h - v, y + u] : ([u, v]) => [x + u, y + v];
        const c = aPlancha([t.cx, t.cy]);
        textos.push({ ...t, x: c[0], y: c[1], pieza: p.nombre, trazos: t.trazos.map((tr) => tr.map(aPlancha)) });
      }
    }
  }
  return { ancho, alto, marco: { ancho: cfg.plancha.ancho, alto: cfg.plancha.alto }, cortes, interiores, textos, piezas };
}

export function aSVG(d, titulo = '') {
  const trazo = 0.1; // línea fina pero visible al abrir el archivo; en el software del láser se ajusta antes de lanzar
  const cerrado = (c) => `<path d="${c.map(([x, y], i) => `${i ? 'L' : 'M'}${num(x)} ${num(y)}`).join('')}Z"/>`;
  const paths = d.cortes.map(cerrado);
  const agujeros = (d.interiores ?? []).map(cerrado);
  const linea = (t) => t.map(([x, y], i) => `${i ? 'L' : 'M'}${num(x)} ${num(y)}`).join('');
  const textos = d.textos.map((t) => `<path data-texto="${esc(t.texto)}" d="${t.trazos.map(linea).join('')}"/>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${num(d.ancho)}mm" height="${num(d.alto)}mm" viewBox="0 0 ${num(d.ancho)} ${num(d.alto)}">
  <title>${titulo}</title>
${d.marco ? `  <g id="${CAPAS.marco.svg}" class="marco" fill="none" stroke="${CAPAS.marco.color}" stroke-width="${trazo}">
    <rect x="0" y="0" width="${num(d.marco.ancho)}" height="${num(d.marco.alto)}"/>
  </g>
` : ''}  <g id="${CAPAS.grabado.svg}" class="grabado" fill="none" stroke="${CAPAS.grabado.color}" stroke-width="${trazo}" stroke-linecap="round" stroke-linejoin="round">
    ${textos.join('\n    ')}
  </g>
${agujeros.length ? `  <g id="${CAPAS.interior.svg}" class="interior" fill="none" stroke="${CAPAS.interior.color}" stroke-width="${trazo}" stroke-linejoin="miter">
    ${agujeros.join('\n    ')}
  </g>
` : ''}  <g id="${CAPAS.corte.svg}" class="corte" fill="none" stroke="${CAPAS.corte.color}" stroke-width="${trazo}" stroke-linejoin="miter">
    ${paths.join('\n    ')}
  </g>
</svg>`;
}

/**
 * DXF R12 (AC1009): el formato más compatible (Illustrator, Rhino, AutoCAD, LibreCAD,
 * software de los láseres). Cada tipo de línea va en su capa con su color, y las
 * entidades usan el color «por capa». Unidades: milímetros (y hacia arriba).
 */
export function aDXF(d) {
  const L = [];
  const g = (codigo, valor) => L.push(String(codigo), String(valor));
  const Y = (y) => num(d.alto - y);

  g(0, 'SECTION'); g(2, 'HEADER');
  g(9, '$ACADVER'); g(1, 'AC1009');
  g(9, '$INSBASE'); g(10, 0); g(20, 0); g(30, 0);
  g(9, '$EXTMIN'); g(10, 0); g(20, 0); g(30, 0);
  g(9, '$EXTMAX'); g(10, num(d.ancho)); g(20, num(d.alto)); g(30, 0);
  g(0, 'ENDSEC');

  g(0, 'SECTION'); g(2, 'TABLES');
  g(0, 'TABLE'); g(2, 'LTYPE'); g(70, 1);
  g(0, 'LTYPE'); g(2, 'CONTINUOUS'); g(70, 0); g(3, 'Solid line'); g(72, 65); g(73, 0); g(40, 0);
  g(0, 'ENDTAB');
  const interiores = d.interiores ?? [];
  const capas = [CAPAS.corte, ...(interiores.length ? [CAPAS.interior] : []), CAPAS.grabado, CAPAS.marco];
  g(0, 'TABLE'); g(2, 'LAYER'); g(70, capas.length);
  for (const c of capas) {
    g(0, 'LAYER'); g(2, c.dxf); g(70, 0); g(62, c.aci); g(6, 'CONTINUOUS');
  }
  g(0, 'ENDTAB');
  g(0, 'TABLE'); g(2, 'STYLE'); g(70, 1);
  g(0, 'STYLE'); g(2, 'STANDARD'); g(70, 0); g(40, 0); g(41, 1); g(50, 0); g(71, 0); g(42, 2.5); g(3, 'txt'); g(4, '');
  g(0, 'ENDTAB');
  g(0, 'ENDSEC');

  const polilinea = (capa, puntos, cerrada = true) => {
    g(0, 'POLYLINE'); g(8, capa); g(66, 1); g(10, 0); g(20, 0); g(30, 0); g(70, cerrada ? 1 : 0); // 70=1: cerrada
    for (const [x, y] of puntos) {
      g(0, 'VERTEX'); g(8, capa); g(10, num(x)); g(20, Y(y)); g(30, 0);
    }
    g(0, 'SEQEND'); g(8, capa);
  };

  g(0, 'SECTION'); g(2, 'ENTITIES');
  const m = d.marco;
  if (m) polilinea(CAPAS.marco.dxf, [[0, 0], [m.ancho, 0], [m.ancho, m.alto], [0, m.alto]]); // sin marco en la prueba de kerf
  // Primero los agujeros: el láser corta antes lo de dentro, con la pieza aún sujeta a la plancha.
  for (const c of interiores) polilinea(CAPAS.interior.dxf, c);
  for (const c of d.cortes) polilinea(CAPAS.corte.dxf, c);
  // Textos en trazo único: polilíneas abiertas, no entidades TEXT (que el láser rellenaría o
  // contornearía con la fuente del programa).
  for (const t of d.textos) for (const tr of t.trazos) polilinea(CAPAS.grabado.dxf, tr, false);
  g(0, 'ENDSEC');
  g(0, 'EOF');
  return L.join('\r\n') + '\r\n';
}
