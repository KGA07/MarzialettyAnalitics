// ============================================
// DASHBOARD ANALÍTICO - VENTAS, COMPRAS Y STOCK
// Render dinámico desde archivos cargados
// ============================================

'use strict';

const DashboardState = {
  charts: {},
  modelo: null
};

// ============================================
// INICIALIZACIÓN
// ============================================

document.addEventListener('DOMContentLoaded', () => {
  const resumen = DataManager.init();
  console.log('🚀 Dashboard inicializado - modo:', resumen.modo);

  setupCargaArchivos();
  setupFiltros();
  setupTabla();
  setupAcciones();
  setupComparador();

  // El tema claro/oscuro re-renderiza los gráficos con sus nuevos colores
  window.addEventListener('tema-cambiado', () => refrescar());

  refrescar();
});

// ============================================
// CICLO DE ACTUALIZACIÓN
// ============================================

function refrescar() {
  DashboardState.modelo = DataManager.calcular(leerFiltros());
  DashboardState.reporte = DataManager.calcularReporte(leerFiltrosReporte());
  poblarFiltros();
  poblarComparador();
  actualizarBanner();
  actualizarKPIs();
  actualizarKPIsReporte();
  actualizarAlertas();
  actualizarEstadosCarga();
  destruirCharts();
  renderizarTodosLosGraficos();
  renderizarPanelClientes();
  renderizarTabla();
  actualizarFooter();
}

function leerFiltrosReporte() {
  return {
    sucursal: document.getElementById('filterSucursalVentas')?.value || 'todas'
  };
}

function destruirCharts() {
  Object.values(DashboardState.charts).forEach(chart => {
    if (chart) chart.destroy();
  });
  DashboardState.charts = {};
}

function leerFiltros() {
  return {
    mes: document.getElementById('filterPeriodo')?.value || 'todos',
    deposito: document.getElementById('filterSucursal')?.value || 'todos',
    metrica: document.getElementById('filterMetrica')?.value || 'facturacion'
  };
}

// ============================================
// FILTROS
// ============================================

function setupFiltros() {
  ['filterPeriodo', 'filterSucursal', 'filterMetrica', 'filterSucursalVentas'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', refrescar);
  });
  poblarSelectoresSucursal();
}

function poblarSelectoresSucursal() {
  const opciones = DataManager.sucursalesConfig();
  ['sucursalVentas', 'sucursalMovimientos', 'filterSucursalVentas'].forEach(id => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const actual = sel.value || 'todas';
    sel.innerHTML = opciones.map(s =>
      `<option value="${escapar(s)}">${escapar(s)}</option>`).join('');
    if (!id.startsWith('filter')) {
      sel.value = opciones[opciones.length - 1] || '';
    } else {
      sel.value = [...sel.options].some(o => o.value === actual) ? actual : 'todas';
    }
  });
}

function poblarFiltros() {
  const modelo = DashboardState.modelo;
  if (!modelo) return;

  const selPeriodo = document.getElementById('filterPeriodo');
  if (selPeriodo) {
    const actual = selPeriodo.value || 'todos';
    const opciones = ['<option value="todos">Todos los períodos</option>']
      .concat(modelo.meses.map(m => `<option value="${m.key}">${m.label}</option>`));
    selPeriodo.innerHTML = opciones.join('');
    selPeriodo.value = [...selPeriodo.options].some(o => o.value === actual) ? actual : 'todos';
  }

  const selSuc = document.getElementById('filterSucursal');
  if (selSuc) {
    const actual = selSuc.value || 'todos';
    const opciones = ['<option value="todos">Todos los depósitos</option>']
      .concat(modelo.depositos.map(d => `<option value="${d.code}">${d.label}</option>`));
    selSuc.innerHTML = opciones.join('');
    selSuc.value = [...selSuc.options].some(o => o.value === actual) ? actual : 'todos';
    const grupo = selSuc.closest('.filter-group');
    if (grupo) grupo.style.display = modelo.depositos.length ? '' : 'none';
  }
}

// ============================================
// CARGA DE ARCHIVOS
// ============================================

function setupCargaArchivos() {
  const input = document.getElementById('inputArchivoOculto');
  const btnDemo = document.getElementById('btnRestablecerDemo');

  document.querySelectorAll('.drop-zone').forEach(zona => {
    zona.addEventListener('click', () => input && input.click());
    zona.addEventListener('dragover', e => { e.preventDefault(); zona.classList.add('dragover'); });
    zona.addEventListener('dragleave', () => zona.classList.remove('dragover'));
    zona.addEventListener('drop', e => {
      e.preventDefault();
      zona.classList.remove('dragover');
      procesarArchivos(e.dataTransfer.files);
    });
  });

  if (input) {
    input.addEventListener('change', () => {
      procesarArchivos(input.files);
      input.value = '';
    });
  }

  if (btnDemo) {
    btnDemo.addEventListener('click', () => {
      DataManager.restablecerDemo();
      refrescar();
    });
  }
}

async function procesarArchivos(files) {
  const etiquetas = {
    ventas: document.getElementById('sucursalVentas')?.value || null,
    movimientos: document.getElementById('sucursalMovimientos')?.value || null
  };
  for (const file of Array.from(files)) {
    try {
      const res = await DataManager.cargarArchivo(file, etiquetas);
      console.log(`📥 ${file.name}: ${res.tipo} (${res.meta.filas} filas)`);
    } catch (error) {
      console.error('❌', error);
      mostrarErrorArchivo(file.name, error.message);
    }
  }
  refrescar();
}

function mostrarErrorArchivo(nombre, mensaje) {
  const cont = document.getElementById('alertasDatos');
  if (!cont) return;
  const div = document.createElement('div');
  div.className = 'alerta alerta-error';
  div.innerHTML = `<strong>${nombre}</strong>: ${mensaje}`;
  cont.appendChild(div);
  setTimeout(() => div.remove(), 8000);
}

function actualizarEstadosCarga() {
  const resumen = DataManager.estadoResumen();
  const textos = {
    ventas: 'Ventas',
    movimientos: 'Movimientos de stock',
    costos: 'Precios de costos'
  };
  document.querySelectorAll('.drop-zone').forEach(zona => {
    const tipo = zona.dataset.tipo;
    const status = zona.querySelector('.drop-status');
    if (!status) return;
    const meta = resumen.meta[tipo];
    zona.classList.toggle('cargado', !!meta);
    status.classList.remove('ok', 'error');
    if (meta) {
      status.classList.add('ok');
      const f = new Date(meta.fechaCarga);
      const cargas = resumen.archivos && resumen.archivos[tipo] > 1
        ? ` · ${resumen.archivos[tipo]} cargas` : '';
      status.textContent = `✓ ${meta.nombre} · ${meta.filas} filas${cargas} · ${f.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}`;
    } else {
      status.textContent = 'Arrastrá el archivo o hacé clic';
    }
  });

  const badge = document.getElementById('modoDatos');
  if (badge) {
    if (resumen.modo === 'real') {
      const activos = Object.values(resumen.tiene).filter(Boolean).length;
      badge.textContent = `● Datos reales (${activos}/3 archivos)`;
      badge.className = 'modo-badge real';
    } else {
      badge.textContent = '● Datos de ejemplo';
      badge.className = 'modo-badge demo';
    }
  }

  const banner = document.getElementById('bannerDemo');
  if (banner) banner.style.display = resumen.modo === 'demo' ? '' : 'none';

  const hint = document.getElementById('hintArchivos');
  if (hint) {
    hint.textContent = Object.entries(textos)
      .map(([k, v]) => `${v}: ${resumen.tiene[k] ? '✓' : 'pendiente'}`)
      .join('  |  ');
  }
}

function actualizarAlertas() {
  const cont = document.getElementById('alertasDatos');
  if (!cont) return;
  cont.innerHTML = '';
  const modelo = DashboardState.modelo;
  (modelo?.alertas || []).forEach(txt => {
    const div = document.createElement('div');
    div.className = 'alerta alerta-info';
    div.textContent = 'ℹ️ ' + txt;
    cont.appendChild(div);
  });
}

// ============================================
// KPIs
// ============================================

function actualizarKPIs() {
  const m = DashboardState.modelo;
  if (!m) return;
  const k = m.kpis;

  setTexto('kpiVentas', '$ ' + DataManager.fmtMiles(k.ventas));
  setTexto('kpiCompras', k.compras != null ? '$ ' + DataManager.fmtMiles(k.compras) : '—');
  setTexto('kpiMargen', k.margenPct != null ? k.margenPct.toFixed(1) + '%' : '—');
  setTexto('kpiStock', k.stockValorizado != null ? '$ ' + DataManager.fmtMiles(k.stockValorizado) : '—');

  setTrend('kpiTrendVentas', `${k.registrosVentas} comprobantes · ${DataManager.fmtMiles(k.litrosVendidos)} L`, 'neutral');
  setTrend('kpiTrendCompras', `${DataManager.fmtMiles(k.unidadesEntrada)} u. ingresadas`, 'neutral');
  setTrend('kpiTrendMargen', 'Sobre ventas con costo asignado', 'neutral');
  setTrend('kpiTrendStock', `${DataManager.fmtMiles(k.unidadesSalida)} u. egresadas`, 'neutral');

  const etiquetasMetrica = { facturacion: 'Facturación ($)', litros: 'Litros vendidos', unidades: 'Unidades' };
  setTexto('labelMetricaTop', etiquetasMetrica[m.filtrosAplicados.metrica] || '');
}

