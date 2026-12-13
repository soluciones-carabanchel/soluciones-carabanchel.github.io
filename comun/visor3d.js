// Visor 3D común de Soluciones Carabanchel, hecho con three.js.
// Muestra piezas planas (tableros cortados con láser) colocadas en el espacio.
//
// Unidades en milímetros y eje Z hacia arriba, como en el taller.
//
// Cada pieza se describe con su contorno 2D (el mismo que va al láser), su
// grosor y dónde se coloca:
//
//   {
//     nombre: 'Frente',
//     contorno: [[x, y], ...],          // en el plano de la pieza
//     agujeros: [[[x, y], ...], ...],   // opcional
//     grosor: 3,
//     colocacion: {                     // opcional; por defecto, tumbada en el suelo
//       origen: [x, y, z],              // dónde cae el punto (0, 0) de la pieza
//       u: [1, 0, 0],                   // hacia dónde apunta el eje x de la pieza
//       v: [0, 0, 1],                   // hacia dónde apunta el eje y de la pieza
//     },                                // el grosor crece en el sentido u × v
//     color: '#c9a77c',                 // opcional
//     acabado: 'mdf',                   // opcional, en lugar de color: ver acabados.js
//   }
//
// Uso:
//   const { crearVisor } = await import('../comun/visor3d.js');
//   const visor = crearVisor(document.getElementById('vista3d'));
//   visor.mostrar(piezas);
//   visor.despiece(0.5);   // separa las piezas (0 = montado, 1 = muy separado)
//
// También muestra mallas de triángulos, como las de un STL:
//   visor.mostrarMalla({ posiciones, categorias, paleta, lineas });
//
// La página tiene que declarar dónde está three.js con un importmap
// (ver comun/README.md).

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { materialesAcabado, necesitaEntorno } from './acabados.js';

const COLOR_MATERIAL = '#c9a77c'; // DM crudo
const COLOR_ARISTA = '#3b2c1e';
const COLOR_FONDO = '#fffdf8';

/** ¿Puede este navegador mostrar 3D? */
export function hayWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

/**
 * Crea un visor dentro de `contenedor` (un elemento con tamaño en la página).
 * opciones: { fondo, aristas: true, suelo: true }
 */
