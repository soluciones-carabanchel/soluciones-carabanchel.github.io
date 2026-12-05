// Editor de compartimentos: la planta de la caja vista desde arriba, con una cuadrícula
// sobre la que se reparten los divisores.
//
// Herramientas:
// - Pincel: se empieza dentro de un hueco y las celdas por las que se pasa se le suman.
// - Rectángulo: igual, pero un rectángulo de celdas de golpe.
// - Divisor: se arrastra por las líneas de la cuadrícula para poner divisores; si se
//   empieza sobre uno que ya existe, se va borrando.
// Con pincel y rectángulo, arrastrar una línea de la cuadrícula la mueve entera.
// El reparto se guarda como rejilla (ver rejilla.js): las líneas como fracción del hueco
// interior, así se estira solo si cambian las medidas de la caja.

import { todosLosTramos, tramosDe, conTramos, rejillaIgual, divisoresDe, huecosDe } from './rejilla.js';

const NS = 'http://www.w3.org/2000/svg';
const S = 4; // unidades del dibujo por mm
const MIN = 10; // hueco mínimo entre ejes de divisor, sin contar su grosor (mm)
const E = 1e-6;
const r1 = (n) => Math.round(n);

/**
 * el: { svg, ayuda, herramientas (botones con data-h), deshacer, columnas, filas (output),
 *   colMenos, colMas, filMenos, filMas, igualar, separar, separarTodo, vaciar, huecos, uniones, unionesNota }
 * alCambiar(rejilla): se llama cada vez que el reparto cambia.
 */
