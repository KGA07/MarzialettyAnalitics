// ============================================
// COMUN.JS - UTILIDADES COMPARTIDAS DEL PORTAL
// Marzialetty Analitic
// Cargar SIEMPRE antes del JS de cada módulo.
// ============================================

'use strict';

(function () {

  // ============================================
  // IDENTIDAD DE BUILD (la usa el export, el PDF y el chip visual)
  // ============================================
  window.MA_VERSION = '3.5';
  window.MA_BUILD = 'ago 2026';

  // Chip discreto de versión en pantalla (no se imprime).
  // Guard de entorno: en Node/headless puede haber un document parcial.
  function chipVersion() {
    if (typeof document === 'undefined') return;
    if (typeof document.createElement !== 'function' || !document.body) return;
    if (document.getElementById('maChipVersion')) return;
    const chip = document.createElement('div');
    chip.id = 'maChipVersion';
    chip.className = 'ma-chip-version';
    chip.textContent = 'v' + window.MA_VERSION + ' · ' + window.MA_BUILD;
    document.body.appendChild(chip);
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', chipVersion);
    } else {
      chipVersion();
    }
  }

  // ============================================
  // SKELETONS: estados de carga mientras se procesa un archivo.
  // window.skeleton(mostrar, ['kpiSection','chartsSection'])
  // ============================================
  window.skeleton = function (mostrar, ids) {
    (ids || []).forEach(id => {
      const cont = document.getElementById(id);
      if (!cont) return;
      let skl = cont.querySelector('.ma-skl-wrap');
      if (mostrar) {
        if (skl) return;
        skl = document.createElement('div');
        skl.className = 'ma-skl-wrap';
        skl.innerHTML =
          '<div class="ma-skl fila">' +
          '<div class="ma-skl caja"></div><div class="ma-skl caja"></div>' +
          '<div class="ma-skl caja"></div><div class="ma-skl caja"></div></div>' +
          '<div class="ma-skl fila ancha"><div class="ma-skl bloque"></div></div>';
        cont.appendChild(skl);
      } else if (skl) {
        skl.remove();
      }
    });
  };


  // --------------------------------------------
  // MENÚ MÓVIL (funciona en todas las páginas)
  // --------------------------------------------
  function initMenuMovil() {
    const btn = document.getElementById('mobileMenuBtn');
    const nav = document.getElementById('mainNav');
    if (!btn || !nav) return;

    const toggle = () => {
      const abierto = nav.classList.toggle('nav-abierto');
      btn.setAttribute('aria-expanded', abierto ? 'true' : 'false');
    };

    if (!btn.dataset.listo) {
      btn.dataset.listo = '1';
      btn.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
      document.addEventListener('click', (e) => {
        if (nav.classList.contains('nav-abierto') && !nav.contains(e.target) && e.target !== btn) {
          nav.classList.remove('nav-abierto');
          btn.setAttribute('aria-expanded', 'false');
        }
      });
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && nav.classList.contains('nav-abierto')) {
          nav.classList.remove('nav-abierto');
          btn.setAttribute('aria-expanded', 'false');
        }
      });
    }
  }

  // --------------------------------------------
  // ESCAPE HTML (anti-XSS)
  // --------------------------------------------
  window.escapeHTML = function (str) {
    if (str === null || str === undefined) return '';
    if (typeof str !== 'string') str = String(str);
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  };

  // Atributo seguro para value="..." en <option>
  window.attrSeguro = function (v) {
    return escapeHTML(v);
  };

  // --------------------------------------------
  // LLENAR <select> DE FORMA SEGURA (anti-XSS)
  // Crea opciones por DOM: textContent escapa solo,
  // y .value conserva el dato crudo para comparar.
  // --------------------------------------------
  window.llenarSelect = function (sel, valores, etiquetaTodos = 'Todos') {
    if (!sel) return;
    sel.innerHTML = '';
    const optTodos = document.createElement('option');
    optTodos.value = '';
    optTodos.textContent = etiquetaTodos;
    sel.appendChild(optTodos);
    [...new Set(valores.filter(v => v !== null && v !== undefined && String(v).trim() !== ''))]
      .sort((a, b) => String(a).localeCompare(String(b), 'es'))
      .forEach(v => {
        const o = document.createElement('option');
        o.value = v;
        o.textContent = v;
        sel.appendChild(o);
      });
  };

  // --------------------------------------------
  // FECHAS Y NÚMEROS
  // --------------------------------------------
  // Convierte Date | "DD/MM/YYYY" | "DD/MM/YY" -> "YYYY-MM-DD"
  window.parseFechaISO = function (fecha) {
    if (!fecha) return '';
    if (fecha instanceof Date && !isNaN(fecha.getTime())) {
      const y = fecha.getFullYear();
      const m = String(fecha.getMonth() + 1).padStart(2, '0');
      const d = String(fecha.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    if (typeof fecha === 'string' && fecha.includes('/')) {
      const parts = fecha.split('/');
      if (parts.length === 3) {
        let y = parts[2].trim();
        if (y.length === 2) y = '20' + y;
        return `${y}-${parts[1].trim().padStart(2, '0')}-${parts[0].trim().padStart(2, '0')}`;
      }
    }
    return typeof fecha === 'string' ? fecha.trim() : '';
  };

  // Números estilo argentino: "1234,5" | "$ 1.234,50" -> number
  window.parseNumeroAR = function (val) {
    if (val === null || val === undefined || val === '') return 0;
    if (typeof val === 'number') return isFinite(val) ? val : 0;
    let s = String(val).replace(/[$\s\u00a0]/g, '');
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    const n = parseFloat(s);
    return isFinite(n) ? n : 0;
  };

  // Devuelve el primer valor no vacío de la fila probando varios encabezados.
  // Así los módulos aceptan tanto los Excel de Tango como los que este
  // portal exporta (round-trip: descargar y volver a subir).
  window.colDe = function (row, aliases) {
    for (let i = 0; i < aliases.length; i++) {
      const v = row[aliases[i]];
      if (v !== undefined && v !== null && String(v).trim() !== '') return v;
    }
    return '';
  };

  // Texto normalizado (sin acentos, minúsculas) para comparar encabezados
  window.normTxt = function (v) {
    return String(v == null ? '' : v)
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/\s+/g, ' ').trim();
  };

  // Buscador universal de columnas: prueba candidatos normalizados
  // (coincidencia exacta primero, luego por inclusión) y permite excluir
  // falsos amigos. Ej: colDeSmart(row, ['Total', 'Total ($)'], ['total costos'])
  window.colDeSmart = function (row, candidatos, excluir) {
    const nt = window.normTxt;
    const excl = (excluir || []).map(nt);
    const clavesNorm = Object.keys(row).map((k) => ({ k, n: nt(k) }));
    const valorEn = (k) => {
      const v = row[k];
      return (v !== undefined && v !== null && String(v).trim() !== '') ? v : '';
    };
    for (const c of candidatos) {
      const cn = nt(c);
      const hit = clavesNorm.find((x) => x.n === cn && !excl.includes(x.n));
      if (hit) { const v = valorEn(hit.k); if (v !== '') return v; }
    }
    for (const c of candidatos) {
      const cn = nt(c);
      if (!cn) continue;
      const hit = clavesNorm.find((x) => x.n.includes(cn) && !excl.some((e) => x.n.includes(e)));
      if (hit) { const v = valorEn(hit.k); if (v !== '') return v; }
    }
    return '';
  };

  // Formateadores: respetan moneda y decimales elegidos en Configuración (B3).
  // Con las preferencias por defecto el resultado es idéntico al histórico.
  window.fmtMiles = function (n, decimales) {
    let d = decimales;
    if (d === undefined || d === null) {
      try { d = (window.MA_Prefs && MA_Prefs.get('decimales')) ?? 2; } catch (e) { d = 2; }
    }
    return Number(n || 0).toLocaleString('es-AR', { maximumFractionDigits: d });
  };

  window.fmtMoneda = function (n, decimales) {
    let simb = '$';
    try { simb = (window.MA_Prefs && MA_Prefs.get('moneda')) || '$'; } catch (e) { /* noop */ }
    return simb + fmtMiles(n, decimales);
  };

  // Nombre del negocio para informes (B1): default "Marzialetty"
  window.maNombreNegocio = function () {
    try { return (window.MA_Prefs && MA_Prefs.get('negocio')) || 'Marzialetty'; }
    catch (e) { return 'Marzialetty'; }
  };

  // Nombre de archivo con prefijo opcional (B6)
  window.maNombreArchivo = function (base) {
    let prefijo = '';
    try { prefijo = ((window.MA_Prefs && MA_Prefs.get('excelPrefijo')) || '').trim(); } catch (e) { /* noop */ }
    return prefijo ? (prefijo + '_' + base) : base;
  };

  // --------------------------------------------
  // FILTROS: vincular listeners UNA sola vez
  // (evita N archivos cargados = N x ejecuciones)
  // --------------------------------------------
  window.vincularFiltrosUnaVez = function (ids, handler, marca = 'ma-filtro-listo') {
    ids.forEach(id => {
      const el = document.getElementById(id);
      // data- via setAttribute: las claves de .dataset no admiten guiones
      const atributo = 'data-' + marca;
      if (el && !el.hasAttribute(atributo)) {
        el.setAttribute(atributo, '1');
        el.addEventListener('change', handler);
        el.addEventListener('input', handler);
      }
    });
  };

  // --------------------------------------------
  // GUARDIA DE LIBRERÍAS CDN
  // Uso: if (!libreriaLista('XLSX')) return;
  // --------------------------------------------
  window.libreriaLista = function (nombre) {
    if (typeof window[nombre] !== 'undefined') return true;
    alert('⚠️ No se pudo cargar la librería ' + nombre + '.\nVerificá tu conexión a internet y recargá la página.');
    return false;
  };

  // --------------------------------------------
  // DESCARGA DE BLOB (Excel/PDF) unificada
  // Cada export queda anotado en el registro de actividad (E3)
  // --------------------------------------------
  window.descargarBlob = function (blob, nombreArchivo) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nombreArchivo;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    try {
      if (window.Persistencia && Persistencia.registrarLog) {
        Persistencia.registrarLog('Export', String(nombreArchivo || 'archivo'));
      }
    } catch (e) { /* el log nunca rompe la descarga */ }
  };

  // --------------------------------------------
  // SERVICE WORKER (PWA - cache offline)
  // Solo en https o localhost
  // --------------------------------------------
  function initServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => { /* silencioso */ });
    });
  }

  // ============================================
  // TEMA CLARO / OSCURO (U1)
  // Persiste en localStorage y emite 'tema-cambiado'
  // ============================================
  function aplicarTema(tema) {
    document.documentElement.dataset.theme = tema;
    try { localStorage.setItem('ma_tema', tema); } catch (e) { /* modo privado */ }
  }

  window.temaActual = function () {
    return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  };

  // Colores para opciones de Chart.js según el tema activo
  window.temaGraficos = function () {
    const oscuro = window.temaActual() === 'dark';
    return oscuro
      ? { texto: '#dfe6e9', muted: '#a7b4b9', grid: 'rgba(255,255,255,0.09)' }
      : { texto: '#2d3436', muted: '#636e72', grid: 'rgba(223, 230, 233, 0.5)' };
  };

  // Atajos globales usados por TODOS los módulos al armar sus gráficos
  window.TEMA_TXT = function () { return window.temaGraficos().texto; };
  window.TEMA_MUTED = function () { return window.temaGraficos().muted; };
  window.TEMA_GRID = function () { return window.temaGraficos().grid; };

  function alternarTema() {
    const nuevo = window.temaActual() === 'dark' ? 'light' : 'dark';
    aplicarTema(nuevo);
    actualizarIconoTema();
    window.dispatchEvent(new CustomEvent('tema-cambiado', { detail: { tema: nuevo } }));
  }

  function actualizarIconoTema() {
    const btn = document.getElementById('temaToggle');
    if (!btn) return;
    const oscuro = window.temaActual() === 'dark';
    btn.setAttribute('aria-label', oscuro ? 'Activar modo claro' : 'Activar modo oscuro');
    btn.title = oscuro ? 'Modo claro' : 'Modo oscuro';
    btn.innerHTML = oscuro
      ? '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>'
      : '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
  }

  function initTema() {
    // Tema inicial: guardado o preferencia del sistema (aplicado también en <head>)
    let guardado = null;
    try { guardado = localStorage.getItem('ma_tema'); } catch (e) { /* noop */ }
    if (!guardado) {
      guardado = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)
        ? 'dark' : 'light';
    }
    aplicarTema(guardado);

    // Botón flotante junto al menú (funciona en todas las páginas)
    const header = document.querySelector('.header-container');
    if (header && !document.getElementById('temaToggle')) {
      const btn = document.createElement('button');
      btn.id = 'temaToggle';
      btn.className = 'tema-toggle';
      btn.addEventListener('click', alternarTema);
      header.insertBefore(btn, header.querySelector('.main-nav'));
      actualizarIconoTema();
    }
  }

  // Aplicar tema lo antes posible (el <head> de cada página también lo hace)
  aplicarTema((function () {
    try { return localStorage.getItem('ma_tema'); } catch (e) { return null; }
  })() || (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));

  // ============================================
  // OVERLAY DE CARGA CON PROGRESO (U4)
  // ============================================
  let overlayCarga = null;

  function asegurarOverlay() {
    if (overlayCarga && document.body.contains(overlayCarga)) return overlayCarga;
    overlayCarga = document.createElement('div');
    overlayCarga.id = 'overlayCarga';
    overlayCarga.innerHTML =
      '<div class="overlay-carga-caja">' +
      '<div class="overlay-carga-spinner"></div>' +
      '<div class="overlay-carga-texto">Procesando...</div>' +
      '<div class="overlay-carga-barra"><div class="overlay-carga-llenado"></div></div>' +
      '</div>';
    document.body.appendChild(overlayCarga);
    return overlayCarga;
  }

  window.mostrarCarga = function (texto) {
    const ov = asegurarOverlay();
    ov.querySelector('.overlay-carga-texto').textContent = texto || 'Procesando...';
    ov.querySelector('.overlay-carga-llenado').style.width = '0%';
    ov.classList.add('visible');
  };

  window.progresoCarga = function (pct, texto) {
    if (!overlayCarga) return;
    const llenado = overlayCarga.querySelector('.overlay-carga-llenado');
    llenado.style.width = Math.max(0, Math.min(100, pct)) + '%';
    if (texto) overlayCarga.querySelector('.overlay-carga-texto').textContent = texto;
  };

  window.ocultarCarga = function () {
    if (overlayCarga) overlayCarga.classList.remove('visible');
  };

  // ============================================
  // MAPEADOR UNIVERSAL DE FILA DE VENTA
  // Una sola implementación para las páginas Ventas y Costos: reconoce
  // los reportes de Tango, la planilla maestra y los Excel que este
  // portal exporta ('Producto', 'Total Ventas', 'Litros/Unidad', etc.).
  // ============================================
  window.filaVenta = function (row) {
    const col = window.colDeSmart, num = window.parseNumeroAR, iso = window.parseFechaISO;
    const descAdic = num(col(row,
      ['Litros/Unidad', 'Litros por Unidad', 'Descripción Adicional', 'Desc. Adicional'], []));
    const litrosBruto = col(row, ['Litros Totales', 'Litros'], []);
    const litrosExplicito = litrosBruto === '' ? NaN : Number(litrosBruto);
    const cantidad = num(col(row, ['Cantidad', 'Unidades'], []));
    const total = num(col(row,
      ['Total ($)', 'Total $', 'Facturación ($)', 'Facturación', 'Importe Total', 'Total Ventas', 'Total'], 
      ['total costos', 'total costo', 'precio venta unit', 'precio costo unit', 'margen %', '% del total']));
    return {
      codigo: String(col(row, ['Cód. Artículo', 'Cod. Artículo', 'Código de artículo', 'Código'], [])).trim(),
      descripcion: String(col(row, ['Descripción', 'Producto'], [])),
      descAdicional: descAdic,
      cantidad: cantidad,
      litros: isFinite(litrosExplicito) ? litrosExplicito : descAdic * cantidad,
      total: total,
      cliente: String(col(row, ['Razón Social', 'Razon Social', 'Cliente'], [])).trim(),
      clasificacion: String(col(row, ['Clasificación'], [])).trim(),
      fecha: iso(col(row, ['Fecha de emisión', 'Fecha de emision', 'Fecha'], [])) || '',
      tipo: String(col(row, ['Tipo de comprobante', 'Tipo Comp.', 'Tipo de Comp.', 'Tipo'], [])).trim(),
      nroComprobante: String(col(row, ['Nro. comprobante', 'Nro. comp.', 'Nro. Comp.', 'N_COMP', 'Nro Comp.'], [])).trim()
    };
  };


  // ============================================
  // LECTURA DE EXCEL EN WEB WORKER (U5)
  // Devuelve { hojas: [{ nombre, aoa }] } usando un worker;
  // si no hay soporte, cae al hilo principal con XLSX global.
  // enFase(texto, pct|null) recibe avisos de progreso.
  // ============================================
  window.leerExcelGrande = function (file, enFase) {
    enFase = enFase || function () {};
    const anotar = (ok, extra) => {
      try {
        if (window.Persistencia && Persistencia.registrarLog) {
          Persistencia.registrarLog(ok ? 'Importación' : 'Error de importación',
            '"' + file.name + '"' + (extra ? ' · ' + extra : ''));
        }
      } catch (e) { /* noop */ }
    };
    return new Promise((resolve, reject) => {
      let worker = null;
      try {
        worker = new Worker('/js/xlsx-worker.js');
      } catch (e) {
        worker = null;
      }

      file.arrayBuffer().then((buffer) => {
        if (!worker) {
          // Respaldo: hilo principal
          enFase('Leyendo archivo...', null);
          setTimeout(() => {
            try {
              if (typeof XLSX === 'undefined') throw new Error('Librería SheetJS no disponible.');
              const wb = XLSX.read(new Uint8Array(buffer), { type: 'array', cellDates: true });
              const hojas = wb.SheetNames.map(nombre => ({
                nombre,
                aoa: XLSX.utils.sheet_to_json(wb.Sheets[nombre], { header: 1, raw: true, defval: null })
              }));
              anotar(true, hojas.length + (hojas.length === 1 ? ' hoja' : ' hojas'));
              resolve({ hojas });
            } catch (err) { anotar(false); reject(err); }
          }, 30);
          return;
        }
        enFase('Leyendo "' + file.name + '" en segundo plano...', null);
        worker.onmessage = (ev) => {
          worker.terminate();
          if (ev.data && ev.data.ok) {
            anotar(true, ev.data.hojas.length + (ev.data.hojas.length === 1 ? ' hoja' : ' hojas'));
            resolve({ hojas: ev.data.hojas });
          }
          else {
            anotar(false);
            reject(new Error(ev.data && ev.data.error ? ev.data.error : 'Error desconocido del lector.'));
          }
        };
        worker.onerror = (ev) => {
          worker.terminate();
          anotar(false);
          reject(new Error('El lector en segundo plano falló: ' + (ev.message || 'error')));
        };
        worker.postMessage({ buffer }, [buffer]);
      }).catch((e) => { anotar(false); reject(e); });
    });
  };

  // ============================================
  // ONBOARDING PRIMERA VISITA (U6)
  // Modal de 3 pasos; se marca como visto en localStorage.
  // ============================================
  const PASOS_ONBOARDING = [
    {
      icono: '📁',
      titulo: '1 · Cargá tus archivos',
      texto: 'Entrá al módulo Dashboard y arrastrá los exports de Tango: Ventas, Movimientos de Stock y Precios de Costos. El sistema detecta el tipo automáticamente y calcula litros por envase.'
    },
    {
      icono: '📊',
      titulo: '2 · Explorá tu reporte',
      texto: 'KPIs, comparativos por sucursal y alertas automáticas se generan solos. Usá los filtros de período y sucursal, y exportá todo a Excel o PDF cuando lo necesites.'
    },
    {
      icono: '💬',
      titulo: '3 · Preguntale al asistente',
      texto: 'El botón amarillo abre un chat que conoce tus números cargados: preguntale qué vender, qué reponer o cómo cerró el mes, sin buscar en planillas.'
    }
  ];

  function mostrarOnboarding() {
    let visto = null;
    try { visto = localStorage.getItem('ma_onboarding_visto'); } catch (e) { /* noop */ }
    if (visto) return;

    const fondo = document.createElement('div');
    fondo.id = 'onboardingFondo';
    let paso = 0;

    function pintar() {
      const p = PASOS_ONBOARDING[paso];
      fondo.innerHTML =
        '<div class="onboarding-caja" role="dialog" aria-modal="true" aria-label="Guía rápida">' +
        '<button class="onboarding-cerrar" aria-label="Cerrar">&times;</button>' +
        '<div class="onboarding-icono">' + p.icono + '</div>' +
        '<h3 class="onboarding-titulo">' + p.titulo + '</h3>' +
        '<p class="onboarding-texto">' + p.texto + '</p>' +
        '<div class="onboarding-puntos">' +
        PASOS_ONBOARDING.map((_, i) => '<span class="' + (i === paso ? 'activo' : '') + '"></span>').join('') +
        '</div>' +
        '<div class="onboarding-botones">' +
        (paso > 0 ? '<button class="btn-onb secundario" data-acc="prev">Anterior</button>' : '') +
        '<button class="btn-onb primario" data-acc="' + (paso < PASOS_ONBOARDING.length - 1 ? 'next' : 'fin') + '">' +
        (paso < PASOS_ONBOARDING.length - 1 ? 'Siguiente' : '¡Empecemos!') + '</button>' +
        '</div></div>';
    }

    function cerrar() {
      fondo.remove();
      try { localStorage.setItem('ma_onboarding_visto', String(Date.now())); } catch (e) { /* noop */ }
    }

    fondo.addEventListener('click', (e) => {
      if (e.target === fondo) return cerrar();
      const acc = e.target.dataset && e.target.dataset.acc;
      if (e.target.classList.contains('onboarding-cerrar')) return cerrar();
      if (acc === 'prev') { paso--; pintar(); }
      else if (acc === 'next') { paso++; pintar(); }
      else if (acc === 'fin') cerrar();
    });

    pintar();
    document.body.appendChild(fondo);
  }

  document.addEventListener('DOMContentLoaded', initMenuMovil);
  document.addEventListener('DOMContentLoaded', initTema);
  document.addEventListener('DOMContentLoaded', mostrarOnboarding);
  initServiceWorker();

})();
