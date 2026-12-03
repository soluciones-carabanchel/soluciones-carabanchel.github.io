// Familia «caja con divisores» para la app de cajas (../app.js).
// La caja simple, siempre abierta, más unos divisores repartidos con el editor de
// compartimentos. Los divisores pueden ser de otro material que la caja: entonces
// van en sus propias planchas y con su propio coste.

import { piezasConDivisores, ensamblarConDivisores, medidasRejilla, resumenDivisores, grosorDivisores } from './geometria.js';
import { rejillaIgual, rejillaATexto, rejillaDeTexto, huecosDe } from './rejilla.js';
import { crearEditor } from './editor.js';
import { MATERIALES, MAQUINAS, materialesLaser, aspectoDe } from '../../comun/materiales.js';

const $ = (id) => document.getElementById(id);
let editor = null;

/** Material de los divisores: 'igual' (el de la caja), 'propio' o el id de un material. */
function materialDivisores(f) {
  const id = f.get('materialDiv') ?? 'igual';
  if (id === 'igual' || id === 'propio') return { id };
  const m = MATERIALES.find((x) => x.id === id);
  return m ? { id, material: m } : { id: 'igual' };
}

export default {
  titulo: 'Caja con divisores',
  archivo: 'caja-divisores',
  memoria: 'cajas-divisores:ultima',
  campos: ['rejilla', 'rebaje', 'montaje', 'fondoEnc', 'materialDiv', 'grosorDiv', 'kerfDiv'],

  leer(f, v) {
    const md = materialDivisores(f);
    const grosorDiv = md.id === 'igual' ? 0 : md.id === 'propio' ? v('grosorDiv') : md.material.grosor;
    return {
      // Una tapa fija no tiene sentido con divisores (no se podría abrir): siempre abierta.
      tapa: false,
      rejilla: rejillaDeTexto(f.get('rejilla')) ?? rejillaIgual(3, 2),
      rebaje: v('rebaje') > 0 ? v('rebaje') : 0,
      montaje: f.get('montaje') === 'encajados' ? 'encajados' : 'sueltos',
      // espigas abajo que atraviesan el fondo (solo con los divisores encajados)
      fondoEncajado: f.get('montaje') === 'encajados' && f.get('fondoEnc') === 'on',
      materialDiv: md.id,
      materialDivisores: md.material ?? null,
      grosorDivisores: grosorDiv > 0 ? grosorDiv : 0,
      // kerf propio si van en otras planchas; si no, el de la caja (undefined)
      kerfDivisores: md.id !== 'igual' && v('kerfDiv') >= 0 ? v('kerfDiv') : undefined,
    };
  },

  piezas: piezasConDivisores,

  ensamblar(cfg) {
    const otro = cfg.materialDiv !== 'igual';
    return ensamblarConDivisores(cfg).map((p) => (p.divisor && otro ? { ...p, acabado: aspectoDe(cfg.materialDivisores) } : p));
  },

  /** Caja y divisores en planchas distintas si los divisores son de otro material. */
  grupos(piezas, cfg) {
    if (cfg.materialDiv === 'igual' || cfg.materialDivisores?.id === cfg.material?.id && cfg.materialDiv !== 'propio') return undefined;
    const td = grosorDivisores(cfg);
    const nombre = cfg.materialDivisores?.nombre ?? `retal de ${td.toLocaleString('es-ES')} mm`;
    return [
      { titulo: 'Caja', archivo: 'caja', piezas: piezas.filter((p) => !p.divisor), cfg },
      { titulo: `Divisores (${nombre})`, archivo: 'divisores', piezas: piezas.filter((p) => p.divisor),
        cfg: { ...cfg, material: cfg.materialDivisores, grosor: td, kerf: cfg.kerfDivisores ?? cfg.kerf } },
    ];
  },

  validar(cfg) {
    const errores = [];
    const avisos = [];
    const n1 = (x) => Number(x.toFixed(1)).toLocaleString('es-ES');
    const td = grosorDivisores(cfg);
    if (!(td > 0)) { errores.push('Pon el grosor de los divisores.'); return { errores, avisos }; }
    const q = MAQUINAS[cfg.maquina];
    if (q && td > q.grosorMax) errores.push(`La ${q.nombre} corta hasta ${q.grosorMax} mm: los divisores de ${n1(td)} mm no se pueden cortar en ella.`);
    const M = medidasRejilla(cfg);
    const r = resumenDivisores(cfg);
    if (M.altoDivisor < 3 * td) errores.push(`Divisores demasiado bajos (${n1(M.altoDivisor)} mm): necesitan al menos ${n1(3 * td)} mm, 3 veces su grosor. Baja el rebaje.`);
    // hueco más estrecho entre ejes de la cuadrícula, menos el grosor de un divisor
    const paso = (v, L) => Math.min(...v.slice(1).map((x, i) => (x - v[i]) * L));
    const minimo = Math.min(paso(cfg.rejilla.xs, M.interior.ancho), paso(cfg.rejilla.ys, M.interior.fondo)) - td;
    if (minimo < 2 * td) errores.push(`Hay celdas de la cuadrícula de solo ${n1(minimo)} mm: con divisores de ${n1(td)} mm no da. Pon menos columnas o filas.`);
    if (!r.n) avisos.push('No hay divisores: sale la caja sola. Usa el editor de compartimentos para repartirla.');
    if (r.sueltos && cfg.montaje === 'sueltos') avisos.push(`Hay ${r.sueltos === 1 ? 'un divisor con un extremo suelto' : `${r.sueltos} extremos sueltos`}: con los divisores sueltos se caería. Encájalos en las paredes o pégalos.`);
    if (cfg.rebaje > 0 && cfg.rebaje >= M.interior.alto) errores.push('El rebaje es más alto que la caja.');
    return { errores, avisos };
  },

  datos(cfg) {
    const { n } = huecosDe(cfg.rejilla);
    const r = resumenDivisores(cfg);
    return `<div class="dato"><b>${n}</b><span>compartimentos · ${r.n} ${r.n === 1 ? 'divisor' : 'divisores'} de ${r.td.toLocaleString('es-ES')} mm</span></div>`;
  },

  filasTabla(cfg, piezas, fmt) {
    const grupos = new Map();
    for (const p of piezas.filter((x) => x.divisor)) {
      const k = `${fmt(p.w)} × ${fmt(p.h)}`;
      grupos.set(k, [...(grupos.get(k) ?? []), p.nombre.replace('Divisor ', '')]);
    }
    return [...grupos].map(([k, ns]) => `<tr><td>Divisor${ns.length > 1 ? 'es' : ''} ${ns.join(', ')}</td><td class="num">${k}</td><td class="num">${ns.length}</td></tr>`).join('');
  },

  iniciar({ form, actualizar }) {
    // Materiales de los divisores: los mismos que la caja, más «igual que la caja».
    const grupos = {};
    for (const m of materialesLaser().filter((x) => x.tipo !== 'Cartón')) (grupos[m.tipo] ??= []).push(m);
    $('materialDiv').innerHTML = '<option value="igual">Igual que la caja</option><option value="propio">Retal o material propio (sin coste)</option>' +
      Object.entries(grupos).map(([tipo, ms]) => `<optgroup label="${tipo}">` + ms.map((m) => `<option value="${m.id}">${m.nombre}</option>`).join('') + '</optgroup>').join('');
    // Con otro material, grosor y kerf propios: el grosor lo fija el material salvo en un retal.
    const verMaterial = () => {
      const md = materialDivisores(new FormData(form));
      $('filaMaterialDiv').hidden = md.id === 'igual';
      const g = form.elements.grosorDiv;
      g.readOnly = !!md.material;
      if (md.material) g.value = md.material.grosor;
      $('notaMaterialDiv').textContent = md.id === 'igual' ? 'Igual que la caja: van en las mismas planchas.'
        : md.material ? 'Van en sus propias planchas, con su coste y su kerf (el de la caja está en Máquina).'
          : 'Retal o material propio, sin coste: pon su grosor real y su kerf.';
    };
    $('materialDiv').addEventListener('change', verMaterial);
    verMaterial();
    this.verMaterial = verMaterial;

    form.elements.rejilla.value = rejillaATexto(rejillaIgual(3, 2));
    editor = crearEditor({
      svg: $('plantaDivisores'), ayuda: $('ayudaEditor'), herramientas: document.querySelectorAll('[data-h]'),
      deshacer: $('deshacerEditor'), columnas: $('nColumnas'), filas: $('nFilas'),
      colMenos: $('colMenos'), colMas: $('colMas'), filMenos: $('filMenos'), filMas: $('filMas'),
      igualar: $('igualarLineas'), separar: $('separarHueco'), separarTodo: $('separarTodo'), vaciar: $('quitarDivisores'),
      huecos: $('datoHuecos'), uniones: $('datoUniones'), unionesNota: $('notaUniones'),
    }, (rj) => {
      form.elements.rejilla.value = rejillaATexto(rj);
      actualizar();
    });
    // Pestañas de la zona de salida: compartimentos (editor) o plano (lo que se descarga).
    const pestanas = document.querySelectorAll('[data-vista]');
    const ver = (vista) => {
      pestanas.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.vista === vista)));
      $('vistaEditor').hidden = vista !== 'editor';
      $('vistaPlano').hidden = vista !== 'plano';
    };
    pestanas.forEach((b) => b.addEventListener('click', () => ver(b.dataset.vista)));
    ver('editor');
    const verFondo = () => { $('campoFondoEnc').hidden = $('notaFondoEnc').hidden = form.elements.montaje.value !== 'encajados'; };
    form.elements.montaje.forEach((r) => r.addEventListener('change', verFondo));
    verFondo();
  },

  /** Cada vez que cambia algo: el editor se dibuja con las medidas de la caja. */
  alActualizar(cfg) {
    $('campoFondoEnc').hidden = $('notaFondoEnc').hidden = cfg.montaje !== 'encajados'; // por si viene de un enlace
    this.verMaterial?.();
    $('altoDiv').value = Number(medidasRejilla(cfg).altoDivisor.toFixed(1));
    if (!editor) return;
    const t = cfg.grosor;
    if (rejillaATexto(editor.rejilla()) !== rejillaATexto(cfg.rejilla)) editor.poner(cfg.rejilla); // viene de un enlace
    editor.medidas({ ancho: cfg.ancho - 2 * t, fondo: cfg.fondo - 2 * t, grosor: t, grosorDivisores: grosorDivisores(cfg) || t });
  },
};
