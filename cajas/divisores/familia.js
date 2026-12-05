// Familia «caja con divisores» para la app de cajas (../app.js).
// La caja simple, siempre abierta, más unos divisores repartidos con el editor de
// compartimentos. Los divisores pueden ser de otro material que la caja: entonces
// van en sus propias planchas y con su propio coste.

import { HOLGURA_ESPIGAS, espigaDe, piezasConDivisores, ensamblarConDivisores, medidasRejilla, resumenDivisores, grosorDivisores, pestanaDivisores } from './geometria.js';
import { kerfsDePrueba, fmtKerf, holgurasDePrueba } from '../prueba-kerf.js';
import { rejillaIgual, rejillaATexto, rejillaDeTexto, huecosDe } from './rejilla.js';
import { crearEditor } from './editor.js';
import { MATERIALES, MAQUINAS, materialesLaser, aspectoDe, notaGrosor } from '../../comun/materiales.js';

const $ = (id) => document.getElementById(id);
let editor = null;

/** Material de los divisores: 'igual' (el de la caja), 'propio' o el id de un material. */
function materialDivisores(f) {
  const id = f.get('materialDiv') ?? 'igual';
  if (id === 'igual' || id === 'propio') return { id };
  const m = MATERIALES.find((x) => x.id === id);
  return m ? { id, material: m } : { id: 'igual' };
}

// Nombres de las piezas (el texto que se graba por defecto): paredes P01–P04 dando la
// vuelta desde el frente, fondo F01 y divisores D01, D02…, todos a 3,5 mm en la esquina de abajo a la izquierda.
const CODIGOS = { 'Frente': 'P01', 'Lateral der.': 'P02', 'Trasera': 'P03', 'Lateral izq.': 'P04', 'Fondo': 'F01' };
const TAM_TEXTO = 3.5;
const codigo = (nombre) => CODIGOS[nombre] ?? nombre.replace(/^Divisor (\d+)$/, (_, n) => `D${n.padStart(2, '0')}`);
const conCodigos = (piezas) => piezas.map((p) => ({ ...p, nombre: codigo(p.nombre), tamTexto: TAM_TEXTO, posTexto: 'bi' }));

/** La configuración vista desde los divisores: su material, grosor, pestaña y kerf. */
const cfgDivisores = (cfg) => ({ ...cfg, material: cfg.materialDivisores, grosor: grosorDivisores(cfg),
  pestana: pestanaDivisores(cfg), kerf: cfg.kerfDivisores ?? cfg.kerf, soloDivisores: true, caja: cfg,
  // con «otra medida», los divisores tienen la de su propio retal
  plancha: cfg.maquina === 'otra' && cfg.planchaDivisores ? cfg.planchaDivisores : cfg.plancha });

