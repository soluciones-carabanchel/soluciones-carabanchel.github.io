// Revisa STL: analiza el archivo en segundo plano para que la página no se congele.
import { leerSTL, analizar } from './analisis.js';

self.onmessage = ({ data: { id, buffer, escala } }) => {
  try {
    const r = analizar(leerSTL(buffer), { escala, progreso: (texto) => self.postMessage({ id, progreso: texto }) });
    const pasar = [r.posiciones.buffer, r.lineasAbiertas.buffer, r.areas.buffer, r.espesor.medida.buffer, r.soporte.marcadas.buffer, r.juntoAbierta.buffer];
    self.postMessage({ id, resultado: r }, pasar);
  } catch (e) {
    self.postMessage({ id, error: e.message });
  }
};