export function crearVisor(contenedor, opciones = {}) {
  const { fondo = COLOR_FONDO, aristas = true, suelo = true } = opciones;

  if (!hayWebGL()) {
    contenedor.innerHTML = '<p class="visor3d-aviso">Este navegador no puede mostrar la vista 3D (WebGL desactivado o no disponible).</p>';
    return visorVacio();
  }

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.touchAction = 'none';
  contenedor.appendChild(renderer.domElement);

  const escena = new THREE.Scene();
  escena.background = new THREE.Color(fondo);

  const camara = new THREE.PerspectiveCamera(35, 1, 1, 100000);
  camara.up.set(0, 0, 1);

  const cielo = new THREE.HemisphereLight('#ffffff', '#8a7a66', 2.2);
  escena.add(cielo);
  const sol = new THREE.DirectionalLight('#ffffff', 1.6);
  escena.add(sol);
  escena.add(sol.target);

  const controles = new OrbitControls(camara, renderer.domElement);
  controles.enableDamping = true;
  controles.dampingFactor = 0.12;
  controles.screenSpacePanning = true;

  const grupo = new THREE.Group();
  escena.add(grupo);
  let rejilla = null;

  const matArista = new THREE.LineBasicMaterial({ color: COLOR_ARISTA });
  const materiales = new Map();
  const material = (color) => {
    if (!materiales.has(color)) {
      materiales.set(color, new THREE.MeshStandardMaterial({
        color, roughness: 0.85, metalness: 0,
        polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
      }));
    }
    return materiales.get(color);
  };

  // Entorno de reflejos (una sala generada por código), solo si algún acabado lo pide.
  let entorno = null;
  function usarEntorno(si) {
    if (si && !entorno) {
      const pm = new THREE.PMREMGenerator(renderer);
      entorno = pm.fromScene(new RoomEnvironment(), 0.04).texture;
      pm.dispose();
    }
    escena.environment = si ? entorno : null;
    escena.environmentIntensity = 0.7;
    // Con entorno, la luz del cielo se rebaja (el entorno ya ilumina) y se suavizan
    // las luces altas: si no, las caras que miran arriba de un material claro (el
    // chopo, la tapa) se quemaban a blanco y perdían el color y la veta.
    cielo.intensity = si ? 1.3 : 2.2;
    renderer.toneMapping = si ? THREE.NeutralToneMapping : THREE.NoToneMapping;
  }

  let objetos = []; // { obj, base: Vector3, dir: Vector3 }
  let escalaDespiece = 0;
  let factorDespiece = 0;
  let pendiente = true;
  let tocado = false; // la persona ha movido la cámara
  let sueloZ = 0;

  function redimensionar() {
    const w = contenedor.clientWidth || 1;
    const h = contenedor.clientHeight || 1;
    renderer.setSize(w, h, false);
    camara.aspect = w / h;
    camara.updateProjectionMatrix();
    if (!tocado && objetos.length) encuadrar();
    pendiente = true;
  }
  const observador = new ResizeObserver(redimensionar);
  observador.observe(contenedor);
  redimensionar();

  let animacion = 0;
  function bucle() {
    animacion = requestAnimationFrame(bucle);
    if (controles.update() || pendiente) {
      renderer.render(escena, camara);
      pendiente = false;
    }
  }
  bucle();
  controles.addEventListener('change', () => { pendiente = true; });
  controles.addEventListener('start', () => { tocado = true; });

  function limpiar() {
    for (const { obj } of objetos) {
      obj.traverse((o) => {
        o.geometry?.dispose();
        if (o.userData.materialPropio) [].concat(o.material).forEach((m) => m.dispose());
      });
      grupo.remove(obj);
    }
    objetos = [];
  }

  /** Sustituye lo que se ve por estas piezas. encuadrar: true recoloca la cámara. */
  function mostrar(piezas, { encuadrar: recolocar = true } = {}) {
    limpiar();
    usarEntorno(piezas.some((p) => necesitaEntorno(p.acabado)));
    for (const p of piezas) {
      let obj;
      if (p.acabado) {
        const a = materialesAcabado(p.acabado, p.grosor);
        obj = crearPieza(p, [a.cara, a.canto, a.cara], aristas ? new THREE.LineBasicMaterial({ color: a.arista }) : null);
        obj.userData.acabado = a;
        obj.traverse((o) => { if (o.material) o.userData.materialPropio = true; });
      } else {
        obj = crearPieza(p, material(p.color ?? COLOR_MATERIAL), aristas ? matArista : null);
      }
      grupo.add(obj);
      objetos.push({ obj, n: normalDe(p.colocacion), propia: p.despiece, fase: p.despieceFase ? 1 : 0 });
    }
    prepararDespiece();
    caraInterior();
    if (suelo) ponerSuelo();
    if (recolocar) encuadrar();
    aplicarDespiece();
    pendiente = true;
  }

  /**
   * En acabados con dos caras distintas (espejo: brillo fuera, blanco dentro), pone
   * la interior en la cara de cada pieza que mira hacia el centro del conjunto.
   */
  function caraInterior() {
    const total = new THREE.Box3();
    objetos.forEach(({ obj }) => total.expandByObject(obj));
    const centro = total.getCenter(new THREE.Vector3());
    for (const { obj, n } of objetos) {
      const a = obj.userData.acabado;
      if (!a?.caraInterior) continue;
      const malla = obj.children[0];
      const c = new THREE.Box3().setFromObject(malla).getCenter(new THREE.Vector3());
      // Material 0: cara de abajo (z = 0 de la pieza); 2: cara de arriba (sentido n).
      const arribaFuera = n.dot(c.sub(centro)) >= 0;
      malla.material = arribaFuera ? [a.caraInterior, a.canto, a.cara] : [a.cara, a.canto, a.caraInterior];
    }
  }

  /**
   * Muestra una malla de triángulos (p. ej. un STL) en lugar de piezas.
   *   posiciones: Float32Array, 9 números por triángulo (mm)
   *   categorias: Uint8Array opcional, una por triángulo: índice en `paleta`
   *   paleta: colores de cada categoría (por defecto, todo del color del material)
   *   lineas: Float32Array opcional, 6 números por segmento, dibujados encima
   *   colorLineas: color de esas líneas
   *   lineasEncima: true (por defecto) para verlas también a través de la pieza
   *   colorInterior: si se da, las caras vistas por detrás (por un agujero) salen de este color
   */
  function mostrarMalla({ posiciones, categorias, paleta = [COLOR_MATERIAL], lineas, colorLineas = '#0057ff',
    lineasEncima = true, colorInterior = null },
    { encuadrar: recolocar = true } = {}) {
    limpiar();
    usarEntorno(false);
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(posiciones, 3));
    const nT = posiciones.length / 9;
    const colores = new Float32Array(posiciones.length);
    const tonos = paleta.map((c) => new THREE.Color(c));
    for (let t = 0; t < nT; t++) {
      const c = tonos[categorias?.[t] ?? 0] ?? tonos[0];
      for (let k = 0; k < 3; k++) { colores[t * 9 + k * 3] = c.r; colores[t * 9 + k * 3 + 1] = c.g; colores[t * 9 + k * 3 + 2] = c.b; }
    }
    geom.setAttribute('color', new THREE.BufferAttribute(colores, 3));
    geom.computeVertexNormals(); // sin índices: cada triángulo, plano
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.8, metalness: 0, side: colorInterior ? THREE.FrontSide : THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    });
    const malla = new THREE.Mesh(geom, mat);
    malla.userData.materialPropio = true;
    const obj = new THREE.Group();
    obj.add(malla);
    if (colorInterior) {
      const dentro = new THREE.Mesh(geom, new THREE.MeshBasicMaterial({ color: colorInterior, side: THREE.BackSide }));
      dentro.userData.materialPropio = true;
      obj.add(dentro);
    }
    if (lineas?.length) {
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.BufferAttribute(lineas, 3));
      const l = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: colorLineas, depthTest: !lineasEncima }));
      if (lineasEncima) l.renderOrder = 1;
      l.userData.materialPropio = true;
      obj.add(l);
    }
    grupo.add(obj);
    objetos.push({ obj, n: new THREE.Vector3(0, 0, 1) });
    prepararDespiece();
    if (suelo) ponerSuelo();
    if (recolocar) encuadrar();
    aplicarDespiece();
    pendiente = true;
  }

  function prepararDespiece() {
    // Medir siempre con el grupo en su sitio: si quedara levantado de un
    // despiece anterior, el suelo se calcularía mal y la caja subiría.
    grupo.position.set(0, 0, 0);
    objetos.forEach(({ obj }) => obj.position.set(0, 0, 0));
    grupo.updateMatrixWorld(true);
    const total = new THREE.Box3();
    objetos.forEach(({ obj }) => total.expandByObject(obj));
    const centro = total.getCenter(new THREE.Vector3());
    const tam = total.getSize(new THREE.Vector3());
    escalaDespiece = Math.max(tam.x, tam.y, tam.z) * 0.45;
    sueloZ = total.min.z;
    for (const o of objetos) {
      const c = new THREE.Box3().setFromObject(o.obj).getCenter(new THREE.Vector3());
      const hacia = c.sub(centro);
      // Una pieza puede traer su propia dirección de despiece (p. ej. divisores que salen
      // hacia arriba); si no, se separa en la dirección de su grosor, hacia fuera del conjunto.
      if (o.propia) { o.dir = new THREE.Vector3(...o.propia); continue; }
      let dir = o.n.clone();
      const d = dir.dot(hacia);
      if (Math.abs(d) > 1e-6) dir.multiplyScalar(Math.sign(d));
      else dir = hacia.lengthSq() > 1e-9 ? hacia.normalize() : new THREE.Vector3();
      o.dir = dir;
    }
  }

  function aplicarDespiece() {
    // Con piezas de segunda fase (despieceFase: 1), el control va en dos tiempos: la primera
    // mitad separa las demás y la segunda, esas.
    const dosTiempos = objetos.some((o) => o.fase);
    const f = factorDespiece;
    const deFase = (fase) => (!dosTiempos ? f : fase ? Math.max(0, 2 * f - 1) : Math.min(1, 2 * f));
    for (const o of objetos) o.obj.position.copy(o.dir).multiplyScalar(deFase(o.fase) * escalaDespiece);
    // Lo que queda más abajo se apoya en el suelo; el resto se levanta.
    grupo.position.set(0, 0, 0);
    const caja = new THREE.Box3().setFromObject(grupo);
    if (!caja.isEmpty()) grupo.position.z = sueloZ - caja.min.z;
    pendiente = true;
  }

  /** Separa las piezas: 0 montado, 1 muy separado. */
  function despiece(f) {
    factorDespiece = Math.max(0, Math.min(1, Number(f) || 0));
    aplicarDespiece();
    if (!tocado) encuadrar(); // si no han movido la cámara, que siga viéndose todo
  }

  function ponerSuelo() {
    if (rejilla) { escena.remove(rejilla); rejilla.geometry.dispose(); rejilla.material.dispose(); }
    grupo.position.set(0, 0, 0);
    const caja = new THREE.Box3().setFromObject(grupo);
    if (caja.isEmpty()) return;
    const tam = caja.getSize(new THREE.Vector3());
    const lado = Math.ceil((Math.max(tam.x, tam.y) * 2.4) / 100) * 100 || 100;
    rejilla = new THREE.GridHelper(lado, lado / 10, '#d8cfc0', '#ece5d8');
    rejilla.rotation.x = Math.PI / 2; // al plano XY
    const c = caja.getCenter(new THREE.Vector3());
    rejilla.position.set(c.x, c.y, caja.min.z - 0.05);
    escena.add(rejilla);
  }

  /** Coloca la cámara para ver todo, en una vista tres cuartos. */
  function encuadrar() {
    const caja = new THREE.Box3().setFromObject(grupo);
    if (caja.isEmpty()) return;
    const esfera = caja.getBoundingSphere(new THREE.Sphere());
    const r = Math.max(esfera.radius, 1);
    const vfov = THREE.MathUtils.degToRad(camara.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camara.aspect);
    const dist = (r / Math.sin(Math.min(vfov, hfov) / 2)) * 1.05;
    const dir = new THREE.Vector3(0.9, -1.4, 0.95).normalize();
    camara.position.copy(esfera.center).addScaledVector(dir, dist);
    camara.near = dist / 100;
    camara.far = dist * 100;
    camara.updateProjectionMatrix();
    controles.target.copy(esfera.center);
    sol.position.copy(esfera.center).add(new THREE.Vector3(-0.6, -1, 1.6).multiplyScalar(r * 4));
    sol.target.position.copy(esfera.center);
    controles.update();
    tocado = false;
    pendiente = true;
  }

  /** Quita el visor de la página y libera la memoria. */
  function destruir() {
    cancelAnimationFrame(animacion);
    observador.disconnect();
    limpiar();
    controles.dispose();
    materiales.forEach((m) => m.dispose());
    matArista.dispose();
    if (rejilla) { rejilla.geometry.dispose(); rejilla.material.dispose(); }
    entorno?.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  }

  return { mostrar, mostrarMalla, despiece, encuadrar, destruir, renderer, escena, camara, controles };
}

