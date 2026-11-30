// Revisa STL: datos del FabLab y veredicto a partir del análisis de la malla.
// Sin DOM, para poder probarlo en Node.

/** Impresoras del FabLab IED Madrid (presentación de la capacitación, sept. 2026). */
export const IMPRESORAS = [
  { id: 'h2s', nombre: 'Bambu Lab H2S', uds: 1, tipo: 'fdm', x: 340, y: 320, z: 340 },
  { id: 'p1s', nombre: 'Bambu Lab P1S', uds: 1, tipo: 'fdm', x: 256, y: 256, z: 256 },
  { id: 'p2s', nombre: 'Bambu Lab P2S', uds: 4, tipo: 'fdm', x: 256, y: 256, z: 256 },
  { id: 'gktwo', nombre: 'UniFormation GKtwo', uds: 1, tipo: 'resina', x: 228, y: 128, z: 245 },
  { id: 'jetclay', nombre: 'JetClay mini', uds: 1, tipo: 'ldm', diametro: 300, z: 400, soloVaso: true },
];

export const TECNOLOGIAS = { fdm: 'Filamento (FDM)', resina: 'Resina', ldm: 'Arcilla (LDM)' };
const DE_TECNOLOGIA = { fdm: 'filamento', resina: 'resina', ldm: 'arcilla' };

/** Densidades en g/cm³. */
export const MATERIALES = {
  pla: { nombre: 'PLA', densidad: 1.24, tipo: 'fdm' },
  petg: { nombre: 'PETG', densidad: 1.27, tipo: 'fdm' },
  tpu: { nombre: 'TPU', densidad: 1.21, tipo: 'fdm' },
  resina: { nombre: 'resina gris', densidad: 1.1, tipo: 'resina' },
  arcilla: { nombre: 'arcilla', densidad: 1.8, tipo: 'ldm' }, // pasta húmeda, aproximada
};

/** Límites de espesor (mm). Boquilla de 0,4 por defecto; hay de 0,2. */
export const ESPESOR = { fdm: { rojo: 0.4, naranja: 0.8 }, resina: { rojo: 0.3, naranja: 0 } };

/** Peso de la malla (n.º de caras). */
export const CARAS = { aviso: 300000, error: 1000000 };

/** Supuestos de la horquilla de material y tiempo. */
export const SUPUESTOS = {
  ligero: { relleno: 0.15, piel: 0.8, caudal: 10 },  // piel en mm, caudal medio en mm³/s
  pesado: { relleno: 0.5, piel: 1.2, caudal: 6 },
  vaso: { linea: 0.45, base: 0.8, caudal: [9, 5] },
  soporte: [0.1, 0.2],                                 // fracción del volumen bajo los voladizos
  preparacion: 300,                                    // s: calentar y calibrar
  resina: { capa: 0.05, segundosCapa: [2.5, 4], preparacion: 120 },
  arcilla: { linea: 2, base: 4 },                     // mm; supuesto hasta conocer la boquilla de la JetClay
};

/** Colores del 3D por categoría de cara. */
export const CATEGORIAS = [
  { id: 'base', color: '#d4cfc5', nombre: 'Bien' },
  { id: 'voladizo', color: '#e3262f', nombre: 'Voladizo: necesita soporte' },
  { id: 'frágil', color: '#ff9a1f', nombre: 'Pared fina (0,4–0,8 mm)' },
  { id: 'fino', color: '#8a2be2', nombre: 'Demasiado fino (< 0,4 mm)' },
  { id: 'abierta', color: '#0057ff', nombre: 'Junto a un agujero de la malla' },
];

const num = (n, d = 0) => Number(n.toFixed(d)).toLocaleString('es-ES');
const mm = (n) => num(n, n < 10 ? 2 : 1);
const lista = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}`);

export function cabe(imp, r) {
  const [tx, ty, tz] = r.caja.tam;
  if (imp.diametro) return r.radioPlanta <= imp.diametro / 2 && tz <= imp.z;
  return ((tx <= imp.x && ty <= imp.y) || (ty <= imp.x && tx <= imp.y)) && tz <= imp.z;
}

export function duracion(seg) {
  const min = Math.round(seg / 60);
  if (min < 60) return `${Math.max(1, min)} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/**
 * Revisa el resultado de analizar() para un material y modo.
 *   opciones: { material: 'pla'|'petg'|'tpu'|'resina'|'arcilla', vaso: bool }
 * La arcilla (JetClay) se imprime siempre en modo vaso.
 * Devuelve { veredicto: 'ok'|'aviso'|'error', titulo, mensajes: [[clase, texto]],
 *            maquinas, estimacion, categorias: Uint8Array (una por cara) }
 */