function actualizarBanner() {
  const r = DashboardState.reporte;
  if (!r) return;
  setTexto('reportePeriodo', r.tituloPeriodo + (r.sucursalFiltro !== 'todas' ? ' · ' + r.sucursalFiltro.toUpperCase() : ''));
}

function actualizarKPIsReporte() {
  const r = DashboardState.reporte;
  if (!r) return;
  const k = r.kpis;

  // Litros vendidos
  setTexto('krpLitros', fmtLitros(k.litrosVendidos));

  // Ventas totales
  setTexto('krpVentas', '$ ' + DataManager.fmtMiles(k.ventasTotales));

  // Variación vs año anterior
  setTexto('krpAnioPrevio', k.variacion.anioPrevio || '');
  if (k.variacion.disponible) {
    const pct = k.variacion.pct;
    const delta = k.variacion.deltaLitros;
    setTexto('krpVariacion', (pct >= 0 ? '+ ' : '') + pct.toFixed(2).replace('.', ',') + '%');
    setTexto('krpVariacionSub',
      (delta >= 0 ? '+' : '') + DataManager.fmtMiles(delta) + ' Lts vendidos' +
      (k.variacion.sucursalLider ? ` (${k.variacion.sucursalLider})` : ''));
  } else {
    setTexto('krpVariacion', '—');
    setTexto('krpVariacionSub', `Sin datos de ${k.variacion.anioPrevio || 'año anterior'} para comparar`);
  }

  // Stock final
  setTexto('krpStockFinal', fmtLitros(k.stockFinalLitros));

  // Compras
  setTexto('krpComprasSub', DataManager.fmtMiles(k.comprasLitros) + ' litros comprados');
  setTexto('krpCompras', k.comprasPesos != null ? '$ ' + DataManager.fmtMiles(k.comprasPesos) : 'sin costos');

  // Cobertura de stock (B2): días que alcanza el stock al ritmo de venta
  if (k.cobertura && k.cobertura.dias != null) {
    setTexto('krpCobertura', k.cobertura.dias + ' días');
    const urgentes = k.cobertura.urgentes.length;
    setTexto('krpCoberturaSub',
      urgentes > 0
        ? `${urgentes} producto(s) bajo ${k.cobertura.umbralReposicion} días: reponer`
        : `Calculado sobre ${k.cobertura.diasPeriodo} días con ventas`);
  } else {
    setTexto('krpCobertura', '—');
    setTexto('krpCoberturaSub', 'Requiere movimientos y ventas cargados');
  }

  // Subtítulo comparativo
  const comp = r.charts.comparativoLitros;
  setTexto('subComparativoLitros',
    comp.disponible ? `${comp.anioPrevio} vs. ${comp.anioActual}` : 'Requiere datos de dos años');
}

function fmtLitros(n) {
  return DataManager.fmtMiles(n) + ' Lts';
}

function setTexto(id, txt) {
  const el = document.getElementById(id);
  if (el) el.textContent = txt;
}

function setTrend(id, txt, clase) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = txt;
  el.className = 'kpi-trend ' + clase;
}

// ============================================
// TABLA
// ============================================

function setupTabla() {
  const searchInput = document.getElementById('searchTable');
  const filterClasif = document.getElementById('filterTableClasificacion');

  if (searchInput) searchInput.addEventListener('input', debounce(aplicarFiltrosTabla, 300));
  if (filterClasif) filterClasif.addEventListener('change', aplicarFiltrosTabla);
}

function renderizarTabla() {
  const tbody = document.getElementById('tbodyDashboard');
  const modelo = DashboardState.modelo;
  if (!tbody || !modelo) return;

  const selClasif = document.getElementById('filterTableClasificacion');
  if (selClasif) {
    const clases = [...new Set(modelo.tabla.map(t => t.clasificacion))].sort();
    const actual = selClasif.value || 'todas';
    selClasif.innerHTML = ['<option value="todas">Todas las clasificaciones</option>']
      .concat(clases.map(c => `<option value="${c}">${c}</option>`)).join('');
    selClasif.value = [...selClasif.options].some(o => o.value === actual) ? actual : 'todas';
  }

  tbody.innerHTML = modelo.tabla.map(t => {
    const margenTxt = t.margenPct != null
      ? `<td class="${t.margenPct >= 0 ? 'variacion-positiva' : 'variacion-negativa'}">${t.margenPct.toFixed(1)}%</td>`
      : '<td>—</td>';
    return `
      <tr>
        <td><strong>${escapar(t.producto)}</strong></td>
        <td>${escapar(t.clasificacion)}</td>
        <td>${t.litros.toLocaleString('es-AR', { maximumFractionDigits: 2 })}</td>
        <td>${t.unidades.toLocaleString('es-AR')}</td>
        <td>$${t.facturacion.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        <td>${t.porcentaje.toFixed(1)}%</td>
        ${margenTxt}
      </tr>
    `;
  }).join('');

  aplicarFiltrosTabla();
}

function aplicarFiltrosTabla() {
  const search = document.getElementById('searchTable')?.value.toLowerCase() || '';
  const clasif = document.getElementById('filterTableClasificacion')?.value || 'todas';
  document.querySelectorAll('#tbodyDashboard tr').forEach(row => {
    const texto = row.textContent.toLowerCase();
    const matchSearch = texto.includes(search);
    const matchClasif = clasif === 'todas' || row.cells[1]?.textContent === clasif;
    row.style.display = matchSearch && matchClasif ? '' : 'none';
  });
}

function escapar(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

// ============================================
// ACCIONES
// ============================================

function setupAcciones() {
  const btnExportar = document.getElementById('btnExportar');
  const btnConsolidado = document.getElementById('btnExportarConsolidado');
  const btnImprimir = document.getElementById('btnImprimir');
  const btnPDF = document.getElementById('btnPDF');

  if (btnExportar) btnExportar.addEventListener('click', () => exportarAExcel());
  if (btnConsolidado) btnConsolidado.addEventListener('click', () => exportarAExcel({ consolidado: true }));
  if (btnImprimir) btnImprimir.addEventListener('click', () => window.print());
  if (btnPDF) btnPDF.addEventListener('click', exportarPDF);
}

// ============================================
// U2: EXPORTAR PDF EJECUTIVO (texto real, 1 página)
// js/informe-pdf.js genera el PDF con jsPDF; acá solo armamos
// los KPIs, hallazgos y la tabla a partir del modelo actual.
// ============================================

async function exportarPDF() {
  const m = DashboardState.modelo;
  if (!m || !m.kpis || !m.kpis.registrosVentas) {
    alert('No hay datos para exportar. Cargá primero tus archivos.');
    return;
  }
  const btn = document.getElementById('btnPDF');
  const textoOriginal = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '⏳ Generando PDF...';
  }

  const fmt$ = n => '$' + (n || 0).toLocaleString('es-AR', { maximumFractionDigits: 0 });
  const k = m.kpis;
  const evo = m.charts.evolucion;
  const fa = m.filtrosAplicados;

  // hallazgos automáticos
  const hallazgos = [];
  if (evo && evo.labels.length > 1) {
    let iMax = 0, iMin = 0;
    evo.datos.forEach((v, i) => {
      if (v > evo.datos[iMax]) iMax = i;
      if (v < evo.datos[iMin]) iMin = i;
    });
    hallazgos.push(`El mes más fuerte fue ${evo.labels[iMax]} con ${fmt$(evo.datos[iMax])}.`);
    if (evo.datos[iMin] !== evo.datos[iMax]) {
      hallazgos.push(`El más flojo fue ${evo.labels[iMin]} con ${fmt$(evo.datos[iMin])}.`);
    }
  }
  const porClas = m.charts.porClasificacion;
  if (porClas && porClas.labels.length) {
    let iLid = 0;
    porClas.datos.forEach((v, i) => { if (v > porClas.datos[iLid]) iLid = i; });
    hallazgos.push(`La clasificación líder es "${porClas.labels[iLid]}" con ${fmt$(porClas.datos[iLid])}.`);
  }
  if (m.tabla && m.tabla.length) {
    hallazgos.push(`El producto top es "${String(m.tabla[0].producto).substring(0, 40)}" (${fmt$(m.tabla[0].facturacion)}).`);
  }
  if (k.margenPct == null) {
    hallazgos.push('Sin archivo de costos cargado: el margen no puede calcularse.');
  }
  if (k.unidadesEntrada || k.unidadesSalida) {
    const neto = (k.unidadesEntrada || 0) - (k.unidadesSalida || 0);
    hallazgos.push(`Movimiento neto de stock: ${neto >= 0 ? '+' : ''}${neto.toLocaleString('es-AR')} u.`);
  }

  try {
    await InformePDF.generar({
      archivo: 'Dashboard_Ejecutivo_' + new Date().toISOString().slice(0, 10) + '.pdf',
      titulo: 'Dashboard · Informe ejecutivo',
      subtitulo: 'Ventas, compras y stock' +
        (fa ? ' · ' + (fa.mes === 'todos' ? 'todos los períodos' : fa.mes) : ''),
      kpis: [
        { label: 'Ventas', valor: fmt$(k.ventas) },
        { label: 'Litros vendidos', valor: (k.litrosVendidos || 0).toLocaleString('es-AR', { maximumFractionDigits: 0 }) + ' L' },
        { label: 'Unidades vendidas', valor: (k.unidadesVendidas || 0).toLocaleString('es-AR', { maximumFractionDigits: 0 }) + ' u' },
        { label: 'Margen', valor: k.margenPct != null ? k.margenPct.toFixed(1) + '%' : '-' },
        { label: 'Stock valorizado', valor: fmt$(k.stockValorizado) },
        { label: 'Registros de venta', valor: String(k.registrosVentas) }
      ],
      hallazgos,
      tabla: {
        titulo: 'Top 5 productos por facturación',
        columnas: ['Producto', 'Facturación', '% del total'],
        filas: (m.tabla || []).slice(0, 5).map(t => [
          String(t.producto).substring(0, 45),
          fmt$(t.facturacion),
          (t.porcentaje || 0).toFixed(1) + '%'
        ])
      }
    });
  } catch (error) {
    console.error('Error generando PDF:', error);
    alert('No se pudo generar el PDF: ' + error.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = textoOriginal;
    }
  }
}

