// Genera los STL de ejemplo de Revisa STL: node revisa-stl/ejemplos/generar.mjs
// Son sólidos de revolución (un perfil r, z que gira alrededor del eje Z).
import { writeFileSync } from 'node:fs';

function revolucion(perfil, n = 96) {
  // perfil: [[r, z], ...] empieza y acaba en el eje (r = 0)
  const tris = [];
  const p = (r, z, i) => [r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n), z];
  for (let k = 0; k < perfil.length - 1; k++) {
    const [r0, z0] = perfil[k], [r1, z1] = perfil[k + 1];
    for (let i = 0; i < n; i++) {
      const a = p(r0, z0, i), b = p(r0, z0, i + 1), c = p(r1, z1, i + 1), d = p(r1, z1, i);
      if (r0 > 0) tris.push([a, c, b]);
      if (r1 > 0) tris.push([a, d, c]);
    }
  }
  // Que las normales miren hacia fuera
  let v = 0;
  for (const [a, b, c] of tris) v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  return v < 0 ? tris.map(([a, b, c]) => [a, c, b]) : tris;
}

function binario(tris) {
  const buf = Buffer.alloc(84 + tris.length * 50);
  buf.write('Soluciones Carabanchel · Revisa STL', 0);
  buf.writeUInt32LE(tris.length, 80);
  let o = 84;
  for (const t of tris) {
    o += 12;
    for (const v of t) for (const c of v) { buf.writeFloatLE(c, o); o += 4; }
    o += 2;
  }
  return buf;
}

const dir = new URL('./', import.meta.url);
const jarron = revolucion([[0, 0], [30, 0], [36, 20], [40, 50], [30, 90], [26, 110], [30, 120], [0, 120]]);
writeFileSync(new URL('jarron.stl', dir), binario(jarron));

const lampara = revolucion([
  [0, 0], [20, 0], [20, 3], [8, 6], [8, 40], [34.4, 40], [34.4, 34], [35, 34],
  [35, 48], [38, 48], [38, 48.3], [35, 48.3], [20, 54], [0, 56],
]);
writeFileSync(new URL('lampara.stl', dir), binario(lampara));

// El jarrón con un agujero: le faltan unas caras del costado.
const abierta = jarron.filter((_, i) => i < 1000 || i > 1005);
writeFileSync(new URL('jarron-abierto.stl', dir), binario(abierta));
console.log('jarron', jarron.length, 'lampara', lampara.length, 'abierta', abierta.length);
