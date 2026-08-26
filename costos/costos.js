// ============================================
// ANÁLISIS DE COSTOS Y RENTABILIDAD
// ============================================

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

let datosVentas = [];
let datosCostos = {};
let datosCombinados = [];
let charts = {};

const IDS_SECCIONES = ['kpiSection', 'chartsSection', 'tableCard'];

function mostrarSecciones() {
  IDS_SECCIONES.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.remove('hidden');
  });
}

// Cargar archivos
const ventasInput = document.getElementById('ventasFile');
const costosInput = document.getElementById('costosFile');

if (ventasInput) {
  ventasInput.addEventListener('change', (e) => cargarArchivoVentas(e));
  setupDragAndDrop(ventasInput, (e) => cargarArchivoVentas({ target: ventasInput }));
}
if (costosInput) {
  costosInput.addEventListener('change', (e) => cargarArchivoCostos(e));
  setupDragAndDrop(costosInput, (e) => cargarArchivoCostos({ target: costosInput }));
}

// F1: ofrecer recuperar lo cargado en una sesión anterior
if (window.Persistencia) {
  Persistencia.ofrecerRestauracion({
    clave: 'costos',
    descripcion: g => {
      const nv = g.v ? g.v.length : 0;
      const nc = g.c ? Object.keys(g.c).length : 0;
      return nv.toLocaleString('es-AR') + ' registros de ventas' +
        (nc ? ' · ' + nc.toLocaleString('es-AR') + ' costos cargados' : '');
    },
    alRestaurar: guardado => {
      datosVentas = guardado.v || [];
      datosCostos = guardado.c || {};
      currentPage = 1;
      procesarDatos();
      showStatus('✅ Datos restaurados de tu sesión anterior.', 'success');
    },
    alVaciar: () => {
      datosVentas = []; datosCostos = {}; datosCombinados = [];
      showStatus('Listo. Cargá tus archivos para empezar.', 'info');
    }
  });
}

function setupDragAndDrop(inputElement, callback) {
  const uploadBox = inputElement.closest('.upload-box');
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
        inputElement.files = e.dataTransfer.files;
        callback(e);
      }
    });
  }
}

function cargarArchivoVentas(e) {
  const file = e.target.files[0];
  if (!file) return;
  if (!libreriaLista('XLSX')) return;
  
  mostrarSecciones();
  window.skeleton(true, IDS_SECCIONES);
  const reader = new FileReader();
  reader.onload = function(evt) {
    try {
      const data = new Uint8Array(evt.target.result);
      const workbook = XLSX.read(data, { type: 'array', cellDates: true });
      // Elegir la hoja que parezca un reporte de ventas (importes + fecha)
      let mejor = null, mejorScore = -1;
      for (const nombre of workbook.SheetNames) {
        const aoa = XLSX.utils.sheet_to_json(workbook.Sheets[nombre], { header: 1, defval: '' });
        if (!aoa.length) continue;
        const heads = aoa[0].map(h => normTxt(h));
        if (heads.every(h => h === '')) continue;
        let s = 0;
        if (heads.some(h => (h.includes('total') || h.includes('facturación') || h.includes('facturacion')) && !h.includes('costo'))) s += 2;
        if (heads.some(h => h.includes('fecha'))) s++;
        if (heads.some(h => h.includes('cliente') || h.includes('razon'))) s++;
        if (heads.some(h => h.includes('cantidad'))) s++;
        if (s > mejorScore) { mejorScore = s; mejor = nombre; }
      }
      const sheet = workbook.Sheets[mejor || workbook.SheetNames[0]];
      const json = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      // filaVenta (comun.js): mapeo universal a campos canónicos
      datosVentas = json.map(window.filaVenta).filter(r => r.codigo || r.descripcion);
      
      const utiles = datosVentas.filter(r => r.total !== 0 || r.cantidad !== 0);
      if (!utiles.length) {
        datosVentas = [];
        const cols = json.length ? Object.keys(json[0]).slice(0, 8).join(', ') : '(sin filas)';
        showStatus('❌ El archivo no parece un reporte de ventas (todo en cero). Columnas detectadas: ' + escapeHTML(cols), 'error');
        return;
      }
      // F1: guardar para poder restaurar si se recarga la página
      if (window.Persistencia) Persistencia.guardar('costos', { v: datosVentas, c: datosCostos });
      showStatus('✅ Archivo de ventas cargado: ' + datosVentas.length + ' registros', 'success');
      verificarArchivosCargados();
    } catch (err) {
      showStatus('❌ Error al cargar ventas: ' + escapeHTML(err.message), 'error');
    } finally {
      window.skeleton(false, IDS_SECCIONES);
    }
  };
  reader.readAsArrayBuffer(file);
}

