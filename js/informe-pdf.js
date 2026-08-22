// ============================================
// INFORME PDF EJECUTIVO (texto real, 1 página)
// Usa jsPDF + AutoTable cargados bajo demanda la primera vez.
// Marzialetty Analitic - reemplaza al PDF por capturas.
// ============================================

(function () {
  'use strict';

  const CDN_JSPDF = 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js';
  const CDN_AUTOTABLE = 'https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/dist/jspdf.plugin.autotable.min.js';

  let cargaJsPdf = null;
  function cargarScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = res;
      s.onerror = () => rej(new Error('No se pudo cargar ' + src));
      document.head.appendChild(s);
    });
  }
  function asegurarLibs() {
    if (!cargaJsPdf) {
      cargaJsPdf = (async () => {
        if (!window.jspdf) await cargarScript(CDN_JSPDF);
        if (!window.jspdf || !window.jspdf.jsPDF) throw new Error('jsPDF no disponible');
        if (!window.jspdf.API || !window.jspdf.API.autoTable) {
          await cargarScript(CDN_AUTOTABLE);
        }
      })().catch(e => { cargaJsPdf = null; throw e; });
    }
    return cargaJsPdf;
  }

  const AMARILLO = [241, 196, 15];   // F1C40F marca
  const OSCURO = [45, 52, 54];       // 2D3436
  const GRIS = [99, 110, 114];       // 636E72
  const BORDE = [223, 230, 233];     // DFE6E9

  // opciones: {
  //   archivo: 'Ventas_Ejecutivo', titulo, subtitulo,
  //   kpis: [{label, valor}], hallazgos: ['...'], tabla: {columnas:['..'], filas:[['..']]}
  //   datosHasta: '2026-06-30'
  // }
  window.InformePDF = {
    async generar(opc) {
      await asegurarLibs();
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      const ancho = doc.internal.pageSize.getWidth();
      const version = (window.MA_VERSION || '') ? 'v' + window.MA_VERSION : '';

      // --- encabezado de marca ---
      doc.setFillColor(...AMARILLO);
      doc.rect(0, 0, ancho, 26, 'F');
      doc.setTextColor(...OSCURO);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(16);
      doc.text('Marzialetty Analitic', 14, 12);
      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.text(opc.titulo || 'Informe ejecutivo', 14, 20);
      doc.setTextColor(...GRIS);
      doc.setFontSize(8);
      const fechaHoy = new Date().toLocaleDateString('es-AR');
      doc.text(fechaHoy + (opc.subtitulo ? ' · ' + opc.subtitulo : ''), ancho - 14, 12, { align: 'right' });
      if (opc.datosHasta) doc.text('Datos hasta ' + opc.datosHasta, ancho - 14, 17, { align: 'right' });

      let y = 36;

      // --- KPIs en grilla 2x3 ---
      const kpis = (opc.kpis || []).slice(0, 6);
      if (kpis.length) {
        const colW = (ancho - 28) / 2;
        const altoCaja = 16;
        kpis.forEach((k, i) => {
          const col = i % 2, fila = Math.floor(i / 2);
          const x = 14 + col * colW;
          const yy = y + fila * (altoCaja + 4);
          doc.setDrawColor(...BORDE);
          doc.setFillColor(250, 250, 250);
          doc.roundedRect(x, yy, colW - 4, altoCaja, 2, 2, 'FD');
          doc.setFontSize(7.5);
          doc.setTextColor(...GRIS);
          doc.setFont('helvetica', 'normal');
          doc.text(String(k.label).toUpperCase(), x + 3, yy + 5.5);
          doc.setFontSize(11.5);
          doc.setTextColor(...OSCURO);
          doc.setFont('helvetica', 'bold');
          doc.text(String(k.valor), x + 3, yy + 12.5);
        });
        y += Math.ceil(kpis.length / 2) * (altoCaja + 4) + 6;
      }

      // --- hallazgos ---
      if (opc.hallazgos && opc.hallazgos.length) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(...OSCURO);
        doc.text('Lo más importante', 14, y);
        y += 6;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        opc.hallazgos.forEach(h => {
          const lineas = doc.splitTextToSize('•  ' + h, ancho - 32);
          if (y + lineas.length * 5 > 260) return; // no desbordar
          doc.setTextColor(...GRIS);
          doc.text(lineas, 16, y);
          y += lineas.length * 5 + 1.5;
        });
        y += 3;
      }

      // --- tabla top N ---
      if (opc.tabla && opc.tabla.filas && opc.tabla.filas.length) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(...OSCURO);
        doc.text(opc.tabla.titulo || 'Detalle', 14, y);
        y += 2;
        doc.autoTable({
          startY: y + 3,
          head: [opc.tabla.columnas],
          body: opc.tabla.filas,
          styles: { fontSize: 8, cellPadding: 1.8, textColor: OSCURO, lineColor: BORDE, lineWidth: 0.1 },
          headStyles: { fillColor: AMARILLO, textColor: OSCURO, fontStyle: 'bold' },
          alternateRowStyles: { fillColor: [249, 249, 249] },
          margin: { left: 14, right: 14 }
        });
      }

      // --- pie ---
      const totalPag = doc.internal.getNumberOfPages();
      for (let p = 1; p <= totalPag; p++) {
        doc.setPage(p);
        const alto = doc.internal.pageSize.getHeight();
        doc.setDrawColor(...BORDE);
        doc.line(14, alto - 12, ancho - 14, alto - 12);
        doc.setFontSize(7.5);
        doc.setTextColor(...GRIS);
        doc.setFont('helvetica', 'normal');
        doc.text('Generado el ' + new Date().toLocaleString('es-AR') +
          ' · Marzialetty Analitic ' + version, 14, alto - 7);
        doc.text('Página ' + p + ' de ' + totalPag, ancho - 14, alto - 7, { align: 'right' });
      }

      doc.save(opc.archivo || 'informe-ejecutivo.pdf');
    }
  };
})();