// ============================================
// EXPORTACIÓN A EXCEL
// Con gráficos embebidos como imágenes +
// tablas nativas generadas automáticamente
// ============================================

const EXPORT_CFG = {
  img: { width: 720, height: 400 },
  filaPx: 18,
  colores: {
    oscuro: 'FF2D3436',
    amarillo: 'FFF1C40F',
    gris: 'FF636E72',
    verde: 'FF00B894',
    blanco: 'FFFFFFFF'
  }
};

const FMT_DINERO = '"$" #,##0.00';
const FMT_ENTERO = '#,##0';
const FMT_DECIMAL = '#,##0.00';
const FMT_PORCENTAJE = '0.0"%"';

function imagenBase64(nombreChart) {
  // Ya no se usan imágenes: los gráficos se generan como objetos nativos de Excel
  return null;
}

function tituloSeccion(ws, fila, texto) {
  const c = ws.getCell('A' + fila);
  c.value = texto;
  c.font = { bold: true, size: 13, color: { argb: EXPORT_CFG.colores.oscuro } };
  c.border = { bottom: { style: 'thin', color: { argb: EXPORT_CFG.colores.amarillo } } };
  return fila + 1;
}

function agregarTabla(ws, nombre, filaInicio, columnas, filas, formatos) {
  if (!filas.length) {
    const c = ws.getCell('A' + filaInicio);
    c.value = '(sin datos con los filtros actuales)';
    c.font = { italic: true, color: { argb: EXPORT_CFG.colores.gris } };
    return filaInicio + 2;
  }
  ws.addTable({
    name: nombre,
    ref: 'A' + filaInicio,
    headerRow: true,
    totalsRow: false,
    style: { theme: 'TableStyleMedium9', showRowStripes: true },
    columns: columnas.map((c, i) => ({
      name: (c == null || c === '' ? 'Columna ' + (i + 1) : String(c)),
      filterButton: true
    })),
    rows: filas.map(f => f.map(v => (v == null ? '' : v)))
  });
  if (formatos) {
    Object.keys(formatos).forEach(colIdxStr => {
      const colIdx = +colIdxStr;
      for (let i = filaInicio + 1; i <= filaInicio + filas.length; i++) {
        ws.getCell(i, colIdx).numFmt = formatos[colIdx];
      }
    });
  }
  return filaInicio + filas.length + 3;
}

// Los gráficos del Excel ya no son imágenes: se inyectan como gráficos
// nativos de Excel desde window.ExcelNativo (ver js/exportar-excel.js).

let wb_actual = null;

async function exportarAExcel(opts) {
  opts = opts || {};
  const m = DashboardState.modelo;
  if (!m) return;
  const btn = document.getElementById(opts.consolidado ? 'btnExportarConsolidado' : 'btnExportar');
  const textoOriginal = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = opts.consolidado
      ? '⏳ Generando Excel consolidado...'
      : '⏳ Generando Excel con gráficos...';
  }
  try {
    if (typeof ExcelJS === 'undefined') {
      throw new Error('Librería ExcelJS no disponible (revisá tu conexión a internet).');
    }
    wb_actual = new ExcelJS.Workbook();
    wb_actual.creator = 'Marzialetty Analitic';
    wb_actual.created = new Date();

    hojaResumen(wb_actual, m);
    hojaReporteEjecutivo(wb_actual);
    hojaVentas(wb_actual, m);
    hojaStockCompras(wb_actual, m);
    hojaProductos(wb_actual, m);

    // Detalle plano para la tabla dinámica (encabezados en A1)
    const encDetalle = ['Producto', 'Clasificación', 'Litros', 'Unidades', 'Facturación ($)', '% del Total', 'Margen %'];
    const clavesDetalle = ['producto', 'clasificacion', 'litros', 'unidades', 'facturacion', 'porcentaje', 'margenPct'];
    const registrosDetalle = m.tabla.map(t => ({
      producto: t.producto,
      clasificacion: t.clasificacion || '(sin clasificación)',
      litros: Number(t.litros) || 0,
      unidades: Number(t.unidades) || 0,
      facturacion: Number(t.facturacion) || 0,
      porcentaje: Number(t.porcentaje) || 0,
      margenPct: t.margenPct != null ? Number(t.margenPct) : null
    }));
    const wsDet = wb_actual.addWorksheet('Detalle Productos');
    wsDet.columns = [
      { header: encDetalle[0], key: clavesDetalle[0], width: 42 },
      { header: encDetalle[1], key: clavesDetalle[1], width: 22 },
      { header: encDetalle[2], key: clavesDetalle[2], width: 12 },
      { header: encDetalle[3], key: clavesDetalle[3], width: 12 },
      { header: encDetalle[4], key: clavesDetalle[4], width: 16 },
      { header: encDetalle[5], key: clavesDetalle[5], width: 12 },
      { header: encDetalle[6], key: clavesDetalle[6], width: 12 }
    ];
    wsDet.addRows(registrosDetalle);
    wsDet.getRow(1).font = { bold: true };

    // Plan de gráficos nativos + tablas dinámicas
    const graficos = [];
    graficos.push({
      hoja: 'Gráficos', celda: 'B2', tipo: 'line', titulo: 'Evolución Mensual de Ventas',
      categorias: m.charts.evolucion.labels,
      series: [{ nombre: 'Ventas ($)', datos: m.charts.evolucion.datos, color: 'F1C40F' }]
    });
    if (m.charts.comparativoAnual && m.charts.comparativoAnual.disponible) {
      graficos.push({
        hoja: 'Gráficos', celda: 'B22', tipo: 'bar', titulo: 'Comparativo Anual de Ventas',
        categorias: m.charts.comparativoAnual.labels,
        series: m.charts.comparativoAnual.datasets.map(d => ({ nombre: d.label, datos: d.datos }))
      });
    }
    if (m.charts.porClasificacion && m.charts.porClasificacion.labels.length) {
      graficos.push({
        hoja: 'Gráficos', celda: 'B42', tipo: 'pie', titulo: 'Ventas por Clasificación',
        categorias: m.charts.porClasificacion.labels,
        series: [{ nombre: 'Facturación ($)', datos: m.charts.porClasificacion.datos }]
      });
    }
    const r = DashboardState.reporte;
    if (r) {
      const vls = r.charts.ventasLitrosSucursal;
      if (vls.labels.length) {
        graficos.push({
          hoja: 'Gráficos', celda: 'B62', tipo: 'line', titulo: 'Ventas en Litros por Sucursal',
          categorias: vls.labels,
          series: vls.datasets.map(d => ({ nombre: d.label, datos: d.datos }))
        });
      }
      const cli = r.charts.comparativoLitros;
      if (cli && cli.disponible) {
        graficos.push({
          hoja: 'Gráficos', celda: 'B82', tipo: 'bar', titulo: 'Comparativo Interanual de Litros',
          categorias: cli.labels,
          series: cli.datasets.map(d => ({ nombre: d.label, datos: d.datos }))
        });
      }
      graficos.push({
        hoja: 'Gráficos', celda: 'B102', tipo: 'bar', titulo: 'Litros Comprados por Mes',
        categorias: r.charts.comprasLitros.labels,
        series: [{ nombre: 'Litros', datos: r.charts.comprasLitros.datos, color: '0984E3' }]
      });
      graficos.push({
        hoja: 'Gráficos', celda: 'B122', tipo: 'line', titulo: 'Flujo de Stock Acumulado (Lts)',
        categorias: r.charts.flujoStock.labels,
        series: [{ nombre: 'Acumulado (Lts)', datos: r.charts.flujoStock.datos, color: '00B894' }]
      });
      const td = r.charts.topProductosDolares;
      if (td.labels.length) {
        graficos.push({
          hoja: 'Gráficos', celda: 'B142', tipo: 'bar', titulo: 'Top Productos por Facturación',
          categorias: td.labels.map(l => String(l).substring(0, 30)),
          series: [{ nombre: 'Facturación ($)', datos: td.datos, color: 'E6B80F' }]
        });
      }
    }

    // E1: export consolidado — agrega los datos crudos de las otras secciones
    // (solo las que tienen datos guardados) como hojas adicionales.
    let hojasExtra = null;
    let seccionesIncluidas = [];
    if (opts.consolidado && window.Persistencia) {
      hojasExtra = [];
      try {
        const [dv, ds, dc] = await Promise.all([
          Persistencia.leer('ventas'),
          Persistencia.leer('stock'),
          Persistencia.leer('costos')
        ]);
        if (dv && Array.isArray(dv.v) && dv.v.length) {
          hojasExtra.push({
            nombre: 'Ventas',
            filas: dv.v,
            columnas: [
              { header: 'Código', key: 'codigo' },
              { header: 'Descripción', key: 'descripcion' },
              { header: 'Cantidad', key: 'cantidad' },
              { header: 'Litros', key: 'litros' },
              { header: 'Total ($)', key: 'total' },
              { header: 'Cliente', key: 'cliente' },
              { header: 'Clasificación', key: 'clasificacion' },
              { header: 'Fecha', key: 'fecha' },
              { header: 'Tipo', key: 'tipo' }
            ]
          });
          seccionesIncluidas.push('Ventas');
        }
        if (ds && Array.isArray(ds.v) && ds.v.length) {
          hojasExtra.push({
            nombre: 'Control de Stock',
            filas: ds.v,
            columnas: [
              { header: 'Código', key: 'codigo' },
              { header: 'Descripción', key: 'descripcion' },
              { header: 'Depósito', key: 'deposito' },
              { header: 'Origen', key: 'origen' },
              { header: 'Tipo Comp.', key: 'tipoComp' },
              { header: 'Nro Comp.', key: 'nroComp' },
              { header: 'Fecha', key: 'fecha' },
              { header: 'Entrada', key: 'entrada' },
              { header: 'Salida', key: 'salida' },
              { header: 'Saldo', key: 'saldo' }
            ]
          });
          seccionesIncluidas.push('Stock');
        }
        if (dc && dc.c && Object.keys(dc.c).length) {
          const costosFilas = Object.entries(dc.c)
            .map(([codigo, precio]) => ({ codigo, precio }));
          hojasExtra.push({
            nombre: 'Costos Cargados',
            filas: costosFilas,
            columnas: [
              { header: 'Código', key: 'codigo' },
              { header: 'Precio Costo Unit.', key: 'precio' }
            ]
          });
          seccionesIncluidas.push('Costos');
        }
      } catch (err) {
        console.warn('Consolidado: no se pudieron leer las otras secciones:', err);
      }
    }

    // E4: sello de versión/fecha en la hoja Indicadores (todos los exports)
    const indicadoresBase = [
      { k: 'Ventas ($)', v: Math.round((m.kpis.ventas || 0) * 100) / 100 },
      { k: 'Litros vendidos', v: Math.round((m.kpis.litrosVendidos || 0) * 100) / 100 },
      { k: 'Registros de venta', v: m.kpis.registrosVentas || 0 }
    ];
    if (opts.consolidado) {
      indicadoresBase.push({
        k: 'Secciones incluidas',
        v: seccionesIncluidas.length ? seccionesIncluidas.join(', ') : 'solo Dashboard'
      });
    }

    const blob = await ExcelNativo.generar(wb_actual, {
      graficos,
      pivotes: [{
        celda: 'A3', nombre: 'TD_Productos_Clasificacion', hojaDatos: 'Detalle Productos',
        encabezados: encDetalle, claves: clavesDetalle,
        registros: registrosDetalle, campoFila: 'Clasificación',
        valores: [
          { header: 'Facturación ($)', clave: 'facturacion', func: 'sum' },
          { header: 'Litros', clave: 'litros', func: 'sum' },
          { header: 'Unidades', clave: 'unidades', func: 'sum' }
        ]
      }],
      hojasExtra,
      indicadores: indicadoresBase,
      tipoSalida: 'blob'
    });

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = (opts.consolidado ? 'Consolidado_Marzialetty_' : 'Dashboard_Marzialetty_') +
      new Date().toISOString().split('T')[0] + '.xlsx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  } catch (error) {
    console.error('❌ Error al exportar:', error);
    exportarAExcelBasico(error.message);
  } finally {
    wb_actual = null;
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = textoOriginal;
    }
  }
}