export function crearEditor(el, alCambiar) {
  const svg = el.svg;
  // Medidas en mm: hueco interior, grosor de las paredes y de los divisores.
  let W = 194, H = 134, TC = 3, T = 3;
  // Estado: fracciones de las líneas y tramos con divisor.
  let fx = [0, 1 / 3, 2 / 3, 1], fy = [0, 0.5, 1], D = new Set(tramosDe(rejillaIgual(3, 2)));
  let herramienta = 'pincel', seleccion = null, avisoTxt = '';
  let pinta = null, mueve = null, linea = null, encimaLinea = null, encimaBloque = null, encimaVertice = null;
  const historia = [];

  const nc = () => fx.length - 1, nf = () => fy.length - 1;
  const xs = () => fx.map((f) => f * W), ys = () => fy.map((f) => f * H);
  const todos = () => todosLosTramos(nc(), nf());
  const rejilla = () => conTramos([...fx], [...fy], D);
  const avisar = () => alCambiar(rejilla());

  const guardar = () => { historia.push(JSON.stringify({ fx, fy, D: [...D] })); if (historia.length > 80) historia.shift(); el.deshacer.disabled = false; };
  function deshacer() {
    const e = historia.pop(); if (!e) return;
    const o = JSON.parse(e); fx = o.fx; fy = o.fy; D = new Set(o.D);
    seleccion = null; el.deshacer.disabled = !historia.length; dibujar(); avisar();
  }

  // ---------- Huecos ----------
  const entre = (i, j, a, b) => (i !== a ? `v,${Math.max(i, a)},${j}` : `h,${i},${Math.max(j, b)}`);
  const grupos = () => huecosDe(rejilla()).grupo;
  function bloques() {
    const g = grupos(), X = xs(), Y = ys(), m = new Map();
    for (let j = 0; j < nf(); j++) for (let i = 0; i < nc(); i++) {
      const k = g[j * nc() + i];
      const b = m.get(k) ?? { id: k, celdas: [], i0: i, j0: j, i1: i, j1: j };
      b.celdas.push({ i, j });
      b.i0 = Math.min(b.i0, i); b.j0 = Math.min(b.j0, j); b.i1 = Math.max(b.i1, i); b.j1 = Math.max(b.j1, j);
      m.set(k, b);
    }
    return [...m.values()].map((b) => ({ ...b, rect: b.celdas.length === (b.i1 - b.i0 + 1) * (b.j1 - b.j0 + 1),
      x: X[b.i0], y: Y[b.j0], w: X[b.i1 + 1] - X[b.i0], h: Y[b.j1 + 1] - Y[b.j0] }));
  }
  function uniones() {
    let cruces = 0, tes = 0, eles = 0, sueltos = 0;
    for (let i = 1; i < nc(); i++) for (let j = 1; j < nf(); j++) {
      const ar = D.has(`v,${i},${j - 1}`), ab = D.has(`v,${i},${j}`), iz = D.has(`h,${i - 1},${j}`), de = D.has(`h,${i},${j}`);
      const n = ar + ab + iz + de;
      if (n === 4) cruces++; else if (n === 3) tes++; else if (n === 1) sueltos++;
      else if (n === 2 && !(ar && ab) && !(iz && de)) eles++;
    }
    return { cruces, tes, eles, sueltos };
  }

  // ---------- Pintar ----------
  // Las celdas pintadas pasan al hueco donde empezó el trazo: se quitan los divisores que las
  // separan de él y se ponen los que las separan de los demás. Los divisores sueltos que no
  // tocan ninguna celda pintada se quedan como estaban.
  function aplicarPintura(tr) {
    const g = [...tr.g0];
    for (const k of tr.pintadas) g[k] = tr.pintura;
    const nuevo = new Set();
    for (const t of todos()) {
      const [dir, a, b] = t.split(','); const i = +a, j = +b;
      const [k1, k2] = dir === 'v' ? [j * nc() + i - 1, j * nc() + i] : [(j - 1) * nc() + i, j * nc() + i];
      if (g[k1] !== g[k2]) nuevo.add(t);
      else if (tr.D0.has(t) && !tr.pintadas.has(k1) && !tr.pintadas.has(k2)) nuevo.add(t);
    }
    D = nuevo;
  }

  // ---------- Coordenadas ----------
  function punto(e) {
    const r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal;
    return { x: ((e.clientX - r.left) / r.width) * vb.width / S - TC, y: ((e.clientY - r.top) / r.height) * vb.height / S - TC };
  }
  function celda(p) {
    const X = xs(), Y = ys();
    const i = X.findIndex((x, k) => k < nc() && p.x >= x && p.x <= X[k + 1]);
    const j = Y.findIndex((y, k) => k < nf() && p.y >= y && p.y <= Y[k + 1]);
    return i < 0 || j < 0 ? null : { i, j };
  }
  const masCerca = (v, x) => v.reduce((m, y, k) => (Math.abs(y - x) < Math.abs(v[m] - x) ? k : m), 0);
  const vertice = (p) => ({ i: masCerca(xs(), p.x), j: masCerca(ys(), p.y) });
  function tramosEntre(a, b) {
    const t = [];
    if (Math.abs(b.i - a.i) >= Math.abs(b.j - a.j)) {
      if (a.j <= 0 || a.j >= nf()) return t;
      for (let i = Math.min(a.i, b.i); i < Math.max(a.i, b.i); i++) t.push(`h,${i},${a.j}`);
    } else {
      if (a.i <= 0 || a.i >= nc()) return t;
      for (let j = Math.min(a.j, b.j); j < Math.max(a.j, b.j); j++) t.push(`v,${a.i},${j}`);
    }
    return t;
  }

  // ---------- Ratón y dedo ----------
  svg.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    avisoTxt = '';
    const p = punto(e);
    if (herramienta === 'linea') {
      const v = vertice(p);
      linea = { a: v, b: v, borra: null };
      svg.setPointerCapture(e.pointerId); dibujar(); return;
    }
    const l = e.target.dataset?.linea;
    if (l) {
      const dir = l[0], k = Number(l.slice(1));
      guardar();
      mueve = { dir, k, p0: p, c0: dir === 'v' ? fx[k] * W : fy[k] * H, movido: false };
      svg.setPointerCapture(e.pointerId); dibujar(); return;
    }
    const c = celda(p);
    if (!c) return;
    guardar();
    const g0 = grupos();
    pinta = { a: c, b: c, movido: false, g0, D0: new Set(D), pintura: g0[c.j * nc() + c.i], pintadas: new Set(), ultimo: p };
    svg.setPointerCapture(e.pointerId); dibujar();
  });
  svg.addEventListener('pointermove', (e) => {
    const p = punto(e);
    if (linea) {
      const v = vertice(p);
      if (v.i !== linea.b.i || v.j !== linea.b.j) {
        linea.b = v;
        const t = tramosEntre(linea.a, linea.b);
        if (linea.borra === null && t.length) linea.borra = D.has(t[0]); // empezar sobre un divisor: borrar
        dibujar();
      }
      return;
    }
    if (mueve) {
      const f = mueve.dir === 'v' ? fx : fy, L = mueve.dir === 'v' ? W : H;
      const lo = f[mueve.k - 1] * L + MIN + T, hi = f[mueve.k + 1] * L - MIN - T;
      const c = Math.max(lo, Math.min(hi, mueve.c0 + (mueve.dir === 'v' ? p.x - mueve.p0.x : p.y - mueve.p0.y)));
      if (lo <= hi) f[mueve.k] = c / L;
      mueve.movido = true; dibujar(); return;
    }
    if (pinta) {
      let cambio = false;
      if (herramienta === 'pincel') {
        // se recorre el tramo desde el último punto para no saltarse celdas si el cursor va rápido
        const q = pinta.ultimo, n = Math.max(1, Math.ceil(Math.hypot(p.x - q.x, p.y - q.y) / 2));
        for (let t = 1; t <= n; t++) {
          const c = celda({ x: q.x + ((p.x - q.x) * t) / n, y: q.y + ((p.y - q.y) * t) / n });
          if (!c) continue;
          const k = c.j * nc() + c.i;
          if (c.i !== pinta.a.i || c.j !== pinta.a.j) pinta.movido = true;
          if (pinta.g0[k] !== pinta.pintura && !pinta.pintadas.has(k)) { pinta.pintadas.add(k); cambio = true; }
        }
        pinta.ultimo = p;
      } else {
        const c = celda(p);
        if (c && (c.i !== pinta.b.i || c.j !== pinta.b.j)) {
          pinta.b = c; pinta.movido = true; cambio = true;
          const { a, b } = pinta;
          pinta.pintadas = new Set();
          for (let j = Math.min(a.j, b.j); j <= Math.max(a.j, b.j); j++) for (let i = Math.min(a.i, b.i); i <= Math.max(a.i, b.i); i++) {
            const k = j * nc() + i;
            if (pinta.g0[k] !== pinta.pintura) pinta.pintadas.add(k);
          }
        }
      }
      if (cambio) { aplicarPintura(pinta); dibujar(); }
      return;
    }
    const l = e.target.dataset?.linea ?? null;
    const c = l || herramienta === 'linea' ? null : celda(p);
    const bq = c ? grupos()[c.j * nc() + c.i] : null;
    const vh = herramienta === 'linea' ? vertice(p) : null;
    const clave = vh ? `${vh.i},${vh.j}` : null;
    if (l !== encimaLinea || bq !== encimaBloque || clave !== encimaVertice) { encimaLinea = l; encimaBloque = bq; encimaVertice = clave; dibujar(); }
  });
  function soltar() {
    if (linea) {
      const t = tramosEntre(linea.a, linea.b);
      linea.borra ??= false;
      if (t.length) {
        guardar();
        for (const x of t) linea.borra ? D.delete(x) : D.add(x);
      }
      linea = null; dibujar();
      if (t.length) avisar();
    }
    if (mueve) {
      const movido = mueve.movido;
      if (!movido) { historia.pop(); el.deshacer.disabled = !historia.length; }
      mueve = null; dibujar();
      if (movido) avisar();
    }
    if (pinta) {
      const { a, movido } = pinta;
      pinta = null;
      if (!movido) {
        historia.pop(); el.deshacer.disabled = !historia.length;
        const bl = bloques().find((x) => x.celdas.some((c) => c.i === a.i && c.j === a.j));
        seleccion = bl && bl.celdas.length > 1 ? (seleccion === bl.id ? null : bl.id) : null;
        if (!seleccion && bl && bl.celdas.length === 1) avisoTxt = 'Arrastra desde esta celda hacia otras para unirlas.';
        dibujar();
      } else { seleccion = null; dibujar(); avisar(); }
    }
  }
  svg.addEventListener('pointerup', soltar);
  svg.addEventListener('pointercancel', soltar);
  svg.addEventListener('pointerleave', () => {
    if ((encimaLinea || encimaBloque !== null || encimaVertice) && !mueve && !linea) { encimaLinea = null; encimaBloque = null; encimaVertice = null; dibujar(); }
  });

  // ---------- Dibujo ----------
  function nuevo(tag, at, padre) { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); padre.append(e); return e; }
  const util = (c) => {
    const l = (v, borde) => (Math.abs(v - borde) < E ? 0 : T / 2);
    return { w: c.w - l(c.x, 0) - l(c.x + c.w, W), h: c.h - l(c.y, 0) - l(c.y + c.h, H) };
  };
  function dibujar() {
    const X = xs(), Y = ys(), P = TC * S;
    svg.innerHTML = '';
    svg.setAttribute('class', 'planta-divisores h-' + herramienta);
    svg.setAttribute('viewBox', `0 0 ${W * S + 2 * P} ${H * S + 2 * P}`);
    nuevo('rect', { class: 'pared', x: 0, y: 0, width: W * S + 2 * P, height: H * S + 2 * P }, svg);
    const t1 = nuevo('text', { class: 'rotulo-pared', x: (W * S) / 2 + P, y: P - 6 > 10 ? P - 4 : 12, 'text-anchor': 'middle' }, svg);
    t1.textContent = 'TRASERA';
    const t2 = nuevo('text', { class: 'rotulo-pared', x: (W * S) / 2 + P, y: H * S + 2 * P - 4, 'text-anchor': 'middle' }, svg);
    t2.textContent = 'FRENTE';
    const gr = nuevo('g', { transform: `translate(${P} ${P})` }, svg);
    const bs = bloques();
    for (const b of bs) for (const c of b.celdas) {
      const cl = 'celda' + (b.id === seleccion ? ' sel' : b.id === encimaBloque && !pinta && !mueve ? ' encima' : '');
      nuevo('rect', { class: cl, x: X[c.i] * S - .5, y: Y[c.j] * S - .5, width: (X[c.i + 1] - X[c.i]) * S + 1, height: (Y[c.j + 1] - Y[c.j]) * S + 1 }, gr);
    }
    const activa = mueve ? mueve.dir + mueve.k : encimaLinea;
    for (let i = 1; i < nc(); i++) nuevo('line', { class: 'base' + (activa === 'v' + i ? ' activa' : ''), x1: X[i] * S, y1: 0, x2: X[i] * S, y2: H * S }, gr);
    for (let j = 1; j < nf(); j++) nuevo('line', { class: 'base' + (activa === 'h' + j ? ' activa' : ''), x1: 0, y1: Y[j] * S, x2: W * S, y2: Y[j] * S }, gr);
    // Cada divisor como la pieza que es: en T se para en la cara del que sigue; en esquina,
    // el vertical llega hasta fuera y el horizontal se para en su cara.
    const extremo = (dir, i, j) => {
      if (dir === 'v') {
        if (j === 0 || j === nf()) return 0;
        const iz = D.has(`h,${i - 1},${j}`), de = D.has(`h,${i},${j}`);
        return iz && de ? -T / 2 : iz || de ? T / 2 : 0;
      }
      if (i === 0 || i === nc()) return 0;
      return D.has(`v,${i},${j - 1}`) || D.has(`v,${i},${j}`) ? -T / 2 : 0;
    };
    for (const d of divisoresDe(rejilla())) {
      const on = activa === d.dir + d.k ? ' mueve' : '';
      if (d.dir === 'v') {
        const y0 = Y[d.ja] - extremo('v', d.k, d.ja), y1 = Y[d.jb] + extremo('v', d.k, d.jb);
        nuevo('rect', { class: 'div' + on, x: (X[d.k] - T / 2) * S, y: y0 * S, width: T * S, height: (y1 - y0) * S }, gr);
      } else {
        const x0 = X[d.ja] - extremo('h', d.ja, d.k), x1 = X[d.jb] + extremo('h', d.jb, d.k);
        nuevo('rect', { class: 'div' + on, x: x0 * S, y: (Y[d.k] - T / 2) * S, width: (x1 - x0) * S, height: T * S }, gr);
      }
    }
    // En los cruces a media madera no se ve junta desde arriba.
    for (let i = 1; i < nc(); i++) for (let j = 1; j < nf(); j++) {
      if (D.has(`v,${i},${j - 1}`) && D.has(`v,${i},${j}`) && D.has(`h,${i - 1},${j}`) && D.has(`h,${i},${j}`)) {
        const on = activa === 'v' + i || activa === 'h' + j ? ' mueve' : '';
        nuevo('rect', { class: 'div cruce' + on, x: (X[i] - T / 2) * S + .4, y: (Y[j] - T / 2) * S - .4, width: T * S - .8, height: T * S + .8 }, gr);
        nuevo('rect', { class: 'div cruce' + on, x: (X[i] - T / 2) * S - .4, y: (Y[j] - T / 2) * S + .4, width: T * S + .8, height: T * S - .8 }, gr);
      }
    }
    if (linea) {
      for (const d of divisoresDe(conTramos(fx, fy, tramosEntre(linea.a, linea.b)))) {
        const at = d.dir === 'v' ? { x1: X[d.k] * S, y1: Y[d.ja] * S, x2: X[d.k] * S, y2: Y[d.jb] * S } : { x1: X[d.ja] * S, y1: Y[d.k] * S, x2: X[d.jb] * S, y2: Y[d.k] * S };
        nuevo('line', { class: 'trazo' + (linea.borra ? ' borra' : ''), ...at }, gr);
      }
    }
    if (herramienta === 'linea' && (encimaVertice || linea)) {
      const v = linea ? linea.b : { i: +encimaVertice.split(',')[0], j: +encimaVertice.split(',')[1] };
      nuevo('circle', { class: 'vertice', cx: X[v.i] * S, cy: Y[v.j] * S, r: 7 }, gr);
    }
    if (herramienta !== 'linea') {
      for (let i = 1; i < nc(); i++) nuevo('line', { class: 'asa v', 'data-linea': 'v' + i, x1: X[i] * S, y1: 0, x2: X[i] * S, y2: H * S }, gr);
      for (let j = 1; j < nf(); j++) nuevo('line', { class: 'asa h', 'data-linea': 'h' + j, x1: 0, y1: Y[j] * S, x2: W * S, y2: Y[j] * S }, gr);
    }
    for (const b of bs) {
      if (!b.rect) { // forma libre: superficie útil, en la celda más cercana al centro
        const cx = b.celdas.reduce((s, c) => s + X[c.i] + X[c.i + 1], 0) / (2 * b.celdas.length);
        const cy = b.celdas.reduce((s, c) => s + Y[c.j] + Y[c.j + 1], 0) / (2 * b.celdas.length);
        const c = b.celdas.reduce((m, c) => { const d = Math.hypot((X[c.i] + X[c.i + 1]) / 2 - cx, (Y[c.j] + Y[c.j + 1]) / 2 - cy); return d < m.d ? { c, d } : m; }, { d: Infinity }).c;
        const area = b.celdas.reduce((s, c) => { const u = util({ x: X[c.i], y: Y[c.j], w: X[c.i + 1] - X[c.i], h: Y[c.j + 1] - Y[c.j] }); return s + u.w * u.h; }, 0);
        nuevo('text', { x: ((X[c.i] + X[c.i + 1]) / 2) * S, y: ((Y[c.j] + Y[c.j + 1]) / 2) * S + 5, 'text-anchor': 'middle' }, gr).textContent = `≈ ${r1(area / 100)} cm²`;
        continue;
      }
      if (b.w * S < 44 || b.h * S < 22) continue;
      const u = util(b);
      const junto = mueve?.movido && (mueve.dir === 'v' ? b.i0 === mueve.k || b.i1 + 1 === mueve.k : b.j0 === mueve.k || b.j1 + 1 === mueve.k);
      nuevo('text', { class: junto ? 'vivo' : '', x: (b.x + b.w / 2) * S, y: (b.y + b.h / 2) * S + 5, 'text-anchor': 'middle' }, gr).textContent = `${r1(u.w)} × ${r1(u.h)}`;
    }
    // Datos y textos de ayuda
    const un = uniones();
    const cr = (n) => `${n} ${n === 1 ? 'cruce' : 'cruces'}`;
    el.huecos.textContent = bs.length;
    el.uniones.textContent = [cr(un.cruces), un.tes && `${un.tes} en T`, un.eles && `${un.eles} en L`,
      un.sueltos && `${un.sueltos} ${un.sueltos === 1 ? 'extremo suelto' : 'extremos sueltos'}`].filter(Boolean).join(' · ');
    el.unionesNota.textContent = un.sueltos ? 'un extremo suelto solo aguanta si el divisor va encajado o pegado'
      : un.tes || un.eles ? 'T: lengüeta en un agujero del otro divisor · L: esquina con pestañas' : 'los divisores se cruzan a media madera';
    el.columnas.textContent = nc(); el.filas.textContent = nf();
    el.separar.disabled = seleccion === null;
    el.ayuda.innerHTML = avisoTxt ? `<span class="aviso-editor">${avisoTxt}</span>`
      : linea ? (linea.borra ? 'Borrando divisor: suelta para quitarlo.' : 'Dibujando divisor: suelta para ponerlo.')
      : mueve ? 'Moviendo la línea: cambian todas las celdas de esa columna o fila.'
      : seleccion !== null ? 'Hueco elegido: <b>Separar hueco</b> lo deshace en celdas.'
      : herramienta === 'pincel' ? 'Empieza dentro de un hueco y <b>pinta</b> las celdas que quieras sumarle. Arrastra una línea para <b>moverla</b>.'
      : herramienta === 'rect' ? 'Empieza dentro de un hueco y arrastra un <b>rectángulo</b>: esas celdas se le suman. Arrastra una línea para <b>moverla</b>.'
      : 'Arrastra por las líneas discontinuas para <b>dibujar</b> un divisor. Empieza sobre uno que ya existe para <b>borrarlo</b>.';
  }

  // ---------- Botones ----------
  function elegir(h) {
    herramienta = h; avisoTxt = ''; seleccion = null;
    el.herramientas.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.h === h)));
    dibujar();
  }
  el.herramientas.forEach((b) => b.addEventListener('click', () => elegir(b.dataset.h)));
  const cambiar = (dc, df) => {
    const c = Math.max(1, Math.min(12, nc() + dc)), f = Math.max(1, Math.min(12, nf() + df));
    if (c === nc() && f === nf()) return;
    guardar();
    const r = rejillaIgual(c, f); fx = r.xs; fy = r.ys; D = new Set(tramosDe(r));
    seleccion = null; avisoTxt = ''; dibujar(); avisar();
  };
  el.colMenos.addEventListener('click', () => cambiar(-1, 0));
  el.colMas.addEventListener('click', () => cambiar(1, 0));
  el.filMenos.addEventListener('click', () => cambiar(0, -1));
  el.filMas.addEventListener('click', () => cambiar(0, 1));
  el.igualar.addEventListener('click', () => { guardar(); fx = rejillaIgual(nc(), 1).xs; fy = rejillaIgual(1, nf()).ys; dibujar(); avisar(); });
  el.separar.addEventListener('click', () => {
    const b = bloques().find((x) => x.id === seleccion); if (!b) return;
    guardar();
    const dentro = new Set(b.celdas.map((c) => `${c.i},${c.j}`));
    for (const c of b.celdas) {
      if (dentro.has(`${c.i + 1},${c.j}`)) D.add(entre(c.i, c.j, c.i + 1, c.j));
      if (dentro.has(`${c.i},${c.j + 1}`)) D.add(entre(c.i, c.j, c.i, c.j + 1));
    }
    seleccion = null; dibujar(); avisar();
  });
  el.separarTodo.addEventListener('click', () => { guardar(); D = new Set(todos()); seleccion = null; dibujar(); avisar(); });
  el.vaciar.addEventListener('click', () => { guardar(); D = new Set(); seleccion = null; dibujar(); avisar(); });
  el.deshacer.addEventListener('click', deshacer);
  svg.closest('.editor')?.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); deshacer(); return; }
    if (e.target.closest('input, select, textarea')) return;
    const k = { p: 'pincel', r: 'rect', d: 'linea' }[e.key.toLowerCase()];
    if (k && !e.ctrlKey && !e.metaKey && !e.altKey) elegir(k);
  });

  dibujar();
  return {
    /** Pone un reparto (de un enlace o de la memoria) sin pasar por deshacer. */
    poner(rj) { fx = [...rj.xs]; fy = [...rj.ys]; D = new Set(tramosDe(rj)); seleccion = null; dibujar(); },
    rejilla,
    /** Medidas de la caja: hueco interior, grosor de las paredes y de los divisores (mm). */
    medidas({ ancho, fondo, grosor, grosorDivisores }) {
      if (!(ancho > 0 && fondo > 0)) return;
      if (ancho === W && fondo === H && grosor === TC && grosorDivisores === T) return;
      W = ancho; H = fondo; TC = grosor; T = grosorDivisores;
      if (!mueve && !pinta && !linea) dibujar();
    },
  };
}