function visorVacio() {
  const nada = () => {};
  return { mostrar: nada, mostrarMalla: nada, despiece: nada, encuadrar: nada, destruir: nada };
}

function normalDe(colocacion) {
  const u = new THREE.Vector3(...(colocacion?.u ?? [1, 0, 0])).normalize();
  const v = new THREE.Vector3(...(colocacion?.v ?? [0, 1, 0])).normalize();
  return new THREE.Vector3().crossVectors(u, v).normalize();
}

/**
 * ExtrudeGeometry pone las dos caras de la plancha en el mismo grupo (material 0) y
 * los cantos en el 1. Aquí la cara de arriba (z = grosor) pasa al grupo 2, para
 * poder darle otro material. Con un solo material no cambia nada.
 */
function separarCaras(geom, grosor) {
  const caras = geom.groups.find((g) => g.materialIndex === 0);
  const z = geom.attributes.position;
  if (!caras || geom.index) return;
  const arriba = (t) => z.getZ(t * 3) > grosor / 2;
  const n = caras.count / 3;
  // Abajo van primero y arriba después; se busca dónde empieza arriba.
  let k = 0;
  while (k < n && !arriba(caras.start / 3 + k)) k++;
  if (k === 0 || k === n) return;
  const resto = geom.groups.filter((g) => g !== caras);
  geom.clearGroups();
  geom.addGroup(caras.start, k * 3, 0);
  geom.addGroup(caras.start + k * 3, caras.count - k * 3, 2);
  for (const g of resto) geom.addGroup(g.start, g.count, g.materialIndex);
}