function configurarAnchoColumnas(ws) {
  const anchos = [42, 24, 14, 14, 16, 12, 12];
  anchos.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
}

function hojaResumen(wb, m) {
  const ws = wb.addWorksheet('Resumen Ejecutivo', { properties: { tabColor: { argb: EXPORT_CFG.colores.oscuro } } });
  configurarAnchoColumnas(ws);

  const t = ws.getCell('A1');
  t.value = 'REPORTE DE VENTAS, COMPRAS Y STOCK';
  t.font = { bold: true, size: 16, color: { argb: EXPORT_CFG.colores.blanco } };
  t.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXPORT_CFG.colores.oscuro } };
  ws.mergeCells('A1:E1');
  ws.getRow(1).height = 28;

  let f = 3;
  ws.getCell('A' + f++).value = 'Generado: ' + new Date().toLocaleString('es-AR');
  ws.getCell('A' + f++).value = 'Modo: ' + (m.modo === 'real' ? 'Datos cargados por el usuario' : 'Datos de ejemplo');
  const fa = m.filtrosAplicados;
  ws.getCell('A' + f++).value = 'Filtros: Período=' + fa.mes + ' | Depósito=' + fa.deposito + ' | Métrica=' + fa.metrica;
  f++;

  f = tituloSeccion(ws, f, 'Indicadores Clave (KPIs)');
  const kpisFilas = [
    ['Total Ventas', redondear(m.kpis.ventas)],
    ['Compras Valorizadas', m.kpis.compras != null ? redondear(m.kpis.compras) : 'Sin datos de costos'],
    ['Margen Bruto (%)', m.kpis.margenPct != null ? Number(m.kpis.margenPct.toFixed(2)) : 'Sin datos de costos'],
    ['Stock Valorizado', m.kpis.stockValorizado != null ? redondear(m.kpis.stockValorizado) : 'Sin datos de costos'],
    ['Unidades Vendidas', m.kpis.unidadesVendidas],
    ['Litros Vendidos', redondear(m.kpis.litrosVendidos)],
    ['Unidades Ingresadas', m.kpis.unidadesEntrada],
    ['Unidades Egresadas', m.kpis.unidadesSalida]
  ];
  f = agregarTabla(ws, 'TKPIs', f, ['Indicador', 'Valor'], kpisFilas, null);

  const hayMeta = Object.values(m.meta).some(Boolean);
  if (hayMeta) {
    f = tituloSeccion(ws, f, 'Archivos Cargados');
    const metaFilas = Object.entries(m.meta)
      .filter(([, meta]) => meta)
      .map(([tipo, meta]) => [tipo, meta.nombre, meta.filas]);
    f = agregarTabla(ws, 'TArchivos', f, ['Tipo', 'Archivo', 'Filas'], metaFilas, { 3: FMT_ENTERO });
  }

  if (m.alertas && m.alertas.length) {
    f = tituloSeccion(ws, f, 'Observaciones');
    m.alertas.forEach(a => {
      ws.getCell('A' + f++).value = '• ' + a;
    });
  }
}

function hojaReporteEjecutivo(wb) {
  const r = DashboardState.reporte;
  if (!r) return;
  const ws = wb.addWorksheet('Reporte Ejecutivo', { properties: { tabColor: { argb: 'FFFFC000' } } });
  configurarAnchoColumnas(ws);

  const t = ws.getCell('A1');
  t.value = 'REPORTE DE VENTAS, COMPRAS Y STOCK';
  t.font = { bold: true, size: 16, color: { argb: EXPORT_CFG.colores.blanco } };
  t.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXPORT_CFG.colores.oscuro } };
  ws.mergeCells('A1:E1');
  ws.getRow(1).height = 28;

  let f = 3;
  ws.getCell('A' + f++).value = 'Período: ' + r.tituloPeriodo;
  ws.getCell('A' + f++).value = 'Sucursal: ' + (r.sucursalFiltro === 'todas' ? 'Ambas sucursales' : r.sucursalFiltro);
  f++;

  f = tituloSeccion(ws, f, 'Indicadores del Reporte');
  const k = r.kpis;
  f = agregarTabla(ws, 'TReporteKPIs', f, ['Indicador', 'Valor'], [
    ['Litros Vendidos', redondear(k.litrosVendidos)],
    ['Ventas Totales ($)', redondear(k.ventasTotales)],
    ['Variación vs ' + (k.variacion.anioPrevio || 'año anterior') + ' (%)',
      k.variacion.disponible ? Number(k.variacion.pct.toFixed(2)) : 'Sin datos previos'],
    ['Stock Final (Lts)', redondear(k.stockFinalLitros)],
    ['Compras Realizadas ($)', k.comprasPesos != null ? redondear(k.comprasPesos) : 'Sin costos'],
    ['Compras (Lts)', redondear(k.comprasLitros)]
  ], { 2: FMT_DECIMAL });
  f++;

  f = tituloSeccion(ws, f, '🛢️ Ventas en Litros por Sucursal');
  const vls = r.charts.ventasLitrosSucursal;
  if (vls.labels.length) {
    const cols = ['Mes'].concat(vls.datasets.map(d => d.label));
    const filas = vls.labels.map((l, i) => cols.map((_, ci) => ci === 0 ? l : vls.datasets[ci - 1].datos[i - 1]));
    f = agregarTabla(ws, 'TVentasLitrosSuc', f, cols, filas, { 2: FMT_ENTERO });
  }
  f++;

  f = tituloSeccion(ws, f, '⚖️ Comparativo de Litros Interanual');
  const cl = r.charts.comparativoLitros;
  if (cl.disponible) {
    const cols2 = ['Mes'].concat(cl.datasets.map(d => d.label));
    const filas2 = cl.labels.map((l, i) => cols2.map((_, ci) => ci === 0 ? l : cl.datasets[ci - 1].datos[i - 1]));
    f = agregarTabla(ws, 'TComparativoLitros', f, cols2, filas2, { 2: FMT_ENTERO });
  }
  f++;

  f = tituloSeccion(ws, f, '🚚 Litros Comprados por Mes');
  f = agregarTabla(ws, 'TComprasLitros', f, ['Mes', 'Litros'],
    r.charts.comprasLitros.labels.map((l, i) => [l, r.charts.comprasLitros.datos[i]]),
    { 2: FMT_ENTERO });
  f++;

  f = tituloSeccion(ws, f, '🔄 Flujo de Stock Acumulado (Lts)');
  f = agregarTabla(ws, 'TFlujoStock', f, ['Mes', 'Acumulado (Lts)'],
    r.charts.flujoStock.labels.map((l, i) => [l, r.charts.flujoStock.datos[i]]),
    { 2: FMT_ENTERO });
}