function cargarArchivoCostos(e) {
  const file = e.target.files[0];
  if (!file) return;
  if (!libreriaLista('XLSX')) return;
  
  mostrarSecciones();
  window.skeleton(true, IDS_SECCIONES);
  const reader = new FileReader();
  reader.onload = function(evt) {
    try {
      const data = new Uint8Array(evt.target.result);
      const workbook = XLSX.read(data, { type: 'array', cellDates: true });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const costosRaw = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      
      // Diccionario de costos por código.
      // Prioridad: última compra -> reposición -> standard (Tango),
      // más 'Precio Costo Unit.' de los Excel que este portal exporta.
      datosCostos = {};
      costosRaw.forEach(row => {
        const codigo = String(colDeSmart(row,
          ['Código de artículo', 'Cód. Artículo', 'Cod. Artículo', 'Código'], [])).trim();
        const precioCosto =
          parseNumeroAR(colDeSmart(row,
            ['Importe moneda corriente última compra', 'Precio Costo Unit.', 'Importe reposición', 'Importe moneda corriente costo standard', 'Costo standard'], 
            ['precio venta'])) ||
          0;
        if (codigo && precioCosto > 0) {
          datosCostos[codigo] = precioCosto;
        }
      });
      
      if (!Object.keys(datosCostos).length) {
        showStatus('⚠️ No se encontraron costos en el archivo (se buscan "Importe reposición", "Costo standard" o "Precio Costo Unit."). Las ganancias quedarán en 0.', 'info');
        return;
      }
      // F1: guardar para poder restaurar si se recarga la página
      if (window.Persistencia) Persistencia.guardar('costos', { v: datosVentas, c: datosCostos });
      showStatus('✅ Archivo de costos cargado: ' + Object.keys(datosCostos).length + ' productos', 'success');
      verificarArchivosCargados();
    } catch (err) {
      showStatus('❌ Error al cargar costos: ' + escapeHTML(err.message), 'error');
    } finally {
      window.skeleton(false, IDS_SECCIONES);
    }
  };
  reader.readAsArrayBuffer(file);
}

function verificarArchivosCargados() {
  // Procesar con lo que haya: si falta el archivo de costos se analiza
  // igual avisando que ganancia/margen quedan en cero.
  if (datosVentas.length > 0) {
    if (!Object.keys(datosCostos).length) {
      showStatus('⚠️ Ventas cargadas sin archivo de costos: ganancia y margen quedan en 0. Subí también el reporte de costos para el análisis completo.', 'info');
    }
    procesarDatos();
  }
}

function procesarDatos() {
  // datosVentas ya está en campos canónicos (ver cargarArchivoVentas)
  datosCombinados = datosVentas.map(venta => {
    const codigo = venta.codigo;
    const cantidad = venta.cantidad;
    const totalVenta = venta.total;
    const precioVentaUnit = cantidad > 0 ? totalVenta / cantidad : 0;
    
    const precioCostoUnit = datosCostos[codigo] || 0;
    const totalCosto = cantidad * precioCostoUnit;
    const ganancia = totalVenta - totalCosto;
    const margen = totalVenta > 0 ? (ganancia / totalVenta) * 100 : 0;
    
    return {
      codigo: codigo,
      descripcion: venta.descripcion,
      clasificacion: venta.clasificacion,
      cantidad: cantidad,
      precioVentaUnit: precioVentaUnit,
      precioCostoUnit: precioCostoUnit,
      totalVenta: totalVenta,
      totalCosto: totalCosto,
      ganancia: ganancia,
      margen: margen,
      cliente: venta.cliente,
      fecha: venta.fecha
    };
  });
  
  cargarFiltros();
  actualizarTodo();
  ['kpiSection', 'filtersCard', 'chartsSection', 'tableCard'].forEach(id => {
    document.getElementById(id)?.classList.remove('hidden');
  });
}

function showStatus(msg, type) {
  const el = document.getElementById('statusMsg');
  el.innerHTML = `<div class="status-msg status-${type}">${msg}</div>`;
}

