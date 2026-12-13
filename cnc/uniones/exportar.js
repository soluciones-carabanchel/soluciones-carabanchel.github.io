// Exportación para la fresadora: DXF para Cut2D (un archivo por trabajo, una capa
// por tipo de trayectoria) y SVG para mirarlo o retocarlo. Medidas en mm.
//
// Capas con los mismos nombres que usa el FabLab en sus archivos para Cut2D:
//   Corte Exterior     perfil por fuera de la pieza
//   Corte Interior     perfil por dentro (agujeros, mortajas)
//   Pocket - pasante   cajeado (pocket) que atraviesa el tablero: las ranuras
//   Pocket - <n>mm     cajeado no pasante; una capa por profundidad (p. ej. «Pocket - 8mm»)
//   Corte en la linea  corte con la fresa centrada en la línea: separa dos piezas juntas de una pasada
//   Taladro            taladros
//   Tablero            contorno del tablero (referencia, no se corta)
//   Final              corte recto para separar el retal que sobra y guardarlo
//   Grabado            líneas de grabado (se usa poco)

import { textoATrazos } from '../../comun/fuente-trazo.js';

export const CAPAS = {
  tablero: { dxf: 'Tablero', color: '#000000', aci: 7, nombre: 'Tablero' },
  exterior: { dxf: 'Corte Exterior', color: '#00c000', aci: 3, nombre: 'Corte exterior' },
  interior: { dxf: 'Corte Interior', color: '#0000ff', aci: 5, nombre: 'Corte interior' },
  pasante: { dxf: 'Pocket - pasante', color: '#00a0c8', aci: 4, nombre: 'Cajeado pasante' },
  cajeado: { dxf: 'Pocket', color: '#00b5b5', aci: 4, nombre: 'Cajeado' },
  enlinea: { dxf: 'Corte en la linea', color: '#b000b0', aci: 6, nombre: 'Corte en línea' },
  taladros: { dxf: 'Taladro', color: '#ff8000', aci: 30, nombre: 'Taladros' },
  final: { dxf: 'Final', color: '#808080', aci: 8, nombre: 'Final (retal)' },
  grabado: { dxf: 'Grabado', color: '#ff0000', aci: 1, nombre: 'Grabado' },
};

/** Nombre de la capa en el DXF: los cajeados no pasantes llevan la profundidad. */
export const capaDXF = (e) => (e.capa === 'cajeado' ? `Pocket - ${String(num(e.prof)).replace('.', ',')}mm` : CAPAS[e.capa].dxf);

/** Capas que aparecen en uno o varios dibujos, en el orden de CAPAS: [{ dxf, color }]. */
export function capasDe(dibujos) {
  const vistas = new Map();
  for (const k of Object.keys(CAPAS)) for (const d of dibujos) for (const e of d.entidades) {
    if (e.capa === k && !vistas.has(capaDXF(e))) vistas.set(capaDXF(e), { dxf: capaDXF(e), color: CAPAS[k].color, aci: CAPAS[k].aci, capa: k });
  }
  return [...vistas.values()];
}

const num = (n) => Number(n.toFixed(3));

/**
 * Lleva las piezas colocadas a un dibujo neutro: { ancho, alto, plancha, entidades: [{capa, pts, cerrada, pieza?}] }
 * (y hacia abajo, origen arriba a la izquierda de la plancha).
 * colocadas: [{ pieza, x, y, girada }] (las piezas de geometria.js, en su sistema con y hacia abajo).
 * El nesting llena desde arriba; aquí se le da la vuelta para que las piezas queden pegadas
 * al 0,0 del DXF (abajo a la izquierda) y lo que sobra, arriba.
 * opciones: { grabarNombres, final: {x1,y1,x2,y2} | null }
 */