function hojaVentas(wb, m) {
  const ws = wb.addWorksheet('Ventas', { properties: { tabColor: { argb: EXPORT_CFG.colores.amarillo } } });
  configurarAnchoColumnas(ws);
  let f = 1;

  f = tituloSeccion(ws, f, '📈 Evolución Mensual de Ventas');
  f = agregarTabla(ws, 'TEvolucion', f, ['Período', 'Ventas ($)'],
    m.charts.evolucion.labels.map((l, i) => [l, m.charts.evolucion.datos[i]]),
    { 2: FMT_DINERO });

  if (m.charts.comparativoAnual.disponible) {
    f = tituloSeccion(ws, f, '📊 Comparativo Anual de Ventas');
    const colsComp = ['Mes'].concat(m.charts.comparativoAnual.datasets.map(d => d.label));
    const filasComp = m.charts.comparativoAnual.labels.map((mes, i) =>
      colsComp.map((_, ci) => ci === 0 ? mes : m.charts.comparativoAnual.datasets[ci - 1].datos[i]));
    const fmtsComp = {};
    for (let ci = 2; ci <= colsComp.length + 1; ci++) fmtsComp[ci] = FMT_DINERO;
    f = agregarTabla(ws, 'TComparativo', f, colsComp, filasComp, fmtsComp);
  }

  f = tituloSeccion(ws, f, '🎯 Ventas por Clasificación');
  const totalClas = m.charts.porClasificacion.datos.reduce((a, b) => a + b, 0) || 1;
  f = agregarTabla(ws, 'TClasificacion', f, ['Clasificación', 'Facturación ($)', '% del Total'],
    m.charts.porClasificacion.labels.map((l, i) => [
      l, m.charts.porClasificacion.datos[i],
      Number(((m.charts.porClasificacion.datos[i] / totalClas) * 100).toFixed(1))
    ]),
    { 2: FMT_DINERO, 3: FMT_PORCENTAJE });
}

function hojaStockCompras(wb, m) {
  const ws = wb.addWorksheet('Stock y Compras', { properties: { tabColor: { argb: EXPORT_CFG.colores.verde } } });
  configurarAnchoColumnas(ws);
  let f = 1;

  f = tituloSeccion(ws, f, '📈 Entradas vs Salidas Mensual');
  f = agregarTabla(ws, 'TMovimiento', f, ['Período', 'Entradas (u.)', 'Salidas (u.)'],
    m.charts.entradasSalidas.labels.map((l, i) => [
      l, m.charts.entradasSalidas.entradas[i], m.charts.entradasSalidas.salidas[i]
    ]),
    { 2: FMT_ENTERO, 3: FMT_ENTERO });

  f = tituloSeccion(ws, f, '🏬 Stock Valorizado por Depósito');
  const totDep = m.charts.distribucionDepositos.datos.reduce((a, b) => a + b, 0) || 1;
  f = agregarTabla(ws, 'TStockDepo', f, ['Depósito', 'Valorizado ($)', '% del Total'],
    m.charts.distribucionDepositos.labels.map((l, i) => [
      l, m.charts.distribucionDepositos.datos[i],
      Number(((m.charts.distribucionDepositos.datos[i] / totDep) * 100).toFixed(1))
    ]),
    { 2: FMT_DINERO, 3: FMT_PORCENTAJE });
}

function hojaProductos(wb, m) {
  const ws = wb.addWorksheet('Productos', { properties: { tabColor: { argb: EXPORT_CFG.colores.gris } } });
  configurarAnchoColumnas(ws);
  let f = 1;

  f = tituloSeccion(ws, f, '🏆 Top 5 Productos (' + metricaEtiqueta(m.charts.topProductos.metrica) + ')');
  f = agregarTabla(ws, 'TTopProductos', f, ['Producto', 'Valor'],
    m.charts.topProductos.labels.map((l, i) => [l, m.charts.topProductos.datos[i]]),
    { 2: m.charts.topProductos.metrica === 'facturacion' ? FMT_DINERO : FMT_DECIMAL });

  f = tituloSeccion(ws, f, '💎 Top 5 Productos por Margen');
  f = agregarTabla(ws, 'TTopMargen', f, ['Producto', 'Margen ($)'],
    m.charts.margenProductos.labels.map((l, i) => [l, m.charts.margenProductos.datos[i]]),
    { 2: FMT_DINERO });

  f = tituloSeccion(ws, f, '📋 Detalle Completo por Producto');
  const detalleFilas = m.tabla.map(t => [
    t.producto, t.clasificacion, t.litros, t.unidades,
    t.facturacion, Number(t.porcentaje.toFixed(2)),
    t.margenPct != null ? Number(t.margenPct.toFixed(2)) : ''
  ]);
  f = agregarTabla(ws, 'TDetalle', f,
    ['Producto', 'Clasificación', 'Litros', 'Unidades', 'Facturación', '% del Total', 'Margen %'],
    detalleFilas,
    { 3: FMT_DECIMAL, 4: FMT_ENTERO, 5: FMT_DINERO, 6: FMT_PORCENTAJE, 7: FMT_PORCENTAJE });

  // Rankings del reporte ejecutivo
  const r = DashboardState.reporte;
  if (r) {
    const tl = r.charts.topProductosLitros;
    if (tl.labels.length) {
      f = tituloSeccion(ws, f, '🏆 Top Productos en Litros por Sucursal');
      const colsT = ['Producto'].concat(tl.datasets.map(d => d.label));
      const filasT = tl.labels.map((l, i) => colsT.map((_, ci) => ci === 0 ? l : tl.datasets[ci - 1].datos[i - 1]));
      f = agregarTabla(ws, 'TTopLitrosSuc', f, colsT, filasT, { 2: FMT_ENTERO });
    }
    const td = r.charts.topProductosDolares;
    if (td.labels.length) {
      f = tituloSeccion(ws, f, '💵 Top Productos en $ (entre sucursales)');
      f = agregarTabla(ws, 'TTopDolares', f, ['Producto', 'Facturación ($)'],
        td.labels.map((l, i) => [l, td.datos[i]]), { 2: FMT_DINERO });
    }
  }
}

function metricaEtiqueta(metrica) {
  return { facturacion: 'Facturación ($)', litros: 'Litros vendidos', unidades: 'Unidades' }[metrica] || metrica;
}

function redondear(n) {
  return Math.round(n * 100) / 100;
}

// Respaldo: exportación solo de tablas con SheetJS (si ExcelJS falla)
function exportarAExcelBasico(motivo) {
  try {
    console.warn('Usando exportación básica (sin gráficos). Motivo:', motivo || 'no especificado');
    const m = DashboardState.modelo;
    if (!m) return;
    const wb = XLSX.utils.book_new();

    const resumen = [
      ['REPORTE DE VENTAS, COMPRAS Y STOCK'],
      [`Generado: ${new Date().toLocaleString('es-AR')}`],
      [`Modo: ${m.modo === 'real' ? 'Datos cargados por el usuario' : 'Datos de ejemplo'}`],
      [''],
      ['KPIs'],
      ['Total Ventas', m.kpis.ventas],
      ['Total Compras', m.kpis.compras ?? 'Sin datos de costos'],
      ['Margen Bruto (%)', m.kpis.margenPct != null ? Number(m.kpis.margenPct.toFixed(2)) : 'Sin datos de costos'],
      ['Stock Valorizado', m.kpis.stockValorizado ?? 'Sin datos de costos'],
      ['Unidades Vendidas', m.kpis.unidadesVendidas],
      ['Litros Vendidos', m.kpis.litrosVendidos]
    ];
    Object.entries(m.meta).forEach(([tipo, meta]) => {
      if (meta) resumen.push([`Archivo ${tipo}`, meta.nombre, `${meta.filas} filas`]);
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(resumen), 'Resumen Ejecutivo');

    const esData = [['Mes', 'Entradas', 'Salidas']];
    m.charts.entradasSalidas.labels.forEach((l, i) => {
      esData.push([l, m.charts.entradasSalidas.entradas[i], m.charts.entradasSalidas.salidas[i]]);
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(esData), 'Movimiento Mensual');

    const topData = [
      [`Top 5 Productos (${m.charts.topProductos.metrica})`],
      ['Producto', 'Valor'],
      ...m.charts.topProductos.labels.map((l, i) => [l, m.charts.topProductos.datos[i]]),
      [''],
      ['Top 5 Productos por Margen ($)'],
      ['Producto', 'Margen'],
      ...m.charts.margenProductos.labels.map((l, i) => [l, m.charts.margenProductos.datos[i]])
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(topData), 'Top Productos');

    const detData = [
      ['Producto', 'Clasificación', 'Litros', 'Unidades', 'Facturación', '% del Total', 'Margen %'],
      ...m.tabla.map(t => [
        t.producto, t.clasificacion, t.litros, t.unidades,
        t.facturacion, Number(t.porcentaje.toFixed(2)),
        t.margenPct != null ? Number(t.margenPct.toFixed(2)) : ''
      ])
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(detData), 'Detalle Productos');

    wb.SheetNames.forEach(n => {
      wb.Sheets[n]['!cols'] = [{ wch: 38 }, { wch: 22 }, { wch: 12 }, { wch: 12 }, { wch: 16 }, { wch: 12 }, { wch: 12 }];
    });

    const fileName = `Dashboard_Marzialetty_${new Date().toISOString().split('T')[0]}.xlsx`;
    XLSX.writeFile(wb, fileName);
    alert('⚠️ Se exportaron las tablas sin gráficos (motivo: ' + (motivo || 'desconocido') + ').');
  } catch (error) {
    console.error('❌ Error al exportar:', error);
    alert('❌ Error al exportar: ' + error.message);
  }
}

// ============================================
// GRÁFICOS
// ============================================

const TOOLTIP_BASE = {
  backgroundColor: '#1e2528',
  titleColor: '#f1c40f',
  bodyColor: '#ffffff',
  borderColor: '#f1c40f',
  borderWidth: 2,
  padding: 12
};

// TEMA_TXT / TEMA_MUTED / TEMA_GRID se definen globalmente en js/comun.js
// y las comparten todos los módulos del portal.

function renderizarTodosLosGraficos() {
  renderizarVentasLitrosSuc();
  renderizarComparativoLitros();
  renderizarComprasLitros();
  renderizarFlujoStock();
  renderizarTopLitrosSuc();
  renderizarTopDolares();
  renderizarTopClientes();
  renderizarEntradasSalidas();
  renderizarDistribucionDepositos();
  renderizarTopProductos();
  renderizarTopMargen();
  renderizarComparativo();
  renderizarEvolucion();
  renderizarClasificacion();
}

// ============================================
// B6: ANÁLISIS DE CLIENTES
// ============================================

function renderizarTopClientes() {
  const canvas = document.getElementById('chartTopClientes');
  if (!canvas) return;
  const cl = DashboardState.reporte.clientes;

  if (!cl || !cl.disponible || !cl.top.length) {
    vaciarCanvas('chartTopClientes', 'Los clientes se muestran cuando el archivo de ventas incluye la columna "Razón Social".');
    return;
  }
  vaciarCanvas('chartTopClientes', null);

  const T = window.temaGraficos();
  const top = cl.top.slice().reverse(); // horizontal: mayor arriba

  DashboardState.charts.topClientes = new Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels: top.map(c => truncarTxt(c.nombre, 22)),
      datasets: [{
        label: 'Facturación ($)',
        data: top.map(c => c.total),
        backgroundColor: 'rgba(9, 132, 227, 0.8)',
        borderColor: '#0984e3',
        borderWidth: 2,
        borderRadius: 6
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          ...TOOLTIP_BASE,
          callbacks: { label: ctx => '$' + ctx.parsed.x.toLocaleString('es-AR') }
        }
      },
      scales: {
        x: {
          beginAtZero: true,
          ticks: { color: T.muted, callback: v => '$' + (v / 1000000).toFixed(1) + 'M' },
          grid: { color: T.grid }
        },
        y: { ticks: { color: T.texto, font: { size: 10 } }, grid: { display: false } }
      }
    }
  });

  setTexto('subClientesTop', cl.ultimoMes ? 'Del período · último mes: ' + cl.ultimoMes : 'Del período filtrado');
}

