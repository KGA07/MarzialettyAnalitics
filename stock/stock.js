// ============================================
// ANÁLISIS DE STOCK - VERSIÓN CORREGIDA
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

let datosStock = [];
let datosFiltrados = [];
let charts = {};
let tipoArchivo = 'sin-ventas'; // 'sin-ventas' o 'con-ventas'

// Inicializar cuando el DOM esté listo
document.addEventListener('DOMContentLoaded', () => {
  initUploadTabs();
  
  const fileInput = document.getElementById('stockFile');
  const uploadBox = fileInput?.closest('.upload-box');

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

  // F1: ofrecer recuperar lo cargado en una sesión anterior
  if (window.Persistencia) {
    Persistencia.ofrecerRestauracion({
      clave: 'stock',
      descripcion: d => d.length.toLocaleString('es-AR') + ' movimientos de stock',
      alRestaurar: filas => {
        datosStock = filas;
        datosFiltrados = [...datosStock];
        cargarFiltros();
        currentPage = 1;
        mostrarSecciones();
        setTimeout(actualizarTodo, 50);
        showStatus('✅ Datos restaurados de tu sesión anterior.', 'success');
      },
      alVaciar: () => showStatus('Listo. Cargá un archivo de movimientos para empezar.', 'info')
    });
  }
});

// Inicializar tabs de tipo de archivo
function initUploadTabs() {
  const tabs = document.querySelectorAll('.upload-tab');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      tipoArchivo = tab.dataset.tab;
      const desc = document.getElementById('uploadDescription');
      if (desc) {
        desc.textContent = tipoArchivo === 'con-ventas' 
          ? 'Movimientos de stock (con ventas incluidas)'
          : 'Movimientos de stock (sin ventas)';
      }
    });
  });
}

// Función para extraer litros del nombre del producto
function extraerLitros(nombre) {
  if (!nombre) return 0;
  const n = nombre.toUpperCase();
  
  // Buscar patrones como "1L", "0.5L", "4L", "10L", "20L"
  const matchL = n.match(/(\d+(?:[.,]\d+)?)\s*L\b/);
  if (matchL) {
    return parseFloat(matchL[1].replace(',', '.'));
  }
  
  // Buscar patrones como "440cc", "120cc"
  const matchCC = n.match(/(\d+(?:[.,]\d+)?)\s*CC\b/);
  if (matchCC) {
    return parseFloat(matchCC[1].replace(',', '.')) / 1000; // Convertir cc a litros
  }
  
  // Buscar patrones como "1/2L" (medio litro)
  const matchFraccion = n.match(/(\d+)\s*\/\s*(\d+)\s*L\b/);
  if (matchFraccion) {
    return parseInt(matchFraccion[1]) / parseInt(matchFraccion[2]);
  }
  
  // Buscar patrones como "25Kg" (no es litros, pero registrar)
  const matchKg = n.match(/(\d+(?:[.,]\d+)?)\s*KG\b/);
  if (matchKg) {
    return 0; // Los kg no son litros
  }
  
  return 0;
}

// Función para clasificar productos por categoría
function clasificarProducto(nombre) {
  if (!nombre) return 'Sin categoría';
  const n = nombre.toUpperCase();
  
  if (n.includes('SINT') || n.includes('SINTETICO')) return 'Sintéticos';
  if (n.includes('LATEX') || n.includes('LAVABLE') || n.includes('EXTERIOR') || n.includes('INTERIOR')) return 'Látex';
  if (n.includes('AEROSOL')) return 'Aerosoles';
  if (n.includes('ESMALTE')) return 'Esmaltes';
  if (n.includes('BASE') || n.includes('IMPR')) return 'Bases';
  if (n.includes('THINNER') || n.includes('DILUY') || n.includes('AGION')) return 'Diluyentes';
  if (n.includes('TERSUAVE') || n.includes('TERSPORT')) return 'Tersuave';
  if (n.includes('DECOLUX') || n.includes('DECO')) return 'DecoLux';
  if (n.includes('MMB') || n.includes('MASILLA')) return 'Masillas';
  if (n.includes('CINTA')) return 'Cintas';
  if (n.includes('LIJA') || n.includes('HS')) return 'Lijas';
  if (n.includes('PINCEL')) return 'Pinceles';
  if (n.includes('AUTO') || n.includes('POLISH')) return 'Autopolish';
  if (n.includes('ENTONADOR')) return 'Entonadores';
  if (n.includes('TERPLAST') || n.includes('ROMAN')) return 'Terplast';
  if (n.includes('PROFESIONAL')) return 'Profesional';
  if (n.includes('FILM')) return 'Film';
  
  return 'Otros';
}