export function revisar(r, { material = 'pla', vaso = false } = {}) {
  const mat = MATERIALES[material] ?? MATERIALES.pla;
  const tipo = mat.tipo;
  const enVaso = tipo === 'ldm' || (vaso && tipo === 'fdm');
  const msgs = [];
  const [tx, ty, tz] = r.caja.tam;

  // 1 · Malla cerrada
  if (r.cerrada) {
    msgs.push(['ok', 'La malla está cerrada.']);
  } else {
    const partes = [];
    if (r.bordes) partes.push(`${num(r.bordes)} aristas abiertas (en azul en el 3D)`);
    if (r.noVariedad) partes.push(`${num(r.noVariedad)} aristas compartidas por más de dos caras`);
    msgs.push(['error', `La malla no está cerrada: tiene ${lista(partes)}. Hay que cerrarla antes de enviarla, en el programa con el que la hiciste o con una herramienta de reparación de mallas.`]);
  }
  if (r.cerrada && (r.malOrientadas || r.invertida)) {
    msgs.push(['aviso', 'Hay caras con la orientación al revés (la normal apunta hacia dentro). El laminador suele arreglarlo solo, pero conviene revisarlo.']);
  }
  if (r.piezas > 1) {
    msgs.push(['aviso', `El archivo tiene ${r.piezas} cuerpos separados. Si no es a propósito, únelos en uno.`]);
  }

  // 2 · Peso del archivo
  if (r.caras > CARAS.error) msgs.push(['error', `Tiene ${num(r.caras)} caras: es demasiado pesada. Redúcela por debajo de ${num(CARAS.aviso)} caras (en Blender, modificador Decimate).`]);
  else if (r.caras > CARAS.aviso) msgs.push(['aviso', `Tiene ${num(r.caras)} caras: es pesada. Mejor por debajo de ${num(CARAS.aviso)} (en Blender, modificador Decimate).`]);
  else msgs.push(['ok', `${num(r.caras)} caras: el archivo pesa poco.`]);

  // 3 · Medidas y dónde cabe
  const maquinas = IMPRESORAS.map((imp) => ({ ...imp, cabe: cabe(imp, r), propia: imp.tipo === tipo }));
  const propias = maquinas.filter((m) => m.propia);
  const caben = propias.filter((m) => m.cabe);
  const medidas = `${mm(tx)} × ${mm(ty)} × ${mm(tz)} mm`;
  if (Math.max(tx, ty, tz) < 2) {
    msgs.push(['aviso', `Mide solo ${medidas}. ¿El archivo está en centímetros, metros o pulgadas? Cámbialo en «Unidades del archivo».`]);
  } else if (Math.max(tx, ty, tz) > 2000) {
    msgs.push(['aviso', `Mide ${medidas}. ¿Seguro que el archivo está en milímetros?`]);
  }
  if (!caben.length) {
    msgs.push(['error', `Con ${medidas} no cabe en ninguna impresora de ${DE_TECNOLOGIA[tipo]} tal como viene orientada. Escálala o divídela en partes.`]);
  } else if (caben.length < propias.length) {
    msgs.push(['ok', `Cabe en la ${lista(caben.map((m) => m.nombre.replace('Bambu Lab ', '')))}, pero no en la ${lista(propias.filter((m) => !m.cabe).map((m) => m.nombre.replace('Bambu Lab ', '')))}.`]);
  } else {
    msgs.push(['ok', `Cabe en ${caben.length > 1 ? 'todas las impresoras' : 'la impresora'} de ${DE_TECNOLOGIA[tipo]}.`]);
  }

  // 4 · Espesores, soportes y apoyo (o las reglas del modo vaso)
  const categorias = new Uint8Array(r.caras);
  const lim = ESPESOR[tipo] ?? ESPESOR.fdm;
  const zonas = { voladizo: r.soporte.area >= 2, fino: 0, fragil: 0 };
  for (let f = 0; f < r.caras; f++) if (r.soporte.marcadas[f]) categorias[f] = 1;

  if (!enVaso && r.cerrada) {
    let areaFino = 0, areaFragil = 0, minimo = Infinity;
    for (let f = 0; f < r.caras; f++) {
      const e = r.espesor.medida[f];
      if (Number.isNaN(e)) continue;
      minimo = Math.min(minimo, e);
      if (e < lim.rojo) { categorias[f] = 3; areaFino += r.areas[f]; }
      else if (e < lim.naranja) { categorias[f] = 2; areaFragil += r.areas[f]; }
    }
    areaFino *= r.espesor.factorMuestra;
    areaFragil *= r.espesor.factorMuestra;
    if (areaFino >= 1) {
      msgs.push([tipo === 'fdm' ? 'error' : 'aviso', tipo === 'fdm'
        ? `Hay zonas de menos de 0,4 mm de espesor (en morado, ${mm(areaFino)} mm²): no saldrán ni con la boquilla de 0,2. Engrósalas.`
        : `Hay zonas de menos de 0,3 mm de espesor (en morado): en resina pueden romperse al despegar la pieza.`]);
    }
    if (areaFragil >= 1) {
      msgs.push(['aviso', `Hay paredes de 0,4 a 0,8 mm (en naranja, ${mm(areaFragil)} mm²): con la boquilla de 0,4 quedarán frágiles o no saldrán. Hará falta la de 0,2.`]);
    }
    if (areaFino < 1 && areaFragil < 1 && Number.isFinite(minimo)) {
      msgs.push(['ok', `Sin paredes demasiado finas (la más fina mide unos ${mm(minimo)} mm).`]);
    }
  }

  for (let f = 0; f < r.caras; f++) if (r.juntoAbierta?.[f]) categorias[f] = 4;

  const est = estimar(r, mat, enVaso, zonas.voladizo);

  if (!enVaso) {
    if (zonas.voladizo) {
      const g = est?.soporte;
      msgs.push(['aviso', `Necesitará soportes en las zonas en rojo (voladizos de más de 45°).` +
        (tipo === 'fdm' && g ? ` Ese material no entra en la estimación: calcula aparte unos ${g}.` : ' Ese material no entra en la estimación.')]);
    } else {
      msgs.push(['ok', 'No necesita soportes tal como viene orientada.']);
    }
    if (r.areaApoyo < 1) {
      msgs.push(['aviso', 'No tiene ninguna cara plana apoyada en la cama: se sostiene sobre un punto o una arista y necesitará soportes o una base.']);
    } else if (Math.sqrt(r.areaApoyo) * 3 < tz) {
      msgs.push(['aviso', `Se apoya en poca superficie (${num(r.areaApoyo)} mm²) para su altura: puede despegarse o volcar. Conviene un borde de adherencia (brim).`]);
    }
  } else {
    // Modo vaso
    const v = r.vaso;
    let sirve = true;
    if (!r.cerrada) {
      sirve = false;
      msgs.push(['error', 'No se puede comprobar el modo vaso hasta que la malla esté cerrada.']);
    } else if (v.contornos > 1) {
      sirve = false;
      msgs.push(['error', `No sirve para modo vaso: a ${mm(v.alturaContornos)} mm de altura la pieza tiene ${v.contornos} contornos (asas, patas, agujeros o huecos interiores). En modo vaso cada capa tiene que ser un único contorno.`]);
    }
    if (zonas.voladizo) {
      sirve = false;
      msgs.push(['error', 'No sirve para modo vaso: tiene voladizos de más de 45° (en rojo) y en modo vaso no se pueden poner soportes.']);
    }
    if (r.areaApoyo < 1) {
      sirve = false;
      msgs.push(['error', 'No sirve para modo vaso: no tiene una base plana sobre la que empezar.']);
    }
    if (v.areaTapas >= 1) {
      msgs.push(['aviso', 'Tiene caras horizontales hacia arriba (una tapa o escalones): en modo vaso quedarán abiertas.']);
    }
    if (tz > 4 * Math.min(tx, ty)) {
      msgs.push(['aviso', 'Es alta y estrecha: con una sola pared puede quedar frágil o vibrar al imprimirse.']);
    }
    if (sirve) msgs.push(['ok', 'Sirve para modo vaso: un solo contorno en cada capa, sin voladizos y con base plana.']);
  }

  const hay = (c) => msgs.some(([k]) => k === c);
  const veredicto = hay('error') ? 'error' : hay('aviso') ? 'aviso' : 'ok';
  const titulo = { error: 'Así no se puede imprimir', aviso: 'Se puede imprimir, con avisos', ok: 'Lista para imprimir' }[veredicto];
  // Primero los errores, luego los avisos y al final lo que está bien.
  const peso = { error: 0, aviso: 1, ok: 2 };
  msgs.sort((a, b) => peso[a[0]] - peso[b[0]]);

  return { veredicto, titulo, mensajes: msgs, maquinas, estimacion: est, categorias, vaso: enVaso };
}