function truncarTxt(s, n) {
  s = String(s || '');
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

function renderizarPanelClientes() {
  const chips = document.getElementById('chipsClientes');
  const lista = document.getElementById('listaPerdidos');
  if (!chips || !lista) return;
  const cl = DashboardState.reporte.clientes;

  if (!cl || !cl.disponible) {
    chips.innerHTML = '<span class="cliente-chip neutro">Sin datos de clientes</span>';
    lista.innerHTML = '';
    return;
  }

  chips.innerHTML =
    `<span class="cliente-chip total">${cl.totalClientes} clientes</span>` +
    `<span class="cliente-chip activos">${cl.activosUltimoMes} activos en ${truncarTxt(cl.ultimoMes || '', 12)}</span>` +
    (cl.nuevos > 0 ? `<span class="cliente-chip nuevos">+${cl.nuevos} nuevos</span>` : '') +
    (cl.concentracionPct > 40 ? `<span class="cliente-chip riesgo">⚠ Concentración ${cl.concentracionPct}%</span>` : '');

  if (cl.perdidos.length) {
    lista.innerHTML =
      '<h5>⚠ Dejaron de comprar en ' + escapar(cl.ultimoMes || '') + '</h5><ul>' +
      cl.perdidos.slice(0, 6).map(p =>
        `<li><strong>${escapar(truncarTxt(p.nombre, 26))}</strong> — $${p.total.toLocaleString('es-AR')}` +
        (p.diasSinCompra != null ? ` (${p.diasSinCompra} días)` : '') + '</li>').join('') +
      '</ul>' + (cl.perdidos.length > 6 ? `<span class="clientes-mas">y ${cl.perdidos.length - 6} más…</span>` : '');
  } else {
    lista.innerHTML = '<p class="sin-perdidos">✓ Sin clientes perdidos en el último mes.</p>';
  }
}

// ============================================
// B7: COMPARADOR DE PERÍODOS LIBRE
// ============================================

function setupComparador() {
  const btn = document.getElementById('btnComparar');
  if (btn) btn.addEventListener('click', compararAhora);
}

function poblarComparador() {
  const selA = document.getElementById('selMesA');
  const selB = document.getElementById('selMesB');
  if (!selA || !selB) return;
  const mesesVenta = [...new Set(
    (DataManager._internos.estado.ventas || []).map(v => v.mes).filter(Boolean)
  )].sort();

  const opciones = mesesVenta.map(k =>
    `<option value="${k}">${escapar(DataManager.etiquetaMes(k))}</option>`).join('');
  selA.innerHTML = opciones;
  selB.innerHTML = opciones;

  // Por defecto: los dos últimos meses con ventas
  if (mesesVenta.length >= 2) {
    selA.value = mesesVenta[mesesVenta.length - 2];
    selB.value = mesesVenta[mesesVenta.length - 1];
  } else if (mesesVenta.length === 1) {
    selA.value = selB.value = mesesVenta[0];
  }
}

function compararAhora() {
  const cont = document.getElementById('resultadoComparacion');
  const selA = document.getElementById('selMesA');
  const selB = document.getElementById('selMesB');
  if (!cont || !selA || !selB) return;

  const comp = DataManager.calcularComparacion(selA.value, selB.value);
  if (!comp.disponible) {
    cont.innerHTML = '<p class="comparador-vacio">No hay ventas cargadas para esos períodos.</p>';
    return;
  }

  function filaKPI(etiqueta, k, fmt) {
    const pct = k.pct;
    const deltaTxt = pct == null ? '' :
      `<span class="comp-delta ${pct >= 0 ? 'positivo' : 'negativo'}">${pct >= 0 ? '▲ +' : '▼ '}${pct.toFixed(1)}%</span>`;
    return `<div class="comp-fila">
      <span class="comp-etiqueta">${etiqueta}</span>
      <span class="comp-valor">${fmt(k.a)}</span>
      <span class="comp-valor">${fmt(k.b)}</span>
      <span class="comp-delta-celda">${deltaTxt}</span>
    </div>`;
  }

  const pesos = n => '$' + Math.round(n).toLocaleString('es-AR');
  const lts = n => Math.round(n).toLocaleString('es-AR') + ' L';
  const ent = n => Math.round(n).toLocaleString('es-AR');

  let html =
    `<div class="comp-tabla">
      <div class="comp-fila comp-head">
        <span></span><span>${escapar(comp.etiquetaA)}</span><span>${escapar(comp.etiquetaB)}</span><span>Diferencia</span>
      </div>
      ${filaKPI('Facturación', comp.kpis.ventas, pesos)}
      ${filaKPI('Litros', comp.kpis.litros, lts)}
      ${filaKPI('Unidades', comp.kpis.unidades, ent)}
      ${filaKPI('Comprobantes', comp.kpis.comprobantes, ent)}
    </div>`;

  function listaProd(titulo, items, clase) {
    if (!items.length) return '';
    return `<div class="comp-productos ${clase}">
      <h5>${titulo}</h5>
      <ul>${items.map(p => {
        const pct = p.deltaPct != null
          ? ` <em>(${p.deltaPct >= 0 ? '+' : ''}${p.deltaPct.toFixed(0)}%)</em>`
          : (p.mesB === 0 ? ' <em>(nuevo)</em>' : (p.mesA === 0 ? ' <em>(dejó de venderse)</em>' : ''));
        return `<li>${escapar(p.descripcion)} <strong>${p.delta$ >= 0 ? '+' : '-'}$${Math.abs(p.delta$).toLocaleString('es-AR')}</strong>${pct}</li>`;
      }).join('')}</ul>
    </div>`;
  }

  html += '<div class="comp-grilla-prod">' +
    listaProd('▲ Más vendido en ' + comp.etiquetaA, comp.productos.crecieron, 'subida') +
    listaProd('▼ Menos vendido que en ' + comp.etiquetaB, comp.productos.cayeron, 'bajada') +
    '</div>';

  cont.innerHTML = html;
}

// ============================================
// GRÁFICOS DEL REPORTE EJECUTIVO
// ============================================

const PALETA_SUCURSALES = ['#f1c40f', '#0984e3', '#00b894', '#d63031', TEMA_MUTED()];

function opcionesBarrasLitros() {
  return {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { position: 'top', labels: { color: TEMA_TXT(), font: { weight: '600', size: 11 }, padding: 14 } },
      tooltip: {
        ...TOOLTIP_BASE,
        callbacks: { label: ctx => ctx.dataset.label + ': ' + ctx.parsed.y.toLocaleString('es-AR') + ' Lts' }
      }
    },
    scales: {
      x: { ticks: { color: TEMA_MUTED(), font: { weight: '600' } }, grid: { display: false } },
      y: {
        beginAtZero: true,
        ticks: { color: TEMA_MUTED(), callback: v => v.toLocaleString('es-AR') },
        grid: { color: TEMA_GRID() }
      }
    },
    animation: { duration: 900, easing: 'easeOutQuart' }
  };
}

