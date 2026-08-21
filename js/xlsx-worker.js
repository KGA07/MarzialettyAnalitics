// ============================================
// XLSX WORKER - Parseo de Excel fuera del hilo principal
// Recibe:  { buffer: ArrayBuffer }
// Devuelve: { ok, hojas: [{ nombre, aoa }] }  |  { ok:false, error }
// La conversión pesada (XLSX.read + sheet_to_json) corre acá,
// así la interfaz no se congela con archivos grandes.
// ============================================

importScripts('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js');

self.onmessage = function (e) {
  try {
    const wb = XLSX.read(new Uint8Array(e.data.buffer), { type: 'array', cellDates: true });
    const hojas = [];
    for (const nombre of wb.SheetNames) {
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[nombre], {
        header: 1, raw: true, defval: null
      });
      hojas.push({ nombre: nombre, aoa: aoa });
    }
    self.postMessage({ ok: true, hojas: hojas });
  } catch (err) {
    self.postMessage({ ok: false, error: err && err.message ? err.message : String(err) });
  }
};