const IDS_SECCIONES = ['kpiSection', 'chartsSection', 'tableCard'];

function mostrarSecciones() {
  IDS_SECCIONES.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.remove('hidden');
  });
}

function handleFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  if (!libreriaLista('XLSX')) return;
  
  showStatus('<span class="loading"></span> Procesando archivo...', 'info');
  mostrarSecciones();
  window.skeleton(true, IDS_SECCIONES);
  
  const reader = new FileReader();
  reader.onload = function(evt) {
    try {
      const data = new Uint8Array(evt.target.result);
      const workbook = XLSX.read(data, { type: 'array', cellDates: true });
      // En planillas maestras la hoja de movimientos no es la primera
      const nombreHoja = workbook.SheetNames.find(n => n.toLowerCase().includes('mov')) || workbook.SheetNames[0];
      const sheet = workbook.Sheets[nombreHoja];
      const json = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      
      if (!json.length) {
        showStatus('❌ El archivo no contiene filas de datos.', 'error');
        return;
      }
      
      procesarDatos(json);
      showStatus(`✅ Archivo cargado: ${datosStock.length} movimientos procesados`, 'success');
    } catch (err) {
      console.error('Error:', err);
      showStatus('❌ Error al procesar: ' + escapeHTML(err.message), 'error');
    } finally {
      window.skeleton(false, IDS_SECCIONES);
    }
  };
  reader.readAsArrayBuffer(file);
}

// Parseo delegado a ../js/comun.js (una sola implementación para todo el portal)
function parseDate(fecha) {
  return parseFechaISO(fecha);
}

function parseNumber(val) {
  return parseNumeroAR(val);
}

function procesarDatos(json) {
  datosStock = json.map(row => {
    // colDe (comun.js): acepta headers de Tango y de los Excel que
    // este portal exporta, para poder re-subir un archivo descargado.
    const codigo = String(colDe(row, ['COD_ARTICU', 'COD_ARTIC', 'Cód. Artículo', 'Código'])).trim();
    const descripcion = String(colDe(row, ['DESCRIP', 'DES_ARTIC', 'Descripción']));
    const fechaSalAnt = parseDate(row['FEC_SALANT']);
    const saldoAnte = parseNumber(row['SALDO_ANTE']);
    const fechaMov = parseDate(colDe(row, ['FECHA_MOV', 'Fecha']));
    const tipoComp = String(colDe(row, ['T_COMP', 'Tipo Comp.'])).trim();
    const nroComp = String(colDe(row, ['N_COMP', 'Nro Comp.', 'Nro. comprobante', 'Nro. comp'])).trim();
    const deposito = String(colDe(row, ['NOM_DEPOSI', 'COD_DEPOSI', 'COD_DEP', 'Depósito'])).trim();
    const origen = String(colDe(row, ['ORIGEN', 'Origen'])).trim();
    const entrada = parseNumber(colDe(row, ['ENTRADA', 'Entrada']));
    const salida = parseNumber(colDe(row, ['SALIDA', 'Salida']));
    const saldo = parseNumber(colDe(row, ['SALDO', 'Saldo']));
    const um = String(row['UM'] || '');
    
    // Extraer litros y categoría del nombre del producto
    const litros = extraerLitros(descripcion);
    const categoria = clasificarProducto(descripcion);
    
    return {
      codigo,
      descripcion,
      fechaSalAnt,
      saldoAnte,
      fecha: fechaMov,
      tipoComp,
      nroComp,
      deposito,
      origen,
      entrada,
      salida,
      saldo,
      um,
      litros,
      categoria
    };
  }).filter(r => r.codigo && r.codigo !== 'COD_ARTIC');
  
  datosFiltrados = [...datosStock];
  cargarFiltros();
  
  // Mostrar secciones (con verificación de existencia)
  ['kpiSection', 'filtersCard', 'chartsSection', 'tableCard'].forEach(id => {
    document.getElementById(id)?.classList.remove('hidden');
  });

  // F1: guardar para poder restaurar si se recarga la página
  if (window.Persistencia) Persistencia.guardar('stock', datosStock);

  // Renderizar después de que el DOM esté visible
  setTimeout(() => {
    actualizarTodo();
  }, 100);
}