export function construirDibujo(plancha, colocadas, opciones = {}) {
  const entidades = [];
  const cajas = [];
  for (const { pieza: p, x, y: yArriba, girada } of colocadas) {
    const y = plancha.alto - yArriba - (girada ? p.w : p.h);
    // girada: 90° en sentido horario (la pieza queda de alto p.w y ancho p.h)
    const tr = girada ? ([px, py]) => [x + (p.h - py), y + px] : ([px, py]) => [x + px, y + py];
    // Para la fresadora: perímetro (perfil) + ranuras como cajeado pasante + cortes en línea.
    entidades.push({ capa: 'exterior', pts: (p.perfil ?? p.contorno).map(tr), cerrada: true, pieza: p.nombre });
    for (const a of p.agujeros ?? []) entidades.push({ capa: 'interior', pts: a.map(tr), cerrada: true });
    for (const b of p.bolsillos ?? []) entidades.push({ capa: 'pasante', pts: b.map(tr), cerrada: true });
    for (const c of p.cajeados ?? []) entidades.push({ capa: 'cajeado', prof: c.prof, pts: c.pts.map(tr), cerrada: true });
    for (const l of p.lineas ?? []) entidades.push({ capa: 'enlinea', pts: l.map(tr), cerrada: false });
    const w = girada ? p.h : p.w, h = girada ? p.w : p.h;
    // rótulos de cada pieza del grupo (en pantalla y, si se pide, grabados)
    const etiquetas = p.rotulos ? p.rotulos.map((r) => {
      const [ex, ey] = tr([r.x, r.y]);
      return { nombre: r.nombre, x: ex, y: ey, tam: r.tam, px: r.x, py: r.y, ph: r.tam * 5 };
    }) : (p.miembros ?? [{ nombre: p.nombre, y: 0, h: p.h, girada: false }]).map((m) => {
      const yy = m.y + m.h * (m.girada ? 0.25 : 0.75); // en la mitad sin ranuras
      const [ex, ey] = tr([p.w / 2, yy]);
      return { nombre: m.nombre, x: ex, y: ey, tam: Math.min(m.h, p.w) / 5, py: yy, ph: m.h };
    });
    cajas.push({ nombre: p.nombre, x, y, w, h, girada, etiquetas });
    if (p.centros) {
      // holguras de la pieza de prueba, grabadas bajo cada ranura
      for (const c of p.centros) {
        const t = String(c.holgura).replace('.', ',');
        for (const tr2 of textoATrazos(t, c.x, p.fondo + 10, 4)) entidades.push({ capa: 'grabado', pts: tr2.map(tr), cerrada: false });
      }
    } else if (opciones.grabarNombres) {
      // nombre en la mitad sin ranuras (abajo en la pieza)
      for (const et of cajas.at(-1).etiquetas) {
        const tam = Math.min(10, et.ph / 6);
        for (const tr2 of textoATrazos(et.nombre, et.px ?? p.w / 6 + 10, et.py, tam)) entidades.push({ capa: 'grabado', pts: tr2.map(tr), cerrada: false });
      }
    }
  }
  if (opciones.tablero) entidades.unshift({ capa: 'tablero', pts: [[0, 0], [plancha.ancho, 0], [plancha.ancho, plancha.alto], [0, plancha.alto]], cerrada: true });
  const f = opciones.final;
  if (f) entidades.push({ capa: 'final', pts: [[f.x1, f.y1], [f.x2, f.y2]], cerrada: false });
  return { ancho: plancha.ancho, alto: plancha.alto, plancha, entidades, cajas };
}

/**
 * Dónde va el corte final para guardar el retal: una recta de lado a lado de la plancha
 * pegada a la zona ocupada, a una distancia que deje pasar la fresa sin tocar las piezas.
 * Devuelve { x1, y1, x2, y2, retal: {ancho, alto} } o null si lo que sobra no merece la pena.
 */
