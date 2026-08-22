// Red de seguridad: por si el navegador quedó con un comun.js viejo en caché
if (typeof window.colDe !== 'function') {
  window.colDe = function (row, aliases) {
    for (let i = 0; i < aliases.length; i++) {
      const v = row[aliases[i]];
      if (v !== undefined && v !== null && String(v).trim() !== '') return v;
    }
    return '';
  };
}

let datosOriginales = [];
let datosFiltrados = [];
let charts = {};

document.addEventListener('DOMContentLoaded', () => {
  const fileInput = document.getElementById('fileInput');
  const uploadBox = document.querySelector('.upload-box');

  if (fileInput) {
    fileInput.addEventListener('change', handleFile);
  }

  if (uploadBox) {
    uploadBox.addEventListener('dragover', (e) => {
      e.preventDefault();
      uploadBox.style.borderColor = '#00b894';
      uploadBox.style.background = '#e6fffa';
    });
    uploadBox.addEventListener('dragleave', (e) => {
      e.preventDefault();
      uploadBox.style.borderColor = '';
      uploadBox.style.background = '';
    });
    uploadBox.addEventListener('drop', (e) => {
      e.preventDefault();
      uploadBox.style.borderColor = '';
      uploadBox.style.background = '';
      if (e.dataTransfer.files.length) {
        fileInput.files = e.dataTransfer.files;
        handleFile({ target: fileInput });
      }
    });
  }
});

function handleFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  if (!libreriaLista('XLSX')) return;
  showStatus('<span class="loading"></span> Procesando archivo...', 'info');
  const reader = new FileReader();
  reader.onload = function(evt) {
    try {
      const data = new Uint8Array(evt.target.result);
      const workbook = XLSX.read(data, { type: 'array', cellDates: true });
      // En planillas maestras la hoja de ventas puede no ser la primera
      const nombreHoja = workbook.SheetNames.find(n => {
        const h = n.toLowerCase();
        return (h.includes('clasi') || h.includes('venta')) && !h.includes('stock');
      }) || workbook.SheetNames[0];
      const sheet = workbook.Sheets[nombreHoja];
      const json = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      if (!json.length) {
        showStatus('❌ El archivo no contiene filas de datos.', 'error');
        return;
      }
      procesarDatos(json);
      showStatus(`✅ Archivo cargado exitosamente: ${json.length} registros procesados`, 'success');
    } catch (err) {
      showStatus('❌ Error al procesar el archivo: Asegúrese de que el formato sea correcto. ' + escapeHTML(err.message), 'error');
    }
  };
  reader.readAsArrayBuffer(file);
}

function procesarDatos(json) {
  datosOriginales = json.map(row => {
    // colDe (comun.js): acepta headers de Tango y de los Excel que
    // este portal exporta, para poder re-subir un archivo descargado.
    const descAdic = parseNumeroAR(colDe(row, ['Descripción Adicional', 'Descripcion Adicional', 'Litros/Unidad']));
    const cantidad = parseNumeroAR(row['Cantidad']);
    const total = parseNumeroAR(colDe(row, ['Total', 'Total ($)']));
    // Litros explícitos del archivo si existen; si no, envase x cantidad
    const litrosBruto = colDe(row, ['Litros Totales', 'Litros']);
    const litrosExplicito = litrosBruto === '' ? NaN : Number(litrosBruto);
    // Conversión de fecha unificada en ../js/comun.js
    const fecha = parseFechaISO(colDe(row, ['Fecha de emisión', 'Fecha de emision', 'Fecha']));

    return {
      codigo: String(colDe(row, ['Cód. Artículo', 'Cod. Artículo', 'Código'])).trim(),
      descripcion: row['Descripción'] || '',
      descAdicional: descAdic,
      cantidad: cantidad,
      litros: isFinite(litrosExplicito) ? litrosExplicito : descAdic * cantidad,
      total: total,
      cliente: String(colDe(row, ['Razón Social', 'Razon Social', 'Cliente'])).trim(),
      clasificacion: row['Clasificación'] || row['Clasificacion'] || '',
      fecha: fecha,
      tipo: String(colDe(row, ['Tipo de comprobante', 'Tipo'])).trim(),
      nroComprobante: String(colDe(row, ['Nro. comprobante', 'Nro. comp', 'Nro Comp.'])).trim()
    };
  }).filter(r => r.descripcion);
  
  datosFiltrados = [...datosOriginales];
  cargarFiltros();
  actualizarTodo();
  
  const kpiSection = document.getElementById('kpiSection');
  if (kpiSection) kpiSection.classList.remove('hidden');
  const filtersCard = document.getElementById('filtersCard');
  if (filtersCard) filtersCard.classList.remove('hidden');
  const chartsSection = document.getElementById('chartsSection');
  if (chartsSection) chartsSection.classList.remove('hidden');
  const tableCard = document.getElementById('tableCard');
  if (tableCard) tableCard.classList.remove('hidden');
}

