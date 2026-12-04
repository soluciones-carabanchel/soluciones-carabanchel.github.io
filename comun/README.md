# Piezas comunes

Código que comparten varias herramientas.

## Visor 3D (`visor3d.js`)

Muestra en 3D piezas planas, como las que salen del láser: cada pieza es su contorno 2D extruido a su grosor y colocado en el espacio. Usa [three.js](https://threejs.org), que va copiado en `vendor/three/` (ver abajo).

Prueba: [`prueba-visor3d.html`](https://soluciones-carabanchel.github.io/comun/prueba-visor3d.html) monta la caja del generador de cajas.

### Cómo usarlo en una herramienta

1. En el `<head>` de la página, antes de cualquier `<script type="module">`, declara dónde está three.js (rutas relativas a la página):

   ```html
   <script type="importmap">
     {
       "imports": {
         "three": "../comun/vendor/three/three.module.js",
         "three/addons/": "../comun/vendor/three/addons/"
       }
     }
   </script>
   ```

2. Carga el visor solo cuando haga falta, para que la página no pese más si nadie abre la vista 3D:

   ```js
   const { crearVisor } = await import('../comun/visor3d.js');
   const visor = crearVisor(document.getElementById('vista3d')); // un elemento con altura
   visor.mostrar(piezas);
   visor.despiece(0.5); // 0 montado, 1 muy separado
   visor.encuadrar();   // vuelve a la vista inicial
   visor.destruir();    // al quitarlo de la página
   ```

3. Cada pieza:

   ```js
   {
     nombre: 'Frente',
     contorno: [[x, y], ...],          // mm, el mismo contorno que va al láser (sin kerf)
     agujeros: [[[x, y], ...], ...],   // opcional
     grosor: 3,
     colocacion: {
       origen: [x, y, z],              // dónde cae el punto (0, 0) de la pieza
       u: [1, 0, 0],                   // hacia dónde apunta el eje x de la pieza
       v: [0, 0, 1],                   // hacia dónde apunta el eje y de la pieza
     },                                // el grosor crece en el sentido u × v
     color: '#c9a77c',                 // opcional (por defecto, DM)
     acabado: 'mdf',                   // opcional, en lugar de color (ver abajo)
     despiece: [0, 0, 1],              // opcional: hacia dónde sale al despiezar (por defecto,
                                       // en el sentido de su grosor, hacia fuera del conjunto)
     despieceFase: 1,                  // opcional: se separa en un segundo tiempo, cuando las
                                       // demás ya están separadas (p. ej. el interior de una caja)
   }
   ```

### Acabados (`acabados.js`)

Con `acabado` la pieza se ve como el material real, hecho solo con código (sin imágenes): `mdf` (grano fino, cantos tostados por el láser), `chopo` (veta y capas en el canto), `metaTransparente`, `metaHielo`, `metaBlanco`, `metaNegro` y `metaEspejo`. Con acabados se activa un entorno de luz y reflejos generado por código (`RoomEnvironment` de three.js). El espejo lleva el reverso blanco en la cara que mira hacia dentro del conjunto. `aspectoDe(material)` de `materiales.js` da el acabado de cada material del FabLab.

Unidades en milímetros y Z hacia arriba.

### Mallas (STL)

`visor.mostrarMalla({ posiciones, categorias, paleta, lineas })` muestra una malla de triángulos en lugar de piezas: `posiciones` lleva 9 números por triángulo, `categorias` (opcional) un índice de `paleta` por triángulo para pintar zonas, y `lineas` (opcional) segmentos que se dibujan encima. La usa Revisa STL.

## three.js copiado (`vendor/three/`)

Versión **r187 (0.187.0)**, licencia MIT (`vendor/three/LICENSE`). Son los archivos oficiales del paquete `three` de npm, sin tocar:

| Aquí | En el paquete |
| --- | --- |
| `three.module.js`, `three.core.js` | `build/` |
| `addons/controls/OrbitControls.js` | `examples/jsm/controls/` |
| `addons/environments/RoomEnvironment.js` | `examples/jsm/environments/` |

Para actualizar: descarga la nueva versión (`npm pack three@X.Y.Z`), sustituye esos mismos archivos, cambia el número de versión de este README y comprueba la página de prueba. Hazlo en una PR aparte. Solo hace falta cuando una herramienta necesite algo nuevo o haya un fallo que corregir.

## Fuente de trazo único (`fuente-trazo.js`)

Convierte un texto en polilíneas para grabarlo con el láser en una sola pasada, sin contorno (fuente Hershey Sans de un trazo, con tildes y eñe). `textoATrazos(texto, x, y, altura)` devuelve las líneas en mm con el texto centrado en `(x, y)`; `anchoTexto(texto, altura)` dice cuánto ocupa. La usa el generador de cajas para grabar el nombre de cada pieza en el SVG y en el DXF.

## Máquinas y materiales (`materiales.js`)

Máquinas (`MAQUINAS`: plancha habitual y `cama`, lo más grande que aceptan; la Widlaser admite hasta 1300 × 900) y materiales en plancha que vende el FabLab con sus formatos y precios (`MATERIALES`, lista de venta 26/27). `formatosPara(material, maquina)` devuelve los formatos que entran en la cama (girados si hace falta) y `materialesLaser()` los que se cortan en láser (hasta 10 mm, sin contrachapado de abedul) y entran en alguna máquina. Se cobra siempre la plancha entera. Al cambiar de curso, actualiza los precios y `CURSO_PRECIOS`.

## Códigos QR (`vendor/qrcode/`)

[qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) **1.4.4** de Kazuhiko Arase, licencia MIT (`vendor/qrcode/LICENSE`). Es `qrcode.js` del paquete de npm sin tocar, salvo el final: el envoltorio UMD se ha cambiado por `export default qrcode;` para importarlo como módulo.

```js
import qrcode from '../comun/vendor/qrcode/qrcode.js';
const qr = qrcode(0, 'M'); // 0: el tamaño mínimo que quepa
qr.addData(enlace); qr.make();
qr.getModuleCount(); qr.isDark(fila, columna);
```

Lo usa la caja con divisores para llevar las instrucciones de montaje al móvil.