function showStatus(msg, type) {
  const el = document.getElementById('statusMsg');
  const colorClass = type === 'error' ? 'status-error' : type === 'success' ? 'status-success' : 'status-info';
  el.innerHTML = `<div class="status-msg ${colorClass}">${msg}</div>`;
}

function cargarFiltros() {
  llenarSelect(document.getElementById('filterDeposito'), datosStock.map(d => d.deposito), 'Todos');
  llenarSelect(document.getElementById('filterTipoComp'), datosStock.map(d => d.tipoComp), 'Todos');
  llenarSelect(document.getElementById('filterOrigen'), datosStock.map(d => d.origen), 'Todos');
  
  // Prefijo visual "Depósito X" sin alterar el value crudo usado en el filtro
  const selDep = document.getElementById('filterDeposito');
  if (selDep) {
    [...selDep.options].forEach(o => {
      if (o.value) o.textContent = 'Depósito ' + o.value;
    });
  }
  
  vincularFiltrosUnaVez(
    ['filterDeposito','filterTipoComp','filterOrigen','filterProducto','filterFechaDesde','filterFechaHasta'],
    aplicarFiltros
  );
}

function aplicarFiltros() {
  const deposito = document.getElementById('filterDeposito').value;
  const tipoComp = document.getElementById('filterTipoComp').value;
  const origen = document.getElementById('filterOrigen').value;
  const producto = document.getElementById('filterProducto').value.toLowerCase();
  const fechaDesde = document.getElementById('filterFechaDesde').value;
  const fechaHasta = document.getElementById('filterFechaHasta').value;
  
  datosFiltrados = datosStock.filter(d => {
    if (deposito && d.deposito !== deposito) return false;
    if (tipoComp && d.tipoComp !== tipoComp) return false;
    if (origen && d.origen !== origen) return false;
    if (producto && !d.descripcion.toLowerCase().includes(producto)) return false;
    if (fechaDesde && d.fecha < fechaDesde) return false;
    if (fechaHasta && d.fecha > fechaHasta) return false;
    return true;
  });
  
  currentPage = 1;
  actualizarTodo();
}