/** Horquilla de material y tiempo. null si la malla no está cerrada (el volumen no es fiable). */
export function estimar(r, mat, enVaso, conSoporte) {
  if (!r.cerrada) return null;
  const S = SUPUESTOS;
  const gramos = (mm3) => (mm3 / 1000) * mat.densidad;
  const rango = (a, b, u = 'g') => (Math.round(a) === Math.round(b) ? `${num(a)} ${u}` : `${num(a)}–${num(b)} ${u}`);

  if (mat.tipo === 'resina') {
    const ml = r.volumen / 1000;
    const capas = r.caja.tam[2] / S.resina.capa;
    return {
      material: `${rango(ml, ml, 'ml')} de ${mat.nombre} (pieza maciza)`,
      tiempo: `${duracion(capas * S.resina.segundosCapa[0] + S.resina.preparacion)} – ${duracion(capas * S.resina.segundosCapa[1] + S.resina.preparacion)}`,
      soporte: conSoporte ? 'más algo de resina para los soportes' : null,
      nota: `Capas de ${num(S.resina.capa, 2)} mm. El tiempo depende de la altura, no del volumen.`,
    };
  }

  if (mat.tipo === 'ldm') {
    const v = r.vaso.areaLateral * S.arcilla.linea + r.vaso.areaBase * S.arcilla.base;
    return {
      material: `${rango(gramos(v), gramos(v))} de ${mat.nombre} húmeda`,
      tiempo: null,
      soporte: null,
      nota: `Modo vaso con una pared de ${num(S.arcilla.linea)} mm y base de ${num(S.arcilla.base)} mm (supuesto).`,
    };
  }

  if (enVaso) {
    const v = r.vaso.areaLateral * S.vaso.linea + r.vaso.areaBase * S.vaso.base;
    return {
      material: `${rango(gramos(v), gramos(v))} de ${mat.nombre}`,
      tiempo: `${duracion(v / S.vaso.caudal[0] + S.preparacion)} – ${duracion(v / S.vaso.caudal[1] + S.preparacion)}`,
      soporte: null,
      nota: `Modo vaso: una pared de ${num(S.vaso.linea, 2)} mm y base de ${num(S.vaso.base, 1)} mm.`,
    };
  }

  const vol = ({ relleno, piel }) => {
    const p = Math.min(r.area * piel, r.volumen);
    return p + (r.volumen - p) * relleno;
  };
  const vl = vol(S.ligero), vp = vol(S.pesado);
  const sop = conSoporte ? r.soporte.volumen : 0;
  return {
    material: `${rango(gramos(vl), gramos(vp))} de ${mat.nombre}`,
    tiempo: `${duracion(vl / S.ligero.caudal + S.preparacion)} – ${duracion(vp / S.pesado.caudal + S.preparacion)}`,
    soporte: conSoporte ? `${rango(Math.max(1, gramos(sop * S.soporte[0])), Math.max(1, gramos(sop * S.soporte[1])))} de soportes` : null,
    nota: `De ligero (relleno del ${num(S.ligero.relleno * 100)} %) a pesado (${num(S.pesado.relleno * 100)} %).`,
  };
}