function showStatus(msg, type) {
  const el = document.getElementById('statusMsg');
  if (el) {
    el.innerHTML = `<div class="status-msg status-${type === 'error' ? 'info' : type}">${msg}</div>`;
  }
}

function cargarFiltros() {
  // llenarSelect (comun.js) crea opciones seguras por DOM y conserva el value crudo
  llenarSelect(document.getElementById('filterClasificacion'), datosOriginales.map(d => d.clasificacion), 'Todas');
  llenarSelect(document.getElementById('filterCliente'), datosOriginales.map(d => d.cliente), 'Todos');
  
  vincularFiltrosUnaVez(
    ['filterClasificacion','filterCliente','filterTipo','filterFechaDesde','filterFechaHasta','filterBusqueda'],
    aplicarFiltros
  );
}

function aplicarFiltros() {
  const cls = document.getElementById('filterClasificacion')?.value;
  const cli = document.getElementById('filterCliente')?.value;
  const tipo = document.getElementById('filterTipo')?.value;
  const fd = document.getElementById('filterFechaDesde')?.value;
  const fh = document.getElementById('filterFechaHasta')?.value;
  const busq = document.getElementById('filterBusqueda')?.value.toLowerCase();
  
  datosFiltrados = datosOriginales.filter(d => {
    if (cls && d.clasificacion !== cls) return false;
    if (cli && d.cliente !== cli) return false;
    if (tipo && d.tipo !== tipo) return false;
    if (fd && d.fecha < fd) return false;
    if (fh && d.fecha > fh) return false;
    if (busq && !d.descripcion.toLowerCase().includes(busq)) return false;
    return true;
  });
  
  currentPage = 1;
  actualizarTodo();
}