function resetFiltros() {
  ['filterDeposito','filterTipoComp','filterOrigen','filterProducto','filterFechaDesde','filterFechaHasta'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  datosFiltrados = [...datosStock];
  currentPage = 1;
  actualizarTodo();
}

function actualizarTodo() {
  actualizarKPIs();
  actualizarTabla();
  actualizarGraficos();
}

function actualizarKPIs() {
  const totalEntradas = datosFiltrados.reduce((sum, d) => sum + d.entrada, 0);
  const totalSalidas = datosFiltrados.reduce((sum, d) => sum + d.salida, 0);
  const depositosUnicos = new Set(datosFiltrados.map(d => d.deposito).filter(Boolean)).size;
  const totalLitros = datosFiltrados.reduce((sum, d) => sum + (d.litros * d.entrada), 0);
  
  document.getElementById('kpiMovimientos').textContent = datosFiltrados.length.toLocaleString('es-AR');
  document.getElementById('kpiEntradas').textContent = totalEntradas.toLocaleString('es-AR', {maximumFractionDigits: 2});
  document.getElementById('kpiSalidas').textContent = totalSalidas.toLocaleString('es-AR', {maximumFractionDigits: 2});
  document.getElementById('kpiDepositos').textContent = depositosUnicos;
  document.getElementById('kpiLitros').textContent = totalLitros.toLocaleString('es-AR', {maximumFractionDigits: 2}) + ' L';
}

let currentPage = 1;
const itemsPerPage = (window.MA_Prefs && MA_Prefs.get('filasPorPagina')) || 100;
let filasTabla = [];

// Columnas de la tabla, alineadas con los <th> del HTML (para búsqueda/orden)
const CAMPOS_TABLA_STOCK = [
  { campo: 'codigo' },
  { campo: 'descripcion' },
  { campo: 'deposito' },
  { campo: 'origen' },
  { campo: 'tipoComp' },
  { campo: 'nroComp' },
  { campo: 'fecha' },
  { campo: 'entrada' },
  { campo: 'salida' },
  { campo: 'saldo' },
  { campo: 'litros' },
  { campo: 'categoria' }
];

function actualizarTabla() {
  const tbody = document.getElementById('tbodyStock');
  if (!tbody) return;

  // Tabla Pro: buscador + orden por columna (convive con la paginación)
  if (window.TablaPro) {
    const tablaEl = tbody.closest('table');
    if (tablaEl) {
      TablaPro.controles('stock', tablaEl, CAMPOS_TABLA_STOCK, () => { currentPage = 1; actualizarTabla(); });
    }
    filasTabla = TablaPro.filtrar('stock', datosFiltrados, CAMPOS_TABLA_STOCK);
  } else {
    filasTabla = datosFiltrados;
  }

  const totalPages = Math.ceil(filasTabla.length / itemsPerPage);
  if (currentPage > totalPages && totalPages > 0) currentPage = totalPages;
  if (currentPage < 1) currentPage = 1;
  
  const startIndex = (currentPage - 1) * itemsPerPage;
  const pageData = filasTabla.slice(startIndex, startIndex + itemsPerPage);
  
  const fragment = document.createDocumentFragment();
  
  pageData.forEach(d => {
    const saldoClass = d.saldo < 0 ? 'saldo-negativo' : 'saldo-cell';
    const litrosEntrada = d.litros * d.entrada;
    const tr = document.createElement('tr');
    tr.innerHTML = `
        <td>${escapeHTML(d.codigo)}</td>
        <td>${escapeHTML(d.descripcion)}</td>
        <td><span class="deposito-badge">${escapeHTML(d.deposito)}</span></td>
        <td>${escapeHTML(d.origen)}</td>
        <td><span class="tipo-badge">${escapeHTML(d.tipoComp)}</span></td>
        <td>${escapeHTML(d.nroComp)}</td>
        <td>${d.fecha}</td>
        <td class="entrada-cell">${d.entrada > 0 ? d.entrada.toLocaleString('es-AR', {maximumFractionDigits: 2}) : '-'}</td>
        <td class="salida-cell">${d.salida > 0 ? d.salida.toLocaleString('es-AR', {maximumFractionDigits: 2}) : '-'}</td>
        <td class="${saldoClass}">${d.saldo.toLocaleString('es-AR', {maximumFractionDigits: 2})}</td>
        <td class="litros-cell">${litrosEntrada > 0 ? litrosEntrada.toLocaleString('es-AR', {maximumFractionDigits: 2}) + ' L' : '-'}</td>
        <td>${escapeHTML(d.categoria)}</td>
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
      Mostrando ${filasTabla.length === 0 ? 0 : ((currentPage - 1) * itemsPerPage) + 1} a ${Math.min(currentPage * itemsPerPage, filasTabla.length)} de ${filasTabla.length} registros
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

// escapeHTML ahora vive en ../js/comun.js (compartido por todo el portal)

function actualizarGraficos() {
  // Destruir charts existentes
  Object.values(charts).forEach(chart => {
    if (chart) chart.destroy();
  });
  charts = {};
  
  // Movimientos por depósito
  const movPorDep = agrupar(datosFiltrados, 'deposito', 'entrada', 'count');
  renderChart('chartDepositos', 'bar', {
    labels: movPorDep.labels.map(l => `Dep. ${l}`),
    datasets: [{ label: 'Cantidad de Movimientos', data: movPorDep.values, backgroundColor: '#f1c40f' }]
  });
  
  // Entradas vs Salidas por depósito
  const entradasPorDep = agrupar(datosFiltrados, 'deposito', 'entrada', 'sum');
  const salidasPorDep = agrupar(datosFiltrados, 'deposito', 'salida', 'sum');
  renderChart('chartEntradasSalidas', 'bar', {
    labels: entradasPorDep.labels.map(l => `Dep. ${l}`),
    datasets: [
      { label: 'Entradas', data: entradasPorDep.values, backgroundColor: '#00b894' },
      { label: 'Salidas', data: salidasPorDep.values, backgroundColor: '#d63031' }
    ]
  });
  
  // Top 10 productos más movidos
  const movPorProd = {};
  datosFiltrados.forEach(d => {
    const key = d.descripcion || 'Sin descripción';
    if (!movPorProd[key]) movPorProd[key] = 0;
    movPorProd[key] += d.entrada + d.salida;
  });
  const topProdArray = Object.entries(movPorProd)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);
  renderChart('chartTopProductos', 'bar', {
    labels: topProdArray.map(p => p[0].substring(0, 30)),
    datasets: [{ label: 'Unidades Movidas', data: topProdArray.map(p => p[1]), backgroundColor: TEMA_MUTED() }]
  });
  
  // Movimientos por tipo de comprobante
  const movPorTipo = agrupar(datosFiltrados, 'tipoComp', 'entrada', 'count');
  renderChart('chartTiposComp', 'doughnut', {
    labels: movPorTipo.labels,
    datasets: [{ data: movPorTipo.values, backgroundColor: ['#f1c40f', TEMA_TXT(), TEMA_MUTED(), '#00b894', '#d63031', '#0984e3'] }]
  });
}

function agrupar(datos, campo, valorCampo, operacion) {
  const map = {};
  datos.forEach(d => {
    const key = d[campo] || 'Sin dato';
    if (!map[key]) map[key] = 0;
    if (operacion === 'count') {
      map[key]++;
    } else if (operacion === 'sum') {
      map[key] += d[valorCampo];
    }
  });
  
  const entries = Object.entries(map).sort((a, b) => b[1] - a[1]);
  return { labels: entries.map(e => e[0]), values: entries.map(e => e[1]) };
}

function renderChart(id, type, data) {
  const canvas = document.getElementById(id);
  if (!canvas) {
    console.warn(`Canvas ${id} no encontrado`);
    return;
  }
  
  if (charts[id]) {
    charts[id].destroy();
  }
  
  const ctx = canvas.getContext('2d');
  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { 
        display: ['doughnut','pie'].includes(type),
        position: 'right'
      }
    },
    scales: ['doughnut','pie'].includes(type) ? {} : {
      y: { beginAtZero: true }
    }
  };
  
  charts[id] = new Chart(ctx, { type, data, options });
}

window.exportarExcelDashboard = async function() {
  if (!libreriaLista('ExcelJS')) return;
  if (!datosFiltrados.length) {
    alert('No hay datos para exportar. Subí primero un archivo de movimientos de stock.');
    return;
  }
  try {
    const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Control de Stock');

  sheet.columns = [
    { header: 'Código', key: 'codigo', width: 15 },
    { header: 'Descripción', key: 'descripcion', width: 30 },
    { header: 'Depósito', key: 'deposito', width: 20 },
    { header: 'Origen', key: 'origen', width: 15 },
    { header: 'Tipo Comp.', key: 'tipoComp', width: 15 },
    { header: 'Nro Comp.', key: 'nroComp', width: 15 },
    { header: 'Fecha', key: 'fecha', width: 15 },
    { header: 'Entrada', key: 'entrada', width: 10 },
    { header: 'Salida', key: 'salida', width: 10 },
    { header: 'Saldo', key: 'saldo', width: 10 },
    { header: 'Litros', key: 'litros', width: 10 },
    { header: 'Categoría', key: 'categoria', width: 20 }
  ];

  sheet.addRows(datosFiltrados);
  sheet.getRow(1).font = { bold: true };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFf1c40f' } };

    const movPorDep = agrupar(datosFiltrados, 'deposito', 'entrada', 'count');
    const entradasPorDep = agrupar(datosFiltrados, 'deposito', 'entrada', 'sum');
    const salidasPorDep = agrupar(datosFiltrados, 'deposito', 'salida', 'sum');
    const movPorProd = {};
    datosFiltrados.forEach(d => {
      const key = d.descripcion || 'Sin descripción';
      if (!movPorProd[key]) movPorProd[key] = 0;
      movPorProd[key] += d.entrada + d.salida;
    });
    const topProdArray = Object.entries(movPorProd).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const movPorTipo = agrupar(datosFiltrados, 'tipoComp', 'entrada', 'count');
    
    // Calcular litros por categoría
    const litrosPorCategoria = {};
    datosFiltrados.forEach(d => {
      const cat = d.categoria || 'Sin categoría';
      if (!litrosPorCategoria[cat]) litrosPorCategoria[cat] = 0;
      litrosPorCategoria[cat] += d.litros * d.entrada;
    });
    const litrosPorCatArray = Object.entries(litrosPorCategoria).sort((a, b) => b[1] - a[1]);

    const blob = await ExcelNativo.generar(workbook, {
      graficos: [
        {
          hoja: 'Gráficos', celda: 'B2', tipo: 'bar', titulo: 'Movimientos por Depósito',
          categorias: movPorDep.labels.map(l => 'Dep. ' + l),
          series: [{ nombre: 'Cantidad de Movimientos', datos: movPorDep.values, color: 'F1C40F' }]
        },
        {
          hoja: 'Gráficos', celda: 'B22', tipo: 'bar', titulo: 'Entradas vs Salidas por Depósito',
          categorias: entradasPorDep.labels.map(l => 'Dep. ' + l),
          series: [
            { nombre: 'Entradas', datos: entradasPorDep.values, color: '00B894' },
            { nombre: 'Salidas', datos: salidasPorDep.values, color: 'D63031' }
          ]
        },
        {
          hoja: 'Gráficos', celda: 'B42', tipo: 'bar', titulo: 'Top 10 Productos más Movidos',
          categorias: topProdArray.map(p => String(p[0]).substring(0, 30)),
          series: [{ nombre: 'Unidades Movidas', datos: topProdArray.map(p => p[1]), color: '636E72' }]
        },
        {
          hoja: 'Gráficos', celda: 'B62', tipo: 'pie', titulo: 'Movimientos por Tipo de Comprobante',
          categorias: movPorTipo.labels,
          series: [{ nombre: 'Movimientos', datos: movPorTipo.values }]
        },
        {
          hoja: 'Gráficos', celda: 'B82', tipo: 'pie', titulo: 'Litros por Categoría',
          categorias: litrosPorCatArray.map(c => c[0]),
          series: [{ nombre: 'Litros', datos: litrosPorCatArray.map(c => c[1]) }]
        }
      ],
      pivotes: [
        {
          celda: 'A3', nombre: 'TD_Movimientos_Deposito', hojaDatos: 'Control de Stock',
          encabezados: sheet.columns.map(c => c.header), claves: sheet.columns.map(c => c.key),
          registros: datosFiltrados, campoFila: 'Depósito',
          valores: [
            { header: 'Entrada', clave: 'entrada', func: 'sum' },
            { header: 'Salida', clave: 'salida', func: 'sum' }
          ]
        },
        {
          celda: 'E3', nombre: 'TD_Tipos_Comprobante_Stock', hojaDatos: 'Control de Stock',
          encabezados: sheet.columns.map(c => c.header), claves: sheet.columns.map(c => c.key),
          registros: datosFiltrados, campoFila: 'Tipo Comp.',
          valores: [{ header: 'Entrada', clave: 'entrada', func: 'count' }]
        },
        {
          celda: 'A18', nombre: 'TD_Litros_Categoria', hojaDatos: 'Control de Stock',
          encabezados: sheet.columns.map(c => c.header), claves: sheet.columns.map(c => c.key),
          registros: datosFiltrados, campoFila: 'Categoría',
          valores: [
            { header: 'Litros', clave: 'litros', func: 'sum' },
            { header: 'Entrada', clave: 'entrada', func: 'sum' }
          ]
        }
      ],
      indicadores: (() => {
        const sum = (k) => datosFiltrados.reduce((a, r) => a + (r[k] || 0), 0);
        // Saldo final: último movimiento por código+depósito
        const ultimos = {};
        datosFiltrados.forEach(r => {
          const k2 = r.codigo + '|' + r.deposito;
          if (!ultimos[k2] || (r.fecha && r.fecha > (ultimos[k2].fecha || ''))) ultimos[k2] = r;
        });
        const saldoFinal = Object.values(ultimos).reduce((a, r) => a + (r.saldo || 0), 0);
        const fechas = datosFiltrados.map(r => r.fecha).filter(Boolean).sort();
        
        // Calcular litros totales
        const litrosTotales = datosFiltrados.reduce((a, r) => a + (r.litros * r.entrada), 0);
        
        return [
          { k: 'Movimientos', v: datosFiltrados.length },
          { k: 'Entradas (unidades)', v: Math.round(sum('entrada') * 100) / 100 },
          { k: 'Salidas (unidades)', v: Math.round(sum('salida') * 100) / 100 },
          { k: 'Saldo final (unidades)', v: Math.round(saldoFinal * 100) / 100 },
          { k: 'Depósitos', v: new Set(datosFiltrados.map(r => r.deposito)).size },
          { k: 'Artículos únicos', v: new Set(datosFiltrados.map(r => r.codigo)).size },
          { k: 'Litros totales (entradas)', v: Math.round(litrosTotales * 100) / 100 },
          { k: 'Período', v: fechas.length ? (fechas[0] + ' a ' + fechas[fechas.length - 1]) : '-' }
        ];
      })()
    });
    descargarBlob(blob, 'Stock_Dashboard.xlsx');
  } catch (err) {
    console.error('Error al exportar Excel:', err);
    alert('❌ Error al exportar a Excel: ' + (err && err.message ? err.message : 'desconocido'));
  }
};

// PDF ejecutivo: texto real seleccionable, 1 página (js/informe-pdf.js)
window.exportarPDF = function() {
  if (!datosFiltrados.length) {
    alert('No hay datos para exportar. Subí primero un archivo de movimientos de stock.');
    return;
  }
  const fmt = n => (n || 0).toLocaleString('es-AR', { maximumFractionDigits: 2 });
  const sum = k => datosFiltrados.reduce((a, r) => a + (r[k] || 0), 0);
  const fechas = datosFiltrados.map(r => r.fecha).filter(Boolean).sort();

  // Saldo final: último movimiento por código+depósito
  const ultimos = {};
  datosFiltrados.forEach(r => {
    const k2 = r.codigo + '|' + r.deposito;
    if (!ultimos[k2] || (r.fecha && r.fecha > (ultimos[k2].fecha || ''))) ultimos[k2] = r;
  });
  const saldoFinal = Object.values(ultimos).reduce((a, r) => a + (r.saldo || 0), 0);

  // Top 5 productos movidos
  const movPorProd = {};
  datosFiltrados.forEach(d => {
    const key = d.descripcion || 'Sin descripción';
    movPorProd[key] = (movPorProd[key] || 0) + d.entrada + d.salida;
  });
  const topProd = Object.entries(movPorProd).sort((a, b) => b[1] - a[1]).slice(0, 5);

  // Datos para gráficos
  const entradasPorDep = agrupar(datosFiltrados, 'deposito', 'entrada', 'sum');
  const salidasPorDep = agrupar(datosFiltrados, 'deposito', 'salida', 'sum');
  const movPorTipo = agrupar(datosFiltrados, 'tipoComp', 'entrada', 'count');

  // hallazgos automáticos
  const hallazgos = [];
  const entradas = sum('entrada'), salidas = sum('salida');
  if (entradas !== salidas) {
    const neto = entradas - salidas;
    hallazgos.push(`Neto del período: ${neto >= 0 ? '+' : ''}${fmt(neto)} u (${fmt(entradas)} entradas vs ${fmt(salidas)} salidas).`);
  }
  const porDep = agrupar(datosFiltrados, 'deposito', 'entrada', 'count');
  if (porDep.labels.length) {
    hallazgos.push(`El depósito ${porDep.labels[0]} concentró ${fmt(porDep.values[0])} movimientos.`);
  }
  // productos con saldo negativo
  const negativos = new Set(Object.values(ultimos).filter(r => r.saldo < 0).map(r => r.descripcion));
  if (negativos.size) {
    hallazgos.push(`⚠ ${negativos.size} artículo(s) con saldo final negativo — revisar.`);
  }

  InformePDF.generar({
    archivo: 'Stock_Ejecutivo.pdf',
    titulo: 'Stock · Informe ejecutivo',
    subtitulo: 'Movimientos por depósito',
    datosHasta: fechas.length ? fechas[fechas.length - 1] : '',
    kpis: [
      { label: 'Saldo final', valor: fmt(saldoFinal) + ' u' },
      { label: 'Entradas', valor: fmt(entradas) + ' u' },
      { label: 'Salidas', valor: fmt(salidas) + ' u' },
      { label: 'Movimientos', valor: String(datosFiltrados.length) },
      { label: 'Depósitos', valor: String(new Set(datosFiltrados.map(r => r.deposito).filter(Boolean)).size) },
      { label: 'Artículos únicos', valor: String(new Set(datosFiltrados.map(r => r.codigo)).size) }
    ],
    hallazgos,
    tabla: {
      titulo: 'Top 5 productos más movidos',
      columnas: ['Producto', 'Unidades movidas'],
      filas: topProd.map(p => [p[0], fmt(p[1]) + ' u'])
    },
    graficos: [
      {
        titulo: 'Entradas vs Salidas por Depósito',
        tipo: 'bar',
        datos: {
          labels: entradasPorDep.labels.map(l => 'Dep. ' + l),
          datasets: [
            { label: 'Entradas', data: entradasPorDep.values, backgroundColor: '#00b894' },
            { label: 'Salidas', data: salidasPorDep.values, backgroundColor: '#d63031' }
          ]
        }
      },
      {
        titulo: 'Movimientos por Tipo de Comprobante',
        tipo: 'doughnut',
        datos: {
          labels: movPorTipo.labels,
          datasets: [{ data: movPorTipo.values, backgroundColor: ['#f1c40f', '#2d3436', '#636e72', '#00b894', '#d63031', '#0984e3'] }]
        }
      }
    ]
  }).catch(err => {
    console.error(err);
    alert('No se pudo generar el PDF: ' + err.message);
  });
};
// Re-render al cambiar el tema claro/oscuro
window.addEventListener('tema-cambiado', () => { if (typeof actualizarTodo === 'function') actualizarTodo(); });