export function corteFinal(plancha, cajas, fresa, minimo = 100) {
  if (!cajas.length) return null;
  const sep = fresa + 3;
  const maxX = Math.max(...cajas.map((c) => c.x + c.w)) + sep;
  const minY = Math.min(...cajas.map((c) => c.y)) - sep; // las piezas están abajo: sobra arriba
  const dcha = plancha.ancho - maxX, arriba = minY;
  const opciones = [];
  if (dcha >= minimo) opciones.push({ x1: maxX, y1: 0, x2: maxX, y2: plancha.alto, retal: { x: maxX, y: 0, ancho: dcha, alto: plancha.alto } });
  if (arriba >= minimo) opciones.push({ x1: 0, y1: minY, x2: plancha.ancho, y2: minY, retal: { x: 0, y: 0, ancho: plancha.ancho, alto: arriba } });
  opciones.sort((a, b) => b.retal.ancho * b.retal.alto - a.retal.ancho * a.retal.alto);
  return opciones[0] ?? null;
}


export function aSVG(d, titulo = '') {
  const linea = (e) => `<path${e.pieza ? ` data-pieza="${e.pieza}"` : ''} d="${e.pts.map(([x, y], i) => `${i ? 'L' : 'M'}${num(x)} ${num(y)}`).join('')}${e.cerrada ? 'Z' : ''}"/>`;
  const grupos = capasDe([d]).map((c) => `  <g id="${c.dxf.replace(/[^\w-]+/g, '_')}" fill="none" stroke="${c.color}" stroke-width="0.2" stroke-linejoin="round" stroke-linecap="round">
    ${d.entidades.filter((e) => capaDXF(e) === c.dxf).map(linea).join('\n    ')}
  </g>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${num(d.ancho)}mm" height="${num(d.alto)}mm" viewBox="0 0 ${num(d.ancho)} ${num(d.alto)}">
  <title>${titulo}</title>
${grupos.join('\n')}
</svg>`;
}

/**
 * DXF R12 (AC1009), el más compatible. Origen en la esquina de abajo a la izquierda de la
 * plancha (y hacia arriba), para que en Cut2D coincida con el origen del trabajo si se
 * define con el tamaño de la plancha. Cada capa con su color; entidades POLYLINE.
 */
export function aDXF(d) {
  const L = [];
  const g = (codigo, valor) => L.push(String(codigo), String(valor));
  const Y = (y) => num(d.alto - y);
  const capas = capasDe([d]);

  g(0, 'SECTION'); g(2, 'HEADER');
  g(9, '$ACADVER'); g(1, 'AC1009');
  g(9, '$INSUNITS'); g(70, 4); // milímetros
  g(9, '$EXTMIN'); g(10, 0); g(20, 0); g(30, 0);
  g(9, '$EXTMAX'); g(10, num(d.ancho)); g(20, num(d.alto)); g(30, 0);
  g(0, 'ENDSEC');

  g(0, 'SECTION'); g(2, 'TABLES');
  g(0, 'TABLE'); g(2, 'LTYPE'); g(70, 1);
  g(0, 'LTYPE'); g(2, 'CONTINUOUS'); g(70, 0); g(3, 'Solid line'); g(72, 65); g(73, 0); g(40, 0);
  g(0, 'ENDTAB');
  g(0, 'TABLE'); g(2, 'LAYER'); g(70, capas.length);
  for (const c of capas) { g(0, 'LAYER'); g(2, c.dxf); g(70, 0); g(62, c.aci); g(6, 'CONTINUOUS'); }
  g(0, 'ENDTAB');
  g(0, 'ENDSEC');

  g(0, 'SECTION'); g(2, 'ENTITIES');
  // Orden pensado para la máquina: grabado, interiores, exteriores y, al final, el corte del retal.
  for (const k of ['tablero', 'grabado', 'taladros', 'cajeado', 'pasante', 'interior', 'enlinea', 'exterior', 'final']) {
    for (const e of d.entidades.filter((x) => x.capa === k)) {
      const capa = capaDXF(e);
      g(0, 'POLYLINE'); g(8, capa); g(66, 1); g(10, 0); g(20, 0); g(30, 0); g(70, e.cerrada ? 1 : 0);
      for (const [x, y] of e.pts) { g(0, 'VERTEX'); g(8, capa); g(10, num(x)); g(20, Y(y)); g(30, 0); }
      g(0, 'SEQEND'); g(8, capa);
    }
  }
  g(0, 'ENDSEC');
  g(0, 'EOF');
  return L.join('\r\n') + '\r\n';
}
