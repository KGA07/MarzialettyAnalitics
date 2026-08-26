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

  // Nombre del negocio para el encabezado/pie (B1): "Marzialetty Analitic"
  // por defecto, o el nombre cargado en Configuración.
  function marcaPDF() {
    let n = 'Marzialetty';
    try { n = (window.MA_Prefs && MA_Prefs.get('negocio')) || 'Marzialetty'; } catch (e) { /* noop */ }
    return /analitic/i.test(n) ? n : n + ' Analitic';
  }

  // Logo elegido en Configuración (B2): dataURL png/jpg -> Image lista para addImage
  function cargarLogo() {
    return new Promise((resolve) => {
      let dataURL = null;
      try { dataURL = window.MA_Prefs && MA_Prefs.get('logo'); } catch (e) { /* noop */ }
      if (!dataURL) return resolve(null);
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null); // un logo roto nunca bloquea el PDF
      img.src = dataURL;
    });
  }

  // opciones: {
  //   archivo: 'Ventas_Ejecutivo', titulo, subtitulo,
  //   kpis: [{label, valor}], hallazgos: ['...'], tabla: {columnas:['..'], filas:[['..']]}
  //   datosHasta: '2026-06-30',
  //   graficos: [{id, tipo, titulo, datos, opciones}] // gráficos para incluir en el PDF
  // }
  // Opciones globales desde Configuración: incluir hallazgos, orientación,
  // KPIs secundarios (B5) · nombre de negocio (B1) · logo (B2).
  
  // Renderizar un gráfico de Chart.js a imagen para el PDF
  function renderizarGraficoParaPDF(grafico) {
    const esCircular = ['doughnut', 'pie'].includes(grafico.tipo);
    const canvasW = esCircular ? 480 : 960;
    const canvasH = esCircular ? 480 : 500;
    const aspectRatio = canvasW / canvasH;

    return new Promise((resolve) => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = canvasW;
        canvas.height = canvasH;
        const ctx = canvas.getContext('2d');

        // Fondo blanco para que no quede transparente en el PDF
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvasW, canvasH);

        const nCategorias = (grafico.datos.labels || []).length;
        const esBarGrande = grafico.tipo === 'bar' && nCategorias > 8;

        // Configuración del gráfico
        const options = {
          responsive: false,
          maintainAspectRatio: false,
          animation: false,
          layout: { padding: { top: 8, right: 16, bottom: 4, left: 8 } },
          plugins: {
            legend: {
              display: true,
              position: esCircular ? 'right' : 'top',
              labels: {
                color: '#2d3436',
                font: { size: esCircular ? 13 : 11, family: 'Helvetica' },
                boxWidth: 14,
                padding: 10
              }
            },
            title: {
              display: true,
              text: grafico.titulo || '',
              color: '#2d3436',
              font: { size: 15, weight: 'bold', family: 'Helvetica' },
              padding: { bottom: 8 }
            }
          },
          scales: esCircular ? {} : {
            x: {
              ticks: {
                color: '#636e72',
                font: { size: esBarGrande ? 9 : 11, family: 'Helvetica' },
                maxRotation: 45,
                minRotation: 0
              },
              grid: { color: '#ecf0f1' }
            },
            y: {
              beginAtZero: true,
              ticks: {
                color: '#636e72',
                font: { size: 11, family: 'Helvetica' },
                callback: function(v) { return typeof v === 'number' && v >= 1000 ? (v/1000).toFixed(0) + 'k' : v; }
              },
              grid: { color: '#ecf0f1' }
            }
          }
        };

        const chart = new Chart(ctx, {
          type: grafico.tipo,
          data: grafico.datos,
          options: options
        });

        // Esperar a que se renderice completamente
        setTimeout(() => {
          const imgData = canvas.toDataURL('image/png');
          chart.destroy();
          resolve({ imgData, aspectRatio });
        }, 150);
      } catch (e) {
        console.error('Error al renderizar gráfico para PDF:', e);
        resolve(null);
      }
    });
  }
  window.InformePDF = {
    async generar(opc) {
      await asegurarLibs();
      const logoImg = await cargarLogo();
      const horizontal = (function () {
        try { return !!(window.MA_Prefs && MA_Prefs.get('pdfHorizontal')); } catch (e) { return false; }
      })();
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: horizontal ? 'landscape' : 'portrait' });
      const ancho = doc.internal.pageSize.getWidth();
      const altoPag = doc.internal.pageSize.getHeight();
      const version = (window.MA_VERSION || '') ? 'v' + window.MA_VERSION : '';
      const marca = marcaPDF();

      // --- encabezado de marca ---
      doc.setFillColor(...AMARILLO);
      doc.rect(0, 0, ancho, 26, 'F');
      doc.setTextColor(...OSCURO);
      let xTexto = 14;
      if (logoImg && logoImg.height > 0) {
        try {
          const hLogo = 14;
          const wLogo = Math.min(34, hLogo * (logoImg.width / logoImg.height));
          const formato = /^data:image\/jpe?g/i.test(logoImg.src) ? 'JPEG' : 'PNG';
          doc.addImage(logoImg, formato, 14, 6, wLogo, hLogo);
          xTexto = 14 + wLogo + 6;
        } catch (e) { xTexto = 14; }
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(16);
      doc.text(marca, xTexto, 12);
      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.text(opc.titulo || 'Informe ejecutivo', xTexto, 20);
      doc.setTextColor(...GRIS);
      doc.setFontSize(8);
      const fechaHoy = new Date().toLocaleDateString('es-AR');
      doc.text(fechaHoy + (opc.subtitulo ? ' · ' + opc.subtitulo : ''), ancho - 14, 12, { align: 'right' });
      if (opc.datosHasta) doc.text('Datos hasta ' + opc.datosHasta, ancho - 14, 17, { align: 'right' });

      let y = 36;

      // --- KPIs en grilla 2x3 (o 2x2 si se apagan los secundarios) ---
      let kpis = (opc.kpis || []);
      const kpisExtra = (function () {
        try { return !(window.MA_Prefs && MA_Prefs.get('pdfKpisExtra') === false); } catch (e) { return true; }
      })();
      kpis = kpis.slice(0, kpisExtra ? 6 : 4);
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

      // --- hallazgos (se pueden apagar en Configuración) ---
      const conHallazgos = (function () {
        try { return !(window.MA_Prefs && MA_Prefs.get('pdfHallazgos') === false); } catch (e) { return true; }
      })();
      if (conHallazgos && opc.hallazgos && opc.hallazgos.length) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(...OSCURO);
        doc.text('Lo más importante', 14, y);
        y += 6;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        opc.hallazgos.forEach(h => {
          const lineas = doc.splitTextToSize('•  ' + h, ancho - 32);
          if (y + lineas.length * 5 > altoPag - 35) return; // no desbordar (vale en vertical y horizontal)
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

      // --- gráficos principales (máximo 2-3) ---
      if (opc.graficos && opc.graficos.length) {
        const maxGraficos = Math.min(opc.graficos.length, 3);
        const anchoImg = ancho - 28; // 182mm en A4 portrait

        for (let i = 0; i < maxGraficos; i++) {
          const grafico = opc.graficos[i];
          const resultado = await renderizarGraficoParaPDF(grafico);
          if (!resultado) continue;

          const { imgData, aspectRatio } = resultado;
          const altoImg = Math.round(anchoImg / aspectRatio);

          // Verificar si cabe en la página actual (dejar 20mm para pie)
          if (y + altoImg + 12 > altoPag - 20) {
            doc.addPage();
            y = 20;
          }

          // Agregar imagen del gráfico (ya incluye título renderizado en el canvas)
          doc.addImage(imgData, 'PNG', 14, y, anchoImg, altoImg);
          y += altoImg + 8;
        }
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
          ' · ' + marca + ' ' + version, 14, alto - 7);
        doc.text('Página ' + p + ' de ' + totalPag, ancho - 14, alto - 7, { align: 'right' });
      }

      doc.save(window.maNombreArchivo ? window.maNombreArchivo(opc.archivo || 'informe-ejecutivo.pdf')
                                      : (opc.archivo || 'informe-ejecutivo.pdf'));
    }
  };
})();