function renderizarVentasLitrosSuc() {
  const canvas = document.getElementById('chartVentasLitrosSuc');
  if (!canvas) return;
  const d = DashboardState.reporte.charts.ventasLitrosSucursal;

  if (!d.labels.length || !d.datasets.length) {
    vaciarCanvas('chartVentasLitrosSuc', 'Cargá el archivo de Ventas (con sucursal) para ver este gráfico.');
    return;
  }
  vaciarCanvas('chartVentasLitrosSuc', null);

  DashboardState.charts.ventasLitrosSuc = new Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels: d.labels,
      datasets: d.datasets.map((ds, i) => ({
        label: ds.label,
        data: ds.datos,
        backgroundColor: PALETA_SUCURSALES[i % PALETA_SUCURSALES.length] + 'cc',
        borderColor: PALETA_SUCURSALES[i % PALETA_SUCURSALES.length],
        borderWidth: 2,
        borderRadius: 8
      }))
    },
    options: opcionesBarrasLitros()
  });
}

function renderizarComparativoLitros() {
  const canvas = document.getElementById('chartComparativoLitros');
  if (!canvas) return;
  const d = DashboardState.reporte.charts.comparativoLitros;

  if (!d.disponible) {
    vaciarCanvas('chartComparativoLitros',
      `El comparativo interanual se activa cuando los datos incluyen también ${d.anioPrevio}.`);
    return;
  }
  vaciarCanvas('chartComparativoLitros', null);

  DashboardState.charts.comparativoLitros = new Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels: d.labels,
      datasets: d.datasets.map((ds, i) => ({
        label: ds.label,
        data: ds.datos,
        backgroundColor: (i === d.datasets.length - 1 ? '#f1c40f' : '#b2bec3') + 'dd',
        borderColor: i === d.datasets.length - 1 ? '#f1c40f' : '#b2bec3',
        borderWidth: 2,
        borderRadius: 8
      }))
    },
    options: opcionesBarrasLitros()
  });
}

function renderizarComprasLitros() {
  const canvas = document.getElementById('chartComprasLitros');
  if (!canvas) return;
  const d = DashboardState.reporte.charts.comprasLitros;

  if (!d.labels.length) {
    vaciarCanvas('chartComprasLitros', 'Cargá Movimientos de Stock para ver las compras del período.');
    return;
  }
  vaciarCanvas('chartComprasLitros', null);

  DashboardState.charts.comprasLitros = new Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels: d.labels,
      datasets: [{
        label: 'Litros comprados',
        data: d.datos,
        backgroundColor: 'rgba(9, 132, 227, 0.8)',
        borderColor: '#0984e3',
        borderWidth: 2,
        borderRadius: 8
      }]
    },
    options: opcionesBarrasLitros()
  });
}

function renderizarFlujoStock() {
  const canvas = document.getElementById('chartFlujoStock');
  if (!canvas) return;
  const d = DashboardState.reporte.charts.flujoStock;

  if (!d.labels.length) {
    vaciarCanvas('chartFlujoStock', 'Cargá Movimientos de Stock para ver el flujo acumulado.');
    return;
  }
  vaciarCanvas('chartFlujoStock', null);

  DashboardState.charts.flujoStock = new Chart(canvas.getContext('2d'), {
    type: 'line',
    data: {
      labels: d.labels,
      datasets: [{
        label: 'Stock acumulado (Lts)',
        data: d.datos,
        borderColor: '#00b894',
        backgroundColor: 'rgba(0, 184, 148, 0.12)',
        borderWidth: 3,
        fill: true,
        tension: 0.35,
        pointBackgroundColor: '#00b894',
        pointBorderColor: '#ffffff',
        pointRadius: 5,
        pointHoverRadius: 7
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'top', labels: { color: TEMA_TXT(), font: { weight: '600', size: 11 } } },
        tooltip: {
          ...TOOLTIP_BASE,
          callbacks: { label: ctx => ctx.parsed.y.toLocaleString('es-AR') + ' Lts acumulados' }
        }
      },
      scales: {
        x: { ticks: { color: TEMA_MUTED(), font: { weight: '600' } }, grid: { display: false } },
        y: {
          ticks: { color: TEMA_MUTED(), callback: v => v.toLocaleString('es-AR') },
          grid: { color: TEMA_GRID() }
        }
      },
      animation: { duration: 900 }
    }
  });
}

function renderizarTopLitrosSuc() {
  const canvas = document.getElementById('chartTopLitrosSuc');
  if (!canvas) return;
  const d = DashboardState.reporte.charts.topProductosLitros;

  if (!d.labels.length) {
    vaciarCanvas('chartTopLitrosSuc', 'Cargá Ventas para ver el ranking de productos en litros.');
    return;
  }
  vaciarCanvas('chartTopLitrosSuc', null);

  DashboardState.charts.topLitrosSuc = new Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels: d.labels,
      datasets: d.datasets.map((ds, i) => ({
        label: ds.label,
        data: ds.datos,
        backgroundColor: PALETA_SUCURSALES[i % PALETA_SUCURSALES.length] + 'cc',
        borderColor: PALETA_SUCURSALES[i % PALETA_SUCURSALES.length],
        borderWidth: 2,
        borderRadius: 6
      }))
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'top', labels: { color: TEMA_TXT(), font: { weight: '600', size: 11 } } },
        tooltip: {
          ...TOOLTIP_BASE,
          callbacks: { label: ctx => ctx.dataset.label + ': ' + ctx.parsed.x.toLocaleString('es-AR') + ' Lts' }
        }
      },
      scales: {
        x: {
          stacked: true,
          beginAtZero: true,
          ticks: { color: TEMA_MUTED(), callback: v => v.toLocaleString('es-AR') },
          grid: { color: TEMA_GRID() }
        },
        y: { stacked: true, ticks: { color: TEMA_TXT(), font: { size: 10 } }, grid: { display: false } }
      }
    }
  });
}

function renderizarTopDolares() {
  const canvas = document.getElementById('chartTopDolares');
  if (!canvas) return;
  const d = DashboardState.reporte.charts.topProductosDolares;

  if (!d.labels.length) {
    vaciarCanvas('chartTopDolares', 'Cargá Ventas para ver el ranking de productos en pesos.');
    return;
  }
  vaciarCanvas('chartTopDolares', null);

  DashboardState.charts.topDolares = new Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels: d.labels,
      datasets: [{
        label: 'Facturación ($)',
        data: d.datos,
        backgroundColor: 'rgba(241, 196, 15, 0.85)',
        borderColor: '#f1c40f',
        borderWidth: 2,
        borderRadius: 6
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          ...TOOLTIP_BASE,
          callbacks: { label: ctx => '$' + ctx.parsed.x.toLocaleString('es-AR') }
        }
      },
      scales: {
        x: {
          beginAtZero: true,
          ticks: { color: TEMA_MUTED(), callback: v => '$' + (v / 1000000).toFixed(1) + 'M' },
          grid: { color: TEMA_GRID() }
        },
        y: { ticks: { color: TEMA_TXT(), font: { size: 10 } }, grid: { display: false } }
      }
    }
  });
}


function vaciarCanvas(canvasId, mensaje) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const cont = canvas.parentElement;
  let div = cont.querySelector('.chart-empty');
  if (mensaje) {
    if (!div) {
      div = document.createElement('div');
      div.className = 'chart-empty';
      cont.appendChild(div);
    }
    div.textContent = mensaje;
    div.style.display = 'flex';
  } else if (div) {
    div.style.display = 'none';
  }
}

function renderizarEntradasSalidas() {
  const canvas = document.getElementById('chartEntradasSalidas');
  if (!canvas) return;
  const d = DashboardState.modelo.charts.entradasSalidas;

  if (!d.labels.length) {
    vaciarCanvas('chartEntradasSalidas', 'Cargá el archivo de Movimientos de Stock para ver este gráfico.');
    return;
  }
  vaciarCanvas('chartEntradasSalidas', null);

  DashboardState.charts.entradasSalidas = new Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels: d.labels,
      datasets: [
        {
          label: 'Entradas',
          data: d.entradas,
          backgroundColor: 'rgba(0, 184, 148, 0.8)',
          borderColor: '#00b894',
          borderWidth: 2,
          borderRadius: 8
        },
        {
          label: 'Salidas',
          data: d.salidas,
          backgroundColor: 'rgba(214, 48, 49, 0.8)',
          borderColor: '#d63031',
          borderWidth: 2,
          borderRadius: 8
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'top', labels: { color: TEMA_TXT(), font: { weight: '600', size: 12 }, padding: 15 } },
        tooltip: {
          ...TOOLTIP_BASE,
          callbacks: { label: ctx => ctx.dataset.label + ': ' + ctx.parsed.y.toLocaleString('es-AR') + ' u.' }
        }
      },
      scales: {
        x: { ticks: { color: TEMA_MUTED(), font: { weight: '600' } }, grid: { color: TEMA_GRID() } },
        y: {
          beginAtZero: true,
          ticks: { color: TEMA_MUTED(), callback: v => v.toLocaleString('es-AR') },
          grid: { color: TEMA_GRID() }
        }
      },
      animation: { duration: 1000, easing: 'easeOutQuart' }
    }
  });
}