function cargarFiltros() {
  // llenarSelect (comun.js): opciones seguras por DOM, value crudo para comparar
  llenarSelect(document.getElementById('filterClasificacion'), datosCombinados.map(d => d.clasificacion), 'Todas');
  llenarSelect(document.getElementById('filterCliente'), datosCombinados.map(d => d.cliente), 'Todos');
  
  vincularFiltrosUnaVez(
    ['filterClasificacion', 'filterCliente', 'filterMargenMin', 'filterFechaDesde', 'filterFechaHasta', 'filterBusqueda'],
    aplicarFiltros
  );
}

function filtrarDatos() {
  const clasificacion = document.getElementById('filterClasificacion')?.value;
  const cliente = document.getElementById('filterCliente')?.value;
  const margenMin = parseFloat(document.getElementById('filterMargenMin')?.value) || 0;
  const fechaDesde = document.getElementById('filterFechaDesde')?.value;
  const fechaHasta = document.getElementById('filterFechaHasta')?.value;
  const busqueda = document.getElementById('filterBusqueda')?.value.toLowerCase();
  
  return datosCombinados.filter(d => {
    if (clasificacion && d.clasificacion !== clasificacion) return false;
    if (cliente && d.cliente !== cliente) return false;
    if (margenMin && d.margen < margenMin) return false;
    if (fechaDesde && d.fecha < fechaDesde) return false;
    if (fechaHasta && d.fecha > fechaHasta) return false;
    if (busqueda && !d.descripcion.toLowerCase().includes(busqueda)) return false;
    return true;
  });
}

// Cache del último conjunto filtrado: changePage no repite la lógica de filtros
let filtradosActuales = [];

function aplicarFiltros() {
  filtradosActuales = filtrarDatos();
  
  currentPage = 1;
  actualizarKPIs(filtradosActuales);
  actualizarTabla(filtradosActuales);
  actualizarGraficos(filtradosActuales);
}