export default {
  titulo: 'Caja con divisores',
  archivo: 'caja-divisores',
  memoria: 'cajas-divisores:ultima',
  campos: ['rejilla', 'modoAlto', 'rebaje', 'altoDiv', 'montaje', 'fondoEnc', 'materialDiv', 'grosorDiv', 'pestanaDiv', 'kerfDiv', 'holguraEsp', 'planchaDivAncho', 'planchaDivAlto'],

  leer(f, v) {
    const md = materialDivisores(f);
    const grosorDiv = md.id === 'igual' ? 0 : v('grosorDiv') > 0 ? v('grosorDiv') : md.material?.grosor ?? 0; // el medido; si no, el nominal
    return {
      // Una tapa fija no tiene sentido con divisores (no se podría abrir): siempre abierta.
      tapa: false,
      rejilla: rejillaDeTexto(f.get('rejilla')) ?? rejillaIgual(3, 2),
      rebaje: v('rebaje') > 0 ? v('rebaje') : 0,
      // rebaje o alto de los divisores: el que se escribe; el otro se calcula
      modoAlto: f.get('modoAlto') === 'alto' ? 'alto' : 'rebaje',
      // holgura de más por lado en los agujeros de las lengüetas (paredes, fondo y uniones en T)
      planchaDivisores: v('planchaDivAncho') > 0 && v('planchaDivAlto') > 0
        ? { nombre: 'Retal de los divisores', ancho: v('planchaDivAncho'), alto: v('planchaDivAlto') } : null,
      holguraEspigas: v('holguraEsp') >= 0 ? Math.min(v('holguraEsp'), 1) : HOLGURA_ESPIGAS,
      altoDivisor: v('altoDiv') > 0 ? v('altoDiv') : 0,
      montaje: f.get('montaje') === 'encajados' ? 'encajados' : 'sueltos',
      // lengüetas abajo que atraviesan el fondo (solo con los divisores encajados)
      fondoEncajado: f.get('montaje') === 'encajados' && f.get('fondoEnc') === 'on',
      materialDiv: md.id,
      materialDivisores: md.material ?? null,
      grosorDivisores: grosorDiv > 0 ? grosorDiv : 0,
      // pestaña y kerf propios si van en otras planchas; si no, los de la caja (undefined)
      pestanaDivisores: md.id !== 'igual' && v('pestanaDiv') > 0 ? v('pestanaDiv') : undefined,
      kerfDivisores: md.id !== 'igual' && v('kerfDiv') >= 0 ? v('kerfDiv') : undefined,
    };
  },

  codigos: CODIGOS,

  /**
   * Prueba de lengüeta y agujero (divisores encajados), con las medidas de esta caja: los
   * agujeros van en la prueba del material de la caja y la lengüeta en la de los divisores.
   * Con un solo material, las dos en la misma.
   */
  pruebaEspigas(cfg) {
    const caja = cfg.soloDivisores ? cfg.caja : cfg;
    if (caja.montaje !== 'encajados') return null;
    const otro = caja.materialDiv !== 'igual';
    const { a, b } = espigaDe(caja);
    return {
      td: grosorDivisores(caja), alto: b - a, largo: caja.grosor,
      holgura: caja.holguraEspigas ?? HOLGURA_ESPIGAS,
      kerfAgujero: caja.kerf, kerfEspiga: caja.kerfDivisores ?? caja.kerf,
      agujeros: !cfg.soloDivisores, espigas: cfg.soloDivisores || !otro,
    };
  },
  notaPruebaEspigas(e) {
    if (!e) return '';
    const hs = holgurasDePrueba(e.holgura).map(fmtKerf).join(' · ');
    return e.agujeros && e.espigas ? ` Y una lengüeta con tres agujeros de holgura ${hs} mm: quédate con la que entre sin forzar.`
      : e.agujeros ? ` Y tres agujeros de holgura ${hs} mm para la lengüeta, que va en la prueba de los divisores.`
        : ' Y la lengüeta, para probarla en los agujeros de la prueba de la caja.';
  },

  piezas: (cfg) => conCodigos(piezasConDivisores(cfg)),

  ensamblar(cfg) {
    const otro = cfg.materialDiv !== 'igual';
    return conCodigos(ensamblarConDivisores(cfg)).map((p) => (p.divisor && otro ? { ...p, acabado: aspectoDe(cfg.materialDivisores) } : p));
  },

  /** Caja y divisores en planchas distintas si los divisores son de otro material. */
  grupos(piezas, cfg) {
    if (cfg.materialDiv === 'igual' || cfg.materialDivisores?.id === cfg.material?.id && cfg.materialDiv !== 'propio') return undefined;
    const td = grosorDivisores(cfg);
    const nombre = cfg.materialDivisores?.nombre ?? `retal de ${td.toLocaleString('es-ES')} mm`;
    return [
      { titulo: 'Caja', archivo: 'caja', piezas: piezas.filter((p) => !p.divisor), cfg },
      { titulo: `Divisores (${nombre})`, archivo: 'divisores', piezas: piezas.filter((p) => p.divisor),
        cfg: cfgDivisores(cfg) },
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
    if (M.altoDivisor < 3 * td) errores.push(`Divisores demasiado bajos (${n1(M.altoDivisor)} mm): necesitan al menos ${n1(3 * td)} mm, 3 veces su grosor. ${cfg.modoAlto === 'alto' ? 'Sube el alto' : 'Baja el rebaje'}.`);
    // hueco más estrecho entre ejes de la cuadrícula, menos el grosor de un divisor
    const paso = (v, L) => Math.min(...v.slice(1).map((x, i) => (x - v[i]) * L));
    const minimo = Math.min(paso(cfg.rejilla.xs, M.interior.ancho), paso(cfg.rejilla.ys, M.interior.fondo)) - td;
    if (minimo < 2 * td) errores.push(`Hay celdas de la cuadrícula de solo ${n1(minimo)} mm: con divisores de ${n1(td)} mm no da. Pon menos columnas o filas.`);
    if (!r.n) avisos.push('No hay divisores: sale la caja sola. Usa el editor de compartimentos para repartirla.');
    if (r.sueltos && cfg.montaje === 'sueltos') avisos.push(`Hay ${r.sueltos === 1 ? 'un divisor con un extremo suelto' : `${r.sueltos} extremos sueltos`}: con los divisores sueltos se caería. Encájalos en las paredes o pégalos.`);
    if (cfg.modoAlto !== 'alto' && cfg.rebaje > 0 && cfg.rebaje >= M.interior.alto) errores.push('El rebaje es más alto que la caja.');
    if (cfg.modoAlto === 'alto' && cfg.altoDivisor > M.interior.alto + 1e-6) avisos.push(`Los divisores no pueden pasar del borde: se quedan en ${n1(M.interior.alto)} mm.`);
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
      grupos.set(k, [...(grupos.get(k) ?? []), p.nombre]);
    }
    return [...grupos].map(([k, ns]) => `<tr><td>Divisor${ns.length > 1 ? 'es' : ''} (${ns.join(', ')})</td><td class="num">${k}</td><td class="num">${ns.length}</td></tr>`).join('');
  },

  iniciar({ form, actualizar, leer, descargarPrueba, enlace }) {
    // Materiales de los divisores: los mismos que la caja, más «igual que la caja».
    const grupos = {};
    for (const m of materialesLaser().filter((x) => x.tipo !== 'Cartón')) (grupos[m.tipo] ??= []).push(m);
    $('materialDiv').innerHTML = '<option value="igual">Igual que la caja</option><option value="propio">Retal o material propio (sin coste)</option>' +
      Object.entries(grupos).map(([tipo, ms]) => `<optgroup label="${tipo}">` + ms.map((m) => `<option value="${m.id}">${m.nombre}</option>`).join('') + '</optgroup>').join('');
    // Con otro material: grosor y pestaña propios aquí, y kerf y prueba de kerf propios en
    // Máquina. El grosor viene del material (nominal) y se puede cambiar por el medido.
    const verMaterial = () => {
      const md = materialDivisores(new FormData(form));
      const otro = md.id !== 'igual';
      $('notaGrosorDiv').hidden = !otro || !md.material;
      $('filaMaterialDiv').hidden = !otro;
      $('campoKerfDiv').hidden = $('pruebaDiv').hidden = $('notaPruebaDiv').hidden = !otro;
      this.filaKerf?.();
      $('nombreKerf').textContent = otro ? 'Kerf caja' : 'Kerf';
      $('nombrePrueba').textContent = otro ? 'Prueba de kerf · caja' : 'Pieza de prueba de kerf';
      const g = parseFloat(String(form.elements.grosorDiv.value).replace(',', '.'));
      $('nombreGrosorDiv').textContent = md.material && Math.abs(g - md.material.grosor) > 1e-6 ? 'Grosor medido' : 'Grosor';
      $('notaGrosorDiv').textContent = notaGrosor(md.material, g);
      $('notaMaterialDiv').textContent = !otro ? 'Igual que la caja: van en las mismas planchas.'
        : md.material ? 'Van en sus propias planchas y con su coste. Su kerf está en Máquina.'
          : 'Retal o material propio, sin coste: pon su grosor real. Su kerf está en Máquina.';
    };
    $('materialDiv').addEventListener('change', () => {
      const md = materialDivisores(new FormData(form));
      if (md.material) form.elements.grosorDiv.value = md.material.grosor; // el nominal, para empezar
      verMaterial();
      const td = parseFloat(form.elements.grosorDiv.value);
      if (td > 0) form.elements.pestanaDiv.value = Math.round(3 * td); // recomendado: unas 3 veces el grosor
      actualizar();
    });
    verMaterial();
    const prueba = (formato, tipo) => descargarPrueba(formato, tipo, cfgDivisores(leer()));
    $('pruebaDivSVG').addEventListener('click', () => prueba('svg', 'image/svg+xml'));
    $('pruebaDivDXF').addEventListener('click', () => prueba('dxf', 'application/dxf'));
    this.verMaterial = verMaterial;
    // ⇄ entre rebaje y alto: intercambia cuál se escribe; los valores no cambian.
    $('cambiarAlto').addEventListener('click', () => {
      const m = form.elements.modoAlto;
      m.value = m.value === 'alto' ? 'rebaje' : 'alto';
      actualizar();
      form.elements[m.value === 'alto' ? 'altoDiv' : 'rebaje'].focus();
    });
    // Fila de Máquina: separación, kerf (y kerf div.) y holgura (solo encajados). Con cuatro, dos filas.
    this.filaKerf = () => {
      const otro = materialDivisores(new FormData(form)).id !== 'igual';
      const enc = form.elements.montaje.value === 'encajados';
      $('campoHolgura').hidden = $('notaHolgura').hidden = !enc;
      const n = 2 + otro + enc;
      $('filaKerf').classList.toggle('dos', n === 2);
      $('filaKerf').classList.toggle('cuatro', n === 4);
    };
    // Instrucciones: el botón abre un panel con el QR y el enlace (…/?instrucciones#caja);
    // en el móvil se siguen paso a paso. No se guardan: el enlace lleva la caja.
    const panel = $('panelInstrucciones');
    this.refrescarInstrucciones = async () => {
      if (panel.hidden) return;
      const { enlaceInstrucciones, svgQR } = await import('./instrucciones.js');
      const url = enlaceInstrucciones(enlace());
      $('qrInstrucciones').innerHTML = svgQR(url);
      $('abrirInstrucciones').href = url;
    };
    const abrirPanel = (si) => {
      panel.hidden = !si;
      $('instrucciones').setAttribute('aria-expanded', String(si));
      this.refrescarInstrucciones();
    };
    // En el móvil no hace falta el QR (ya estás en él): el botón abre directamente las instrucciones.
    $('instrucciones').addEventListener('click', async () => {
      if (!matchMedia('(max-width: 820px)').matches) return abrirPanel(panel.hidden);
      const { enlaceInstrucciones } = await import('./instrucciones.js');
      location.href = enlaceInstrucciones(enlace());
    });
    $('cerrarInstrucciones').addEventListener('click', () => abrirPanel(false));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) abrirPanel(false); });
    $('copiarInstrucciones').addEventListener('click', async (e) => {
      const b = e.currentTarget;
      try { await navigator.clipboard.writeText($('abrirInstrucciones').href); b.textContent = 'Copiado ✓'; } catch { b.textContent = 'No se pudo copiar'; }
      setTimeout(() => { b.textContent = 'Copiar enlace'; }, 2000);
    });
    this.leerCaja = leer;
    this.enlace = enlace;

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
    const verFondo = () => { $('campoFondoEnc').hidden = $('notaFondoEnc').hidden = form.elements.montaje.value !== 'encajados'; this.filaKerf(); };
    form.elements.montaje.forEach((r) => r.addEventListener('change', verFondo));
    verFondo();
  },

  /** Con la caja ya cargada: con ?instrucciones, la página enseña sus instrucciones de montaje. */
  async listo() {
    const ins = await import('./instrucciones.js');
    if (ins.enModoInstrucciones()) ins.mostrarInstrucciones(this.leerCaja(), location.pathname + (this.enlace() ? `#${this.enlace()}` : ''));
  },

  /** Cada vez que cambia algo: el editor se dibuja con las medidas de la caja. */
  alActualizar(cfg) {
    this.refrescarInstrucciones?.();
    // con «otra medida» y divisores de otro material: una medida para cada retal
    const dosRetales = cfg.maquina === 'otra' && !!this.grupos([], cfg);
    $('planchaDiv').hidden = $('notaPlanchaDiv').hidden = !dosRetales;
    $('nombrePlanchaAncho').textContent = dosRetales ? 'Ancho retal caja' : 'Ancho plancha';
    $('nombrePlanchaAlto').textContent = dosRetales ? 'Alto retal caja' : 'Alto plancha';
    $('campoFondoEnc').hidden = $('notaFondoEnc').hidden = cfg.montaje !== 'encajados'; // por si viene de un enlace
    this.filaKerf?.();
    this.verMaterial?.();
    // rebaje y alto: el que no se escribe se calcula
    const M = medidasRejilla(cfg);
    const porAlto = cfg.modoAlto === 'alto';
    const el = $('formulario').elements;
    el.rebaje.readOnly = porAlto; el.altoDiv.readOnly = !porAlto;
    el.rebaje.tabIndex = porAlto ? -1 : 0; el.altoDiv.tabIndex = porAlto ? 0 : -1;
    if (porAlto) el.rebaje.value = Number((M.interior.alto - M.altoDivisor).toFixed(1));
    else el.altoDiv.value = Number(M.altoDivisor.toFixed(1));
    if (cfg.materialDiv !== 'igual') {
      const ks = kerfsDePrueba(cfgDivisores(cfg).kerf).map(fmtKerf).join(' · ');
      const e = this.pruebaEspigas(cfgDivisores(cfg));
      $('notaPruebaDiv').textContent = `Prueba de los divisores: lo mismo en su material (${grosorDivisores(cfg).toLocaleString('es-ES')} mm), con pestañas de ${pestanaDivisores(cfg).toLocaleString('es-ES')} mm y kerf ${ks} mm.${e ? ' Lleva la lengüeta para probarla en los agujeros de la prueba de la caja.' : ''}`;
    }
    if (!editor) return;
    const t = cfg.grosor;
    if (rejillaATexto(editor.rejilla()) !== rejillaATexto(cfg.rejilla)) editor.poner(cfg.rejilla); // viene de un enlace
    editor.medidas({ ancho: cfg.ancho - 2 * t, fondo: cfg.fondo - 2 * t, grosor: t, grosorDivisores: grosorDivisores(cfg) || t });
  },
};