function renderizarDistribucionDepositos() {
  const canvas = document.getElementById('chartSucursales');
  if (!canvas) return;
  const d = DashboardState.modelo.charts.distribucionDepositos;

  if (!d.labels.length) {
    vaciarCanvas('chartSucursales', 'Cargá Movimientos de Stock y Precios de Costos para valorizar el stock.');
    return;
  }
  vaciarCanvas('chartSucursales', null);

  DashboardState.charts.sucursales = new Chart(canvas.getContext('2d'), {
    type: 'doughnut',
    data: {
      labels: d.labels,
      datasets: [{
        data: d.datos,
        backgroundColor: ['#f1c40f', TEMA_MUTED(), '#0984e3', '#00b894', '#d63031'],
        borderColor: '#ffffff',
        borderWidth: 3,
        hoverOffset: 10
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom', labels: { color: TEMA_TXT(), font: { weight: '600', size: 12 }, padding: 20 } },
        tooltip: {
          ...TOOLTIP_BASE,
          callbacks: {
            label: ctx => {
              const total = ctx.dataset.data.reduce((a, b) => a + b, 0);
              const pct = total ? (ctx.parsed / total * 100).toFixed(1) : 0;
              return `${ctx.label}: $${ctx.parsed.toLocaleString('es-AR')} (${pct}%)`;
            }
          }
        }
      },
      animation: { animateRotate: true, duration: 1000 }
    }
  });
}

function renderizarTopProductos() {
  const canvas = document.getElementById('chartTopProductos');
  if (!canvas) return;
  const d = DashboardState.modelo.charts.topProductos;

  if (!d.labels.length) {
    vaciarCanvas('chartTopProductos', 'Cargá el archivo de Ventas para ver este gráfico.');
    return;
  }
  vaciarCanvas('chartTopProductos', null);

  const etiquetaMetrica = d.metrica === 'litros' ? 'Litros'
    : d.metrica === 'unidades' ? 'Unidades' : 'Facturación ($)';

  DashboardState.charts.topProductos = new Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels: d.labels,
      datasets: [{
        label: etiquetaMetrica,
        data: d.datos,
        backgroundColor: 'rgba(241, 196, 15, 0.8)',
        borderColor: '#f1c40f',
        borderWidth: 2,
        borderRadius: 8
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          ...TOOLTIP_BASE,
          callbacks: {
            label: ctx => etiquetaMetrica + ': ' + ctx.parsed.x.toLocaleString('es-AR', { minimumFractionDigits: 2 })
          }
        }
      },
      scales: {
        x: {
          beginAtZero: true,
          ticks: {
            color: TEMA_MUTED(),
            callback: v => d.metrica === 'facturacion' ? '$' + (v / 1000000).toFixed(1) + 'M' : v.toLocaleString('es-AR')
          },
          grid: { color: TEMA_GRID() }
        },
        y: { ticks: { color: TEMA_TXT(), font: { size: 10 } }, grid: { display: false } }
      }
    }
  });
}

function renderizarTopMargen() {
  const canvas = document.getElementById('chartTopMargen');
  if (!canvas) return;
  const d = DashboardState.modelo.charts.margenProductos;

  if (!d.labels.length) {
    vaciarCanvas('chartTopMargen', 'Cargá Ventas y Precios de Costos para calcular márgenes.');
    return;
  }
  vaciarCanvas('chartTopMargen', null);

  DashboardState.charts.topMargen = new Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels: d.labels,
      datasets: [{
        label: 'Margen ($)',
        data: d.datos,
        backgroundColor: 'rgba(0, 184, 148, 0.8)',
        borderColor: '#00b894',
        borderWidth: 2,
        borderRadius: 8
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          ...TOOLTIP_BASE,
          callbacks: { label: ctx => 'Margen: $' + ctx.parsed.x.toLocaleString('es-AR') }
        }
      },
      scales: {
        x: {
          beginAtZero: true,
          ticks: { color: TEMA_MUTED(), callback: v => '$' + (v / 1000000).toFixed(1) + 'M' },
          grid: { color: TEMA_GRID() }
        },
        y: { ticks: { color: TEMA_TXT(), font: { size: 10 } }, grid: { display: false } }
      }
    }
  });
}

function renderizarComparativo() {
  const canvas = document.getElementById('chartComparativo');
  if (!canvas) return;
  const comp = DashboardState.modelo.charts.comparativoAnual;

  if (!comp.disponible) {
    vaciarCanvas('chartComparativo', 'El comparativo anual se habilitará cuando los datos incluyan más de un año.');
    return;
  }
  vaciarCanvas('chartComparativo', null);

  const paleta = [TEMA_MUTED(), '#f1c40f', '#0984e3', '#00b894'];
  DashboardState.charts.comparativo = new Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels: comp.labels,
      datasets: comp.datasets.map((ds, i) => ({
        label: ds.label,
        data: ds.datos,
        backgroundColor: paleta[i % paleta.length] + 'cc',
        borderColor: paleta[i % paleta.length],
        borderWidth: 2,
        borderRadius: 6
      }))
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'top', labels: { color: TEMA_TXT(), font: { weight: '600', size: 11 }, padding: 15 } },
        tooltip: {
          ...TOOLTIP_BASE,
          callbacks: { label: ctx => ctx.dataset.label + ': $' + ctx.parsed.y.toLocaleString('es-AR') }
        }
      },
      scales: {
        x: { ticks: { color: TEMA_MUTED(), font: { weight: '600' } }, grid: { color: TEMA_GRID() } },
        y: {
          beginAtZero: true,
          ticks: { color: TEMA_MUTED(), callback: v => '$' + (v / 1000000).toFixed(0) + 'M' },
          grid: { color: TEMA_GRID() }
        }
      }
    }
  });
}

function renderizarEvolucion() {
  const canvas = document.getElementById('chartEvolucion');
  if (!canvas) return;
  const d = DashboardState.modelo.charts.evolucion;

  if (!d.labels.length) {
    vaciarCanvas('chartEvolucion', 'Cargá el archivo de Ventas para ver este gráfico.');
    return;
  }
  vaciarCanvas('chartEvolucion', null);

  DashboardState.charts.evolucion = new Chart(canvas.getContext('2d'), {
    type: 'line',
    data: {
      labels: d.labels,
      datasets: [{
        label: 'Ventas',
        data: d.datos,
        borderColor: '#f1c40f',
        backgroundColor: 'rgba(241, 196, 15, 0.1)',
        borderWidth: 3,
        fill: true,
        tension: 0.4,
        pointBackgroundColor: '#f1c40f',
        pointBorderColor: TEMA_TXT(),
        pointRadius: 6,
        pointHoverRadius: 8
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { labels: { color: TEMA_TXT(), font: { weight: '600' } } },
        tooltip: {
          ...TOOLTIP_BASE,
          callbacks: { label: ctx => 'Ventas: $' + ctx.parsed.y.toLocaleString('es-AR') }
        }
      },
      scales: {
        x: { ticks: { color: TEMA_MUTED() }, grid: { color: TEMA_GRID() } },
        y: {
          beginAtZero: true,
          ticks: { color: TEMA_MUTED(), callback: v => '$' + (v / 1000000).toFixed(1) + 'M' },
          grid: { color: TEMA_GRID() }
        }
      }
    }
  });
}

function renderizarClasificacion() {
  const canvas = document.getElementById('chartClasificacion');
  if (!canvas) return;
  const d = DashboardState.modelo.charts.porClasificacion;

  if (!d.labels.length) {
    vaciarCanvas('chartClasificacion', 'Cargá el archivo de Ventas para ver este gráfico.');
    return;
  }
  vaciarCanvas('chartClasificacion', null);

  const pares = d.labels.map((l, i) => ({ l, v: d.datos[i] }))
    .sort((a, b) => b.v - a.v);
  const top = pares.slice(0, 6);
  const resto = pares.slice(6).reduce((s, p) => s + p.v, 0);
  if (resto > 0) top.push({ l: 'Otros', v: resto });

  DashboardState.charts.clasificacion = new Chart(canvas.getContext('2d'), {
    type: 'pie',
    data: {
      labels: top.map(p => p.l),
      datasets: [{
        data: top.map(p => p.v),
        backgroundColor: ['#f1c40f', '#00b894', '#0984e3', '#d63031', TEMA_MUTED(), '#fdcb6e', '#b2bec3'],
        borderColor: '#ffffff',
        borderWidth: 3,
        hoverOffset: 10
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom', labels: { color: TEMA_TXT(), font: { weight: '600', size: 11 }, padding: 15 } },
        tooltip: {
          ...TOOLTIP_BASE,
          callbacks: {
            label: ctx => {
              const total = ctx.dataset.data.reduce((a, b) => a + b, 0);
              const pct = total ? (ctx.parsed / total * 100).toFixed(1) : 0;
              return `${ctx.label}: $${ctx.parsed.toLocaleString('es-AR')} (${pct}%)`;
            }
          }
        }
      }
    }
  });
}

// ============================================
// FOOTER
// ============================================

function actualizarFooter() {
  const m = DashboardState.modelo;
  if (!m) return;
  const el = document.getElementById('footerPeriodo');
  if (el) {
    const mesesTxt = m.meses.length
      ? m.meses.map(x => x.label).join(', ')
      : 'sin datos';
    el.textContent = `📅 Período analizado: ${mesesTxt}`;
  }
  const upd = document.getElementById('footerActualizacion');
  if (upd) {
    upd.textContent = `🔄 Última actualización: ${new Date().toLocaleString('es-AR')} | Generado por Marzialetty Analitic v2.2`;
  }
}

// ============================================
// UTILIDADES
// ============================================

function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func.apply(this, args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

console.log('✅ dashboard.js cargado correctamente');