/** Construye la malla de una pieza: el contorno extruido a su grosor y colocado. */
/**
 * Quita de un contorno los puntos repetidos y los que quedan en medio de un tramo
 * recto. Si se dejan, la triangulación crea triángulos sin área cuya normal sale
 * mal, y al sacar las aristas aparecían líneas que cruzan la cara.
 */
function limpiarContorno(puntos, tol = 1e-6) {
  let pts = puntos.filter(([x, y], i) => {
    const [px, py] = puntos[(i + puntos.length - 1) % puntos.length];
    return Math.hypot(x - px, y - py) > tol;
  });
  let cambiado = true;
  while (cambiado && pts.length > 3) {
    cambiado = false;
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[(i + pts.length - 1) % pts.length];
      const [bx, by] = pts[i];
      const [cx, cy] = pts[(i + 1) % pts.length];
      const cruz = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
      const largo = Math.hypot(bx - ax, by - ay) * Math.hypot(cx - bx, cy - by);
      if (Math.abs(cruz) <= tol * Math.max(1, largo)) { pts.splice(i, 1); cambiado = true; break; }
    }
  }
  return pts;
}

/**
 * Aristas de una pieza extruida: el contorno por las dos caras y una arista a lo
 * largo del grosor en cada esquina que gira más de `angulo` grados (así las curvas
 * no se llenan de rayas).
 */