function resetFiltros() {
  ['filterClasificacion', 'filterCliente', 'filterMargenMin', 'filterFechaDesde', 'filterFechaHasta', 'filterBusqueda'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  currentPage = 1;
  filtradosActuales = [...datosCombinados];
  actualizarKPIs(filtradosActuales);
  actualizarTabla(filtradosActuales);
  actualizarGraficos(filtradosActuales);
}

function actualizarTodo() {
  filtradosActuales = [...datosCombinados];
  actualizarKPIs(filtradosActuales);
  actualizarTabla(filtradosActuales);
  actualizarGraficos(filtradosActuales);
}

function actualizarKPIs(datos) {
  const totalVentas = datos.reduce((sum, d) => sum + d.totalVenta, 0);
  const totalCostos = datos.reduce((sum, d) => sum + d.totalCosto, 0);
  const gananciaBruta = totalVentas - totalCostos;
  const margenPromedio = totalVentas > 0 ? (gananciaBruta / totalVentas) * 100 : 0;
  
  document.getElementById('kpiVentas').textContent = '$' + totalVentas.toLocaleString('es-AR', {maximumFractionDigits: 2});
  document.getElementById('kpiCostos').textContent = '$' + totalCostos.toLocaleString('es-AR', {maximumFractionDigits: 2});
  document.getElementById('kpiGanancia').textContent = '$' + gananciaBruta.toLocaleString('es-AR', {maximumFractionDigits: 2});
  document.getElementById('kpiMargen').textContent = margenPromedio.toFixed(2) + '%';
  
  // Color del margen
  const kpiGanancia = document.getElementById('kpiGanancia').parentElement;
  if (gananciaBruta > 0) {
    kpiGanancia.classList.add('success');
    kpiGanancia.classList.remove('danger');
  } else {
    kpiGanancia.classList.add('danger');
    kpiGanancia.classList.remove('success');
  }
}

let currentPage = 1;
const itemsPerPage = (window.MA_Prefs && MA_Prefs.get('filasPorPagina')) || 100;

// Columnas de la tabla, alineadas con los <th> del HTML (para búsqueda/orden)
const CAMPOS_TABLA_COSTOS = [
  { campo: 'codigo' },
  { campo: 'descripcion' },
  { campo: 'clasificacion' },
  { campo: 'cantidad' },
  { campo: 'precioVentaUnit' },
  { campo: 'precioCostoUnit' },
  { campo: 'totalVenta' },
  { campo: 'totalCosto' },
  { campo: 'ganancia' },
  { campo: 'margen' },
  { campo: 'cliente' },
  { campo: 'fecha' }
];

function actualizarTabla(datos) {
  const tbody = document.getElementById('tbodyCostos');
  if (!tbody) return;

  // Tabla Pro: buscador + orden por columna (convive con la paginación)
  let visibles = datos;
  if (window.TablaPro) {
    const tablaEl = tbody.closest('table');
    if (tablaEl) {
      TablaPro.controles('costos', tablaEl, CAMPOS_TABLA_COSTOS, () => {
        currentPage = 1;
        actualizarTabla(filtradosActuales.length ? filtradosActuales : datosCombinados);
      });
    }
    visibles = TablaPro.filtrar('costos', datos, CAMPOS_TABLA_COSTOS);
  }

  const totalPages = Math.ceil(visibles.length / itemsPerPage);
  if (currentPage > totalPages && totalPages > 0) currentPage = totalPages;
  if (currentPage < 1) currentPage = 1;
  
  const startIndex = (currentPage - 1) * itemsPerPage;
  const pageData = visibles.slice(startIndex, startIndex + itemsPerPage);
  
  const fragment = document.createDocumentFragment();
  
  pageData.forEach(d => {
    let margenClass = 'margen-positivo';
    if (d.margen < 0) margenClass = 'margen-negativo';
    else if (d.margen < 20) margenClass = 'margen-alerta';
    
    const tr = document.createElement('tr');
    tr.innerHTML = `
        <td>${escapeHTML(d.codigo)}</td>
        <td>${escapeHTML(d.descripcion)}</td>
        <td>${escapeHTML(d.clasificacion)}</td>
        <td>${d.cantidad.toLocaleString('es-AR')}</td>
        <td>$${d.precioVentaUnit.toLocaleString('es-AR', {maximumFractionDigits: 2})}</td>
        <td>$${d.precioCostoUnit.toLocaleString('es-AR', {maximumFractionDigits: 2})}</td>
        <td class="total-ventas-cell">$${d.totalVenta.toLocaleString('es-AR', {maximumFractionDigits: 2})}</td>
        <td class="total-costos-cell">$${d.totalCosto.toLocaleString('es-AR', {maximumFractionDigits: 2})}</td>
        <td class="ganancia-cell ${d.ganancia >= 0 ? 'margen-positivo' : 'margen-negativo'}">$${d.ganancia.toLocaleString('es-AR', {maximumFractionDigits: 2})}</td>
        <td class="${margenClass}">${d.margen.toFixed(2)}%</td>
        <td>${escapeHTML(d.cliente)}</td>
        <td>${d.fecha}</td>
    `;
    fragment.appendChild(tr);
  });
  
  tbody.innerHTML = '';
  tbody.appendChild(fragment);
  
  renderPagination(totalPages, tbody, visibles.length);
}

function renderPagination(totalPages, tbody, totalItems) {
  let paginationContainer = document.getElementById('paginationContainer');
  if (!paginationContainer) {
    paginationContainer = document.createElement('div');
    paginationContainer.id = 'paginationContainer';
    paginationContainer.style = 'display: flex; justify-content: space-between; align-items: center; margin-top: 15px; padding: 10px; background: #f8f9fa; border-radius: 8px;';
    tbody.parentElement.parentElement.appendChild(paginationContainer);
  }
  
  paginationContainer.innerHTML = `
    <div style="font-size: 0.9rem; color: #636e72;">
      Mostrando ${totalItems === 0 ? 0 : ((currentPage - 1) * itemsPerPage) + 1} a ${Math.min(currentPage * itemsPerPage, totalItems)} de ${totalItems} registros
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
  // Usa el último conjunto filtrado (sin repetir la lógica de filtros)
  actualizarTabla(filtradosActuales.length ? filtradosActuales : datosCombinados);
};

// escapeHTML y utilidades ahora viven en ../js/comun.js

function actualizarGraficos(datos) {
  // Margen por clasificación
  const margenPorClas = calcularPromedioPorGrupo(datos, 'clasificacion', 'margen');
  renderChart('chartMargenClas', 'bar', {
    labels: margenPorClas.labels,
    datasets: [{
      label: 'Margen %',
      data: margenPorClas.values,
      backgroundColor: margenPorClas.values.map(v => v >= 0 ? '#00b894' : '#d63031')
    }]
  });
  
  // Ventas vs Costos
  const totalVentas = datos.reduce((s, d) => s + d.totalVenta, 0);
  const totalCostos = datos.reduce((s, d) => s + d.totalCosto, 0);
  renderChart('chartVentasCostos', 'doughnut', {
    labels: ['Ventas', 'Costos'],
    datasets: [{
      data: [totalVentas, totalCostos],
      backgroundColor: ['#f1c40f', TEMA_MUTED()]
    }]
  });
  
  // Top 10 productos más rentables
  const topRentables = datos
    .filter(d => d.ganancia > 0)
    .sort((a, b) => b.ganancia - a.ganancia)
    .slice(0, 10);
  renderChart('chartTopRentables', 'bar', {
    labels: topRentables.map(d => d.descripcion.substring(0, 30)),
    datasets: [{
      label: 'Ganancia ($)',
      data: topRentables.map(d => d.ganancia),
      backgroundColor: '#f1c40f'
    }]
  }, true);
  
  // Distribución de márgenes
  const rangosMargen = {
    'Negativo': datos.filter(d => d.margen < 0).length,
    '0-20%': datos.filter(d => d.margen >= 0 && d.margen < 20).length,
    '20-40%': datos.filter(d => d.margen >= 20 && d.margen < 40).length,
    '40-60%': datos.filter(d => d.margen >= 40 && d.margen < 60).length,
    '+60%': datos.filter(d => d.margen >= 60).length
  };
  renderChart('chartDistribucionMargen', 'pie', {
    labels: Object.keys(rangosMargen),
    datasets: [{
      data: Object.values(rangosMargen),
      backgroundColor: ['#d63031', '#fdcb6e', '#f1c40f', '#00b894', '#00cec9']
    }]
  });
}

function calcularPromedioPorGrupo(datos, campo, valorCampo) {
  const grupos = {};
  datos.forEach(d => {
    const key = d[campo] || 'Sin dato';
    if (!grupos[key]) grupos[key] = { suma: 0, count: 0 };
    grupos[key].suma += d[valorCampo];
    grupos[key].count++;
  });
  
  const result = Object.entries(grupos)
    .map(([label, data]) => ({ label, value: data.suma / data.count }))
    .sort((a, b) => b.value - a.value);
  
  return {
    labels: result.map(r => r.label),
    values: result.map(r => r.value)
  };
}

function renderChart(id, type, data, horizontal = false) {
  if (charts[id]) charts[id].destroy();
  
  const ctx = document.getElementById(id).getContext('2d');
  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: ['doughnut', 'pie'].includes(type),
        position: 'right',
        labels: { color: TEMA_TXT(), font: { weight: '600' } }
      },
      tooltip: {
        backgroundColor: TEMA_TXT(),
        titleColor: '#f1c40f',
        bodyColor: '#ffffff',
        borderColor: '#f1c40f',
        borderWidth: 2
      }
    },
    scales: ['doughnut', 'pie'].includes(type) ? {} : {
      x: { display: true, ticks: { color: TEMA_MUTED() }, grid: { color: '#dfe6e9' } },
      y: { beginAtZero: true, ticks: { color: TEMA_MUTED() }, grid: { color: '#dfe6e9' } }
    },
    indexAxis: horizontal ? 'y' : 'x'
  };
  
  charts[id] = new Chart(ctx, { type: type, data: data, options: options });
}

window.exportarExcelDashboard = async function() {
  if (!libreriaLista('ExcelJS')) return;
  if (!datosCombinados.length) {
    alert('No hay datos para exportar. Subí primero los archivos de ventas y costos.');
    return;
  }
  try {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Análisis Costos');

  sheet.columns = [
    { header: 'Código', key: 'codigo', width: 15 },
    { header: 'Producto', key: 'descripcion', width: 30 },
    { header: 'Clasificación', key: 'clasificacion', width: 20 },
    { header: 'Cantidad', key: 'cantidad', width: 10 },
    { header: 'Precio Venta Unit.', key: 'precioVentaUnit', width: 15 },
    { header: 'Precio Costo Unit.', key: 'precioCostoUnit', width: 15 },
    { header: 'Total Ventas', key: 'totalVenta', width: 15 },
    { header: 'Total Costos', key: 'totalCosto', width: 15 },
    { header: 'Ganancia', key: 'ganancia', width: 15 },
    { header: 'Margen %', key: 'margen', width: 10 },
    { header: 'Cliente', key: 'cliente', width: 25 },
    { header: 'Fecha', key: 'fecha', width: 15 }
  ];

  sheet.addRows(datosCombinados);
  sheet.getRow(1).font = { bold: true };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF00b894' } };

    const gClas = agruparSuma(datosCombinados, 'clasificacion');
    const topRent = agruparSuma(datosCombinados, 'descripcion', 'ganancia', 10);

    const blob = await ExcelNativo.generar(workbook, {
      graficos: [
        {
          hoja: 'Gráficos', celda: 'B2', tipo: 'bar', titulo: 'Ventas vs Costos por Clasificación',
          categorias: gClas.labels,
          series: [
            { nombre: 'Total Ventas', datos: gClas.ventas, color: '0984E3' },
            { nombre: 'Total Costos', datos: gClas.costos, color: 'D63031' }
          ]
        },
        {
          hoja: 'Gráficos', celda: 'B22', tipo: 'bar', titulo: 'Ganancia por Clasificación',
          categorias: gClas.labels,
          series: [{ nombre: 'Ganancia ($)', datos: gClas.ganancias, color: '00B894' }]
        },
        {
          hoja: 'Gráficos', celda: 'B42', tipo: 'bar', titulo: 'Top 10 Productos más Rentables',
          categorias: topRent.labels.map(l => l.substring(0, 30)),
          series: [{ nombre: 'Ganancia ($)', datos: topRent.values, color: 'F1C40F' }]
        },
        {
          hoja: 'Gráficos', celda: 'B62', tipo: 'pie', titulo: 'Distribución de Ventas por Clasificación',
          categorias: gClas.labels,
          series: [{ nombre: 'Total Ventas', datos: gClas.ventas }]
        }
      ],
      pivotes: [
        {
          celda: 'A3', nombre: 'TD_Rentabilidad_Clasificacion', hojaDatos: 'Análisis Costos',
          encabezados: sheet.columns.map(c => c.header), claves: sheet.columns.map(c => c.key),
          registros: datosCombinados, campoFila: 'Clasificación',
          valores: [
            { header: 'Total Ventas', clave: 'totalVenta', func: 'sum' },
            { header: 'Total Costos', clave: 'totalCosto', func: 'sum' },
            { header: 'Ganancia', clave: 'ganancia', func: 'sum' }
          ]
        },
        {
          celda: 'F3', nombre: 'TD_Ventas_Cliente_Costos', hojaDatos: 'Análisis Costos',
          encabezados: sheet.columns.map(c => c.header), claves: sheet.columns.map(c => c.key),
          registros: datosCombinados, campoFila: 'Cliente',
          valores: [{ header: 'Total Ventas', clave: 'totalVenta', func: 'sum' }]
        }
      ],
      indicadores: (() => {
        const sum = (k) => datosCombinados.reduce((a, r) => a + (r[k] || 0), 0);
        const ventas = sum('totalVenta');
        const ganancia = sum('ganancia');
        const fechas = datosCombinados.map(r => r.fecha).filter(Boolean).sort();
        return [
          { k: 'Ventas totales ($)', v: Math.round(ventas * 100) / 100 },
          { k: 'Costos totales ($)', v: Math.round(sum('totalCosto') * 100) / 100 },
          { k: 'Ganancia ($)', v: Math.round(ganancia * 100) / 100 },
          { k: 'Margen (%)', v: ventas > 0 ? Math.round(ganancia / ventas * 1000) / 10 : 0 },
          { k: 'Registros', v: datosCombinados.length },
          { k: 'Productos únicos', v: new Set(datosCombinados.map(r => r.codigo)).size },
          { k: 'Clientes únicos', v: new Set(datosCombinados.map(r => r.cliente)).size },
          { k: 'Período', v: fechas.length ? (fechas[0] + ' a ' + fechas[fechas.length - 1]) : '-' }
        ];
      })()
    });
    descargarBlob(blob, 'Costos_Dashboard.xlsx');
  } catch (err) {
    console.error('Error al exportar Excel:', err);
    alert('❌ Error al exportar a Excel: ' + (err && err.message ? err.message : 'desconocido'));
  }
};

// Agrega por un campo y suma ventas/costos/ganancia (para los gráficos nativos)
function agruparSuma(datos, campo, campoValor, topN) {
  const map = {};
  datos.forEach(d => {
    const k = d[campo] || 'Sin dato';
    if (!map[k]) map[k] = { ventas: 0, costos: 0, ganancias: 0, valor: 0 };
    map[k].ventas += d.totalVenta || 0;
    map[k].costos += d.totalCosto || 0;
    map[k].ganancias += d.ganancia || 0;
    if (campoValor) map[k].valor += d[campoValor] || 0;
  });
  let entries = Object.entries(map).sort((a, b) =>
    (campoValor ? b[1].valor - a[1].valor : b[1].ventas - a[1].ventas));
  if (topN) entries = entries.slice(0, topN);
  return {
    labels: entries.map(e => e[0]),
    ventas: entries.map(e => e[1].ventas),
    costos: entries.map(e => e[1].costos),
    ganancias: entries.map(e => e[1].ganancias),
    values: entries.map(e => campoValor ? e[1].valor : e[1].ventas)
  };
}

// PDF ejecutivo: texto real seleccionable, 1 página (js/informe-pdf.js)
window.exportarPDF = function() {
  if (!datosCombinados.length) {
    alert('No hay datos para exportar. Subí primero los archivos de ventas y costos.');
    return;
  }
  const fmt = n => (n || 0).toLocaleString('es-AR', { maximumFractionDigits: 2 });
  const sum = k => datosCombinados.reduce((a, r) => a + (r[k] || 0), 0);
  const ventas = sum('totalVenta');
  const costos = sum('totalCosto');
  const ganancia = sum('ganancia');
  const margen = ventas > 0 ? (ganancia / ventas) * 100 : 0;
  const fechas = datosCombinados.map(r => r.fecha).filter(Boolean).sort();

  // hallazgos automáticos
  const hallazgos = [];
  hallazgos.push(`Margen promedio del período: ${margen.toFixed(1)}% ($${fmt(ganancia)} de ganancia sobre $${fmt(ventas)}).`);
  const gClas = agruparSuma(datosCombinados, 'clasificacion');
  if (gClas.labels.length) {
    const iMejor = gClas.ganancias.indexOf(Math.max(...gClas.ganancias));
    hallazgos.push(`La clasificación más rentable es "${gClas.labels[iMejor]}" con $${fmt(gClas.ganancias[iMejor])} de ganancia.`);
  }
  const sinCosto = datosCombinados.filter(d => !d.precioCostoUnit).length;
  if (sinCosto) {
    hallazgos.push(`⚠ ${sinCosto.toLocaleString('es-AR')} registro(s) sin costo cargado — sus márgenes están inflados.`);
  }
  const perdidas = datosCombinados.filter(d => d.ganancia < 0);
  if (perdidas.length) {
    const montoPerdida = perdidas.reduce((a, d) => a + d.ganancia, 0);
    hallazgos.push(`${perdidas.length.toLocaleString('es-AR')} venta(s) con pérdida total de $${fmt(Math.abs(montoPerdida))}.`);
  }

  // Top 5 productos más rentables
  const porProd = {};
  datosCombinados.forEach(d => {
    if (!porProd[d.descripcion]) porProd[d.descripcion] = { gan: 0 };
    porProd[d.descripcion].gan += d.ganancia;
  });
  const top = Object.entries(porProd).sort((a, b) => b[1].gan - a[1].gan).slice(0, 5);

  InformePDF.generar({
    archivo: 'Costos_Ejecutivo.pdf',
    titulo: 'Rentabilidad · Informe ejecutivo',
    subtitulo: 'Ventas vs costos',
    datosHasta: fechas.length ? fechas[fechas.length - 1] : '',
    kpis: [
      { label: 'Ventas', valor: '$' + fmt(ventas) },
      { label: 'Costos', valor: '$' + fmt(costos) },
      { label: 'Ganancia', valor: '$' + fmt(ganancia) },
      { label: 'Margen', valor: margen.toFixed(1) + '%' },
      { label: 'Productos únicos', valor: String(new Set(datosCombinados.map(r => r.codigo)).size) },
      { label: 'Registros', valor: String(datosCombinados.length) }
    ],
    hallazgos,
    tabla: {
      titulo: 'Top 5 productos más rentables',
      columnas: ['Producto', 'Ganancia'],
      filas: top.map(t => [t[0], '$' + fmt(t[1].gan)])
    }
  }).catch(err => {
    console.error(err);
    alert('No se pudo generar el PDF: ' + err.message);
  });
};
// Re-render al cambiar el tema claro/oscuro
window.addEventListener('tema-cambiado', () => { if (typeof actualizarTodo === 'function') actualizarTodo(); });