// Expone funciones al scope global si están siendo llamadas desde HTML inline (onclick="...")
window.resetFiltros = function() {
  ['filterClasificacion','filterCliente','filterTipo','filterFechaDesde','filterFechaHasta','filterBusqueda'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  datosFiltrados = [...datosOriginales];
  currentPage = 1;
  actualizarTodo();
};

function actualizarTodo() {
  actualizarKPIs();
  actualizarTabla();
  actualizarGraficos();
}

function actualizarKPIs() {
  const totalLitros = datosFiltrados.reduce((s, d) => s + d.litros, 0);
  const totalVentas = datosFiltrados.reduce((s, d) => s + d.total, 0);
  const totalUnidades = datosFiltrados.reduce((s, d) => s + d.cantidad, 0);
  
  const kpiRegistros = document.getElementById('kpiRegistros');
  if (kpiRegistros) kpiRegistros.textContent = datosFiltrados.length;
  
  const kpiLitros = document.getElementById('kpiLitros');
  if (kpiLitros) kpiLitros.textContent = totalLitros.toLocaleString('es-AR', {maximumFractionDigits: 2}) + ' L';
  
  const kpiVentas = document.getElementById('kpiVentas');
  if (kpiVentas) kpiVentas.textContent = '$' + totalVentas.toLocaleString('es-AR', {maximumFractionDigits: 2});
  
  const kpiUnidades = document.getElementById('kpiUnidades');
  if (kpiUnidades) kpiUnidades.textContent = totalUnidades.toLocaleString('es-AR', {maximumFractionDigits: 2});
}

let currentPage = 1;
const itemsPerPage = 100;

function actualizarTabla() {
  const tbody = document.getElementById('tbodyDatos');
  if (!tbody) return;
  
  const totalPages = Math.ceil(datosFiltrados.length / itemsPerPage);
  if (currentPage > totalPages && totalPages > 0) currentPage = totalPages;
  if (currentPage < 1) currentPage = 1;
  
  const startIndex = (currentPage - 1) * itemsPerPage;
  const pageData = datosFiltrados.slice(startIndex, startIndex + itemsPerPage);
  
  const fragment = document.createDocumentFragment();
  
  pageData.forEach(d => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${escapeHTML(d.codigo)}</td>
      <td>${escapeHTML(d.descripcion)}</td>
      <td>${d.descAdicional}</td>
      <td>${d.cantidad}</td>
      <td class="litros-cell">${d.litros.toLocaleString('es-AR', {maximumFractionDigits: 2})} L</td>
      <td class="total-cell">$${d.total.toLocaleString('es-AR', {maximumFractionDigits: 2})}</td>
      <td>${escapeHTML(d.cliente)}</td>
      <td>${escapeHTML(d.clasificacion)}</td>
      <td>${d.fecha}</td>
      <td><span class="badge badge-${d.tipo === 'N/C' ? 'nc' : 'fac'}">${escapeHTML(d.tipo)}</span></td>
    `;
    fragment.appendChild(tr);
  });
  
  tbody.innerHTML = '';
  tbody.appendChild(fragment);
  
  renderPagination(totalPages, tbody);
}

function renderPagination(totalPages, tbody) {
  let paginationContainer = document.getElementById('paginationContainer');
  if (!paginationContainer) {
    paginationContainer = document.createElement('div');
    paginationContainer.id = 'paginationContainer';
    paginationContainer.style = 'display: flex; justify-content: space-between; align-items: center; margin-top: 15px; padding: 10px; background: #f8f9fa; border-radius: 8px;';
    tbody.parentElement.parentElement.appendChild(paginationContainer);
  }
  
  paginationContainer.innerHTML = `
    <div style="font-size: 0.9rem; color: #636e72;">
      Mostrando ${datosFiltrados.length === 0 ? 0 : ((currentPage - 1) * itemsPerPage) + 1} a ${Math.min(currentPage * itemsPerPage, datosFiltrados.length)} de ${datosFiltrados.length} registros
    </div>
    <div style="display: flex; gap: 10px; align-items: center;">
      <button onclick="changePage(-1)" ${currentPage === 1 ? 'disabled' : ''} style="padding: 8px 15px; border-radius: 5px; cursor: pointer; border: 1px solid #ddd; background: ${currentPage === 1 ? '#eee' : '#fff'}; color: ${currentPage === 1 ? '#aaa' : TEMA_TXT()}; font-weight: 600;">Anterior</button>
      <span style="font-weight: bold; color: #2d3436; margin: 0 10px;">Página ${currentPage} de ${totalPages || 1}</span>
      <button onclick="changePage(1)" ${currentPage === totalPages || totalPages === 0 ? 'disabled' : ''} style="padding: 8px 15px; border-radius: 5px; cursor: pointer; border: 1px solid #ddd; background: ${currentPage === totalPages || totalPages === 0 ? '#eee' : '#fff'}; color: ${currentPage === totalPages || totalPages === 0 ? '#aaa' : TEMA_TXT()}; font-weight: 600;">Siguiente</button>
    </div>
  `;
}

window.changePage = function(delta) {
  currentPage += delta;
  actualizarTabla();
};

// escapeHTML y utilidades de formato ahora viven en ../js/comun.js

function actualizarGraficos() {
  const litrosPorClas = agrupar(datosFiltrados, 'clasificacion', 'litros');
  renderChart('chartClasificacion', 'bar', {
    labels: litrosPorClas.labels,
    datasets: [{ label: 'Litros', data: litrosPorClas.values, backgroundColor: '#f1c40f', borderColor: '#e6b800', borderWidth: 2 }]
  });

  const ventasPorClas = agrupar(datosFiltrados, 'clasificacion', 'total');
  renderChart('chartVentas', 'doughnut', {
    labels: ventasPorClas.labels,
    datasets: [{ data: ventasPorClas.values, backgroundColor: [TEMA_TXT(),TEMA_MUTED(),'#f1c40f','#e6b800','#b2bec3','#dfe6e9'], borderColor: '#ffffff', borderWidth: 2 }]
  });

  const topClientes = agrupar(datosFiltrados, 'cliente', 'litros', 10);
  renderChart('chartClientes', 'bar', {
    labels: topClientes.labels.map(l => l.substring(0, 25)),
    datasets: [{ label: 'Litros', data: topClientes.values, backgroundColor: '#e6b80f', borderColor: '#e6b800', borderWidth: 2 }]
  }, true);

  const ventasFecha = agrupar(datosFiltrados, 'fecha', 'total');
  renderChart('chartFechas', 'line', {
    labels: ventasFecha.labels,
    datasets: [{ label: 'Ventas ($)', data: ventasFecha.values, borderColor: TEMA_TXT(), backgroundColor: 'rgba(241, 196, 15, 0.2)', fill: true, tension: 0.3, pointBackgroundColor: '#f1c40f', pointBorderColor: TEMA_TXT(), pointRadius: 5 }]
  });

  const topProductos = agrupar(datosFiltrados, 'descripcion', 'litros', 10);
  renderChart('chartProductos', 'bar', {
    labels: topProductos.labels.map(l => l.substring(0, 30)),
    datasets: [{ label: 'Litros', data: topProductos.values, backgroundColor: TEMA_MUTED(), borderColor: TEMA_TXT(), borderWidth: 2 }]
  }, true);

  const porTipo = agrupar(datosFiltrados, 'tipo', 'total');
  renderChart('chartTipos', 'pie', {
    labels: porTipo.labels,
    datasets: [{ data: porTipo.values, backgroundColor: ['#f1c40f', TEMA_TXT(), TEMA_MUTED(), '#b2bec3'], borderColor: '#ffffff', borderWidth: 2 }]
  });
}

function agrupar(datos, campo, campoValor, topN = null) {
  const map = {};
  datos.forEach(d => {
    const k = d[campo] || 'Sin dato';
    map[k] = (map[k] || 0) + d[campoValor];
  });
  let entries = Object.entries(map).sort((a, b) => b[1] - a[1]);
  if (topN) entries = entries.slice(0, topN);
  return { labels: entries.map(e => e[0]), values: entries.map(e => e[1]) };
}

function renderChart(id, tipo, data, horizontal = false) {
  if (charts[id]) charts[id].destroy();
  const canvas = document.getElementById(id);
  if (!canvas) return;
  
  const ctx = canvas.getContext('2d');
  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { 
        display: ['doughnut','pie'].includes(tipo), 
        position: 'right',
        labels: { color: TEMA_TXT(), font: { weight: '600' } }
      },
      tooltip: { 
        backgroundColor: TEMA_TXT(),
        titleColor: '#f1c40f',
        bodyColor: '#ffffff',
        borderColor: '#f1c40f',
        borderWidth: 2,
        callbacks: { 
          label: (c) => `${c.label || c.dataset.label}: ${c.parsed[tipo === 'line' || tipo === 'bar' ? 'y' : '_']?.toLocaleString('es-AR') ?? c.formattedValue}` 
        } 
      }
    },
    scales: ['doughnut','pie'].includes(tipo) ? {} : {
      x: { 
        display: true,
        ticks: { color: TEMA_MUTED() },
        grid: { color: '#dfe6e9' }
      },
      y: { 
        beginAtZero: true, 
        ticks: { 
          color: TEMA_MUTED(),
          callback: v => v.toLocaleString('es-AR') 
        },
        grid: { color: '#dfe6e9' }
      }
    },
    indexAxis: horizontal ? 'y' : 'x'
  };
  charts[id] = new Chart(ctx, { type: tipo, data: data, options: options });
}

window.exportarExcelDashboard = async function() {
  if (!libreriaLista('ExcelJS')) return;
  try {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Datos de Ventas');

  // Agregar datos
  sheet.columns = [
    { header: 'Código', key: 'codigo', width: 15 },
    { header: 'Descripción', key: 'descripcion', width: 30 },
    { header: 'Litros/Unidad', key: 'descAdicional', width: 15 },
    { header: 'Cantidad', key: 'cantidad', width: 10 },
    { header: 'Litros Totales', key: 'litros', width: 15 },
    { header: 'Total ($)', key: 'total', width: 15 },
    { header: 'Cliente', key: 'cliente', width: 25 },
    { header: 'Clasificación', key: 'clasificacion', width: 20 },
    { header: 'Fecha', key: 'fecha', width: 15 },
    { header: 'Tipo', key: 'tipo', width: 10 }
  ];

  sheet.addRows(datosFiltrados);

  // Configurar estilos básicos
  sheet.getRow(1).font = { bold: true };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFf1c40f' } };

    const blob = await ExcelNativo.generar(workbook, {
      graficos: [
        {
          hoja: 'Gráficos', celda: 'B2', tipo: 'bar', titulo: 'Litros por Clasificación',
          categorias: agrupar(datosFiltrados, 'clasificacion', 'litros').labels,
          series: [{ nombre: 'Litros', datos: agrupar(datosFiltrados, 'clasificacion', 'litros').values, color: 'F1C40F' }]
        },
        {
          hoja: 'Gráficos', celda: 'B22', tipo: 'pie', titulo: 'Ventas ($) por Clasificación',
          categorias: agrupar(datosFiltrados, 'clasificacion', 'total').labels,
          series: [{ nombre: 'Ventas ($)', datos: agrupar(datosFiltrados, 'clasificacion', 'total').values }]
        },
        {
          hoja: 'Gráficos', celda: 'B42', tipo: 'bar', titulo: 'Top 10 Clientes por Litros',
          categorias: agrupar(datosFiltrados, 'cliente', 'litros', 10).labels.map(l => l.substring(0, 25)),
          series: [{ nombre: 'Litros', datos: agrupar(datosFiltrados, 'cliente', 'litros', 10).values, color: 'E6B80F' }]
        },
        {
          hoja: 'Gráficos', celda: 'B62', tipo: 'line', titulo: 'Evolución de Ventas por Fecha',
          categorias: agrupar(datosFiltrados, 'fecha', 'total').labels,
          series: [{ nombre: 'Ventas ($)', datos: agrupar(datosFiltrados, 'fecha', 'total').values, color: '2D3436' }]
        },
        {
          hoja: 'Gráficos', celda: 'B82', tipo: 'bar', titulo: 'Top 10 Productos por Litros',
          categorias: agrupar(datosFiltrados, 'descripcion', 'litros', 10).labels.map(l => l.substring(0, 30)),
          series: [{ nombre: 'Litros', datos: agrupar(datosFiltrados, 'descripcion', 'litros', 10).values, color: '0984E3' }]
        },
        {
          hoja: 'Gráficos', celda: 'B102', tipo: 'pie', titulo: 'Facturación por Tipo de Comprobante',
          categorias: agrupar(datosFiltrados, 'tipo', 'total').labels,
          series: [{ nombre: 'Total ($)', datos: agrupar(datosFiltrados, 'tipo', 'total').values }]
        }
      ],
      pivotes: [
        {
          celda: 'A3', nombre: 'TD_Facturacion_Cliente', hojaDatos: 'Datos de Ventas',
          encabezados: sheet.columns.map(c => c.header), claves: sheet.columns.map(c => c.key),
          registros: datosFiltrados, campoFila: 'Cliente',
          valores: [{ header: 'Total ($)', clave: 'total', func: 'sum' }, { header: 'Litros Totales', clave: 'litros', func: 'sum' }]
        },
        {
          celda: 'F3', nombre: 'TD_Litros_Clasificacion', hojaDatos: 'Datos de Ventas',
          encabezados: sheet.columns.map(c => c.header), claves: sheet.columns.map(c => c.key),
          registros: datosFiltrados, campoFila: 'Clasificación',
          valores: [{ header: 'Cantidad', clave: 'cantidad', func: 'sum' }, { header: 'Litros Totales', clave: 'litros', func: 'sum' }]
        }
      ],
      indicadores: (() => {
        const sum = (k) => datosFiltrados.reduce((a, r) => a + (r[k] || 0), 0);
        const totalVentas = sum('total');
        const fechas = datosFiltrados.map(r => r.fecha).filter(Boolean).sort();
        return [
          { k: 'Ventas totales ($)', v: Math.round(totalVentas * 100) / 100 },
          { k: 'Litros totales', v: Math.round(sum('litros') * 100) / 100 },
          { k: 'Unidades vendidas', v: Math.round(sum('cantidad') * 100) / 100 },
          { k: 'Registros', v: datosFiltrados.length },
          { k: 'Ticket promedio ($)', v: datosFiltrados.length ? Math.round(totalVentas / datosFiltrados.length * 100) / 100 : 0 },
          { k: 'Clientes únicos', v: new Set(datosFiltrados.map(r => r.cliente)).size },
          { k: 'Productos únicos', v: new Set(datosFiltrados.map(r => r.codigo)).size },
          { k: 'Período', v: fechas.length ? (fechas[0] + ' a ' + fechas[fechas.length - 1]) : '-' }
        ];
      })()
    });
    descargarBlob(blob, 'Ventas_Dashboard.xlsx');
  } catch (err) {
    console.error('Error al exportar Excel:', err);
    alert('❌ Error al exportar a Excel: ' + (err && err.message ? err.message : 'desconocido'));
  }
};

window.exportarPDF = function() {
  if (!libreriaLista('html2pdf')) return;
  const element = document.createElement('div');
  
  // Clonar KPIs
  const kpis = document.getElementById('kpiSection').cloneNode(true);
  kpis.style.display = 'grid';
  element.appendChild(kpis);
  
  // Clonar Gráficos (necesitamos las imágenes ya que los canvas no se clonan bien con HTML2PDF sin configuración extra)
  const chartsGrid = document.createElement('div');
  chartsGrid.style.display = 'grid';
  chartsGrid.style.gridTemplateColumns = 'repeat(2, 1fr)';
  chartsGrid.style.gap = '20px';
  chartsGrid.style.marginTop = '20px';
  
  const chartIds = ['chartClasificacion', 'chartVentas', 'chartClientes', 'chartFechas', 'chartProductos', 'chartTipos'];
  chartIds.forEach(id => {
    const canvas = document.getElementById(id);
    if (canvas) {
      const img = document.createElement('img');
      img.src = canvas.toDataURL('image/png');
      img.style.width = '100%';
      chartsGrid.appendChild(img);
    }
  });
  element.appendChild(chartsGrid);
  
  const opt = {
    margin: 10,
    filename: 'Reporte_Ventas.pdf',
    image: { type: 'jpeg', quality: 0.98 },
    html2canvas: { scale: 2 },
    jsPDF: { unit: 'mm', format: 'a4', orientation: 'landscape' }
  };
  
  html2pdf().set(opt).from(element).save();
};
// Re-render al cambiar el tema claro/oscuro
window.addEventListener('tema-cambiado', () => { if (typeof actualizarTodo === 'function') actualizarTodo(); });