function aristasExtruidas(contornos, grosor, angulo = 20) {
  const pos = [];
  const lim = Math.cos(angulo * Math.PI / 180);
  for (const c of contornos) {
    c.forEach(([x, y], i) => {
      const [x0, y0] = c[(i + c.length - 1) % c.length];
      const [x2, y2] = c[(i + 1) % c.length];
      pos.push(x, y, 0, x2, y2, 0, x, y, grosor, x2, y2, grosor);
      const a = [x - x0, y - y0], b = [x2 - x, y2 - y];
      const cos = (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(...a) * Math.hypot(...b));
      if (cos < lim) pos.push(x, y, 0, x, y, grosor);
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

function crearPieza(p, mat, matArista) {
  const contorno = limpiarContorno(p.contorno);
  const agujeros = (p.agujeros ?? []).map((a) => limpiarContorno(a));
  const forma = new THREE.Shape(contorno.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const a of agujeros) forma.holes.push(new THREE.Path(a.map(([x, y]) => new THREE.Vector2(x, y))));
  const geom = new THREE.ExtrudeGeometry(forma, { depth: p.grosor, bevelEnabled: false, curveSegments: 24 });
  separarCaras(geom, p.grosor);

  // Matriz con columnas u, v, n y el origen: lleva el plano de la pieza a su sitio.
  const c = p.colocacion ?? {};
  const u = new THREE.Vector3(...(c.u ?? [1, 0, 0])).normalize();
  const v = new THREE.Vector3(...(c.v ?? [0, 1, 0])).normalize();
  const n = new THREE.Vector3().crossVectors(u, v).normalize();
  const o = new THREE.Vector3(...(c.origen ?? [0, 0, 0]));
  const colocar = new THREE.Matrix4().makeBasis(u, v, n).setPosition(o);
  geom.applyMatrix4(colocar);

  const malla = new THREE.Mesh(geom, mat);
  malla.name = p.nombre ?? '';
  const obj = new THREE.Group();
  obj.name = malla.name;
  obj.add(malla);
  if (matArista) {
    // Aristas sacadas del contorno, no de la malla (EdgesGeometry pintaba rayas
    // falsas por los triángulos alargados de las caras con muchas pestañas).
    obj.add(new THREE.LineSegments(aristasExtruidas([contorno, ...agujeros], p.grosor).applyMatrix4(colocar), matArista));
  }
  return obj;
}
