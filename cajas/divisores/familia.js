// Familia «caja con divisores» para la app de cajas (../app.js).
// Añade a la caja simple una rejilla de divisores y sus campos en el formulario.

import { piezasConDivisores, ensamblarConDivisores, medidasRejilla } from './geometria.js';

const entero = (x, def) => (Number.isFinite(x) ? Math.round(x) : def);

export default {
  titulo: 'Caja con divisores',
  archivo: 'caja-divisores',
  memoria: 'cajas-divisores:ultima',
  campos: ['filas', 'columnas', 'rebaje', 'montaje'],

  leer(f, v) {
    return {
      // Una tapa fija no tiene sentido con divisores (no se podría abrir). Por ahora, siempre
      // abierta; más adelante, tapas que se quitan, abaten o deslizan.
      tapa: false,
      filas: entero(v('filas'), 1),
      columnas: entero(v('columnas'), 1),
      rebaje: v('rebaje') > 0 ? v('rebaje') : 0, // 0: a toda la altura
      montaje: f.get('montaje') === 'encajados' ? 'encajados' : 'sueltos',
    };
  },

  piezas: piezasConDivisores,
  ensamblar: ensamblarConDivisores,

  validar(cfg) {
    const errores = [];
    const avisos = [];
    const t = cfg.grosor;
    const n1 = (x) => Number(x.toFixed(1)).toLocaleString('es-ES');
    if (!(cfg.filas >= 1 && cfg.columnas >= 1)) errores.push('Pon al menos 1 fila y 1 columna.');
    if (cfg.filas > 12 || cfg.columnas > 12) errores.push('Como mucho 12 filas y 12 columnas.');
    if (errores.length) return { errores, avisos };
    if (cfg.filas === 1 && cfg.columnas === 1) avisos.push('Con 1 fila y 1 columna no hay divisores: sale la caja simple.');
    const M = medidasRejilla(cfg);
    const celda = Math.min(M.celdaAncho, M.celdaFondo);
    if (celda < 2 * t) errores.push(`Los compartimentos salen de ${n1(M.celdaAncho)} × ${n1(M.celdaFondo)} mm: demasiado pequeños. Pon menos filas o columnas.`);
    else if (celda < 15) avisos.push(`Compartimentos muy pequeños (${n1(M.celdaAncho)} × ${n1(M.celdaFondo)} mm).`);
    if (M.altoDivisor < 3 * t) errores.push(`Divisores demasiado bajos: necesitan al menos ${n1(3 * t)} mm (3 veces el grosor) para cruzarse.`);
    return { errores, avisos };
  },

  datos(cfg, fmt) {
    const M = medidasRejilla(cfg);
    return `<div class="dato"><b>${cfg.columnas} × ${cfg.filas}</b><span>compartimentos de ${fmt(M.celdaAncho)} × ${fmt(M.celdaFondo)} mm</span></div>`;
  },

  filasTabla(cfg, piezas, fmt) {
    const fila = (tipo, nombre) => {
      const ps = piezas.filter((p) => p.tipo === tipo);
      return ps.length ? `<tr><td>${nombre}</td><td class="num">${fmt(ps[0].w)} × ${fmt(ps[0].h)}</td><td class="num">${ps.length}</td></tr>` : '';
    };
    return fila('largo', 'Divisores largos (a lo ancho)') + fila('corto', 'Divisores cortos (a lo fondo)');
  },
};
