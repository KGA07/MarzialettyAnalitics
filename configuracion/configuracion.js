// ============================================
// CONFIGURACION.JS - Marzialetty Analitic
// Centro de preferencias y administración de datos:
//  · Copias de seguridad completas y solo-preferencias (A1/A2/G2)
//  · Vista previa, export suelto y snapshots por sección (A3/A4/A7)
//  · Espacio real + protección del almacenamiento (A5/A6)
//  · Deshacer borrados (A9) · Chats individuales (C4/C5)
//  · Identidad de informes y formato (B1/B2/B3/B6)
//  · Asistente IA: conexión, modelo, tono, memoria (C1/C2/C3/C6)
//  · Apariencia: tamaño, contraste, animaciones (D1/D2/D3)
//  · Diagnóstico, actualización y reporte (E1/E2/E5) · Actividad (E3)
//  · Privacidad transparente y modo privado (F2/F3)
// ============================================

(function () {
  'use strict';

  const DASH_PREFIX = 'marzialetty_dash_';
  const CLAVES_DASH = [
    { clave: 'ventas_v1', nombre: 'Ventas' },
    { clave: 'movimientos_v1', nombre: 'Movimientos de stock' },
    { clave: 'costos_v1', nombre: 'Costos' }
  ];
  const NOMBRES_CHAT = {
    chat_dashboard: 'Dashboard',
    chat_ventas: 'Ventas',
    chat_costos: 'Costos',
    chat_stock: 'Stock',
    chat_inicio: 'Inicio'
  };
  const SECCIONES_DATOS = ['ventas', 'stock', 'costos'];
  const TEXTO_PREF = {
    preguntar: 'preguntar cada vez',
    auto: 'restaurar automáticamente',
    nunca: 'no ofrecer restaurar'
  };
  const CHANGELOG = [
    {
      v: 'v3.5', items: [
        'Centro único de preferencias con migración automática.',
        'Copias de seguridad completas (.json) y restauración validada; también solo preferencias.',
        'Vista previa de los datasets, export individual y snapshots con nombre por sección.',
        'Barra de espacio real y botón para proteger los datos del navegador.',
        'PDF ejecutivos con nombre de negocio y logo propios; opciones de hallazgos, orientación y KPIs.',
        'Moneda y decimales configurables; prefijo de archivos Excel; filas por página.',
        'Asistente IA: punto de conexión, modelo rápido/completo, tono y memoria configurables.',
        'Conversaciones con borrado y descarga individual.',
        'Tamaño de letra, alto contraste y menos animaciones; atajos de teclado Alt+I/V/C/S/D/P.',
        'Panel de diagnóstico, forzar actualización, reporte de problema y registro de actividad.',
        'Tarjeta de privacidad transparente y modo privado temporal.'
      ]
    },
    {
      v: 'v3.4', items: [
        'Página de Configuración propia: gestión de lo guardado, tema claro/oscuro/sistema',
        'y preferencia de qué hacer al iniciar las secciones.'
      ]
    },
    {
      v: 'v3.3', items: [
        'El chat recuerda la conversación tras recargar.',
        'PDF ejecutivo de texto real en las 4 secciones y export consolidado desde el Dashboard.',
        'Tablas con búsqueda y orden por columna; esqueletos de carga; puntos verdes de datos.',
        'Funcionamiento completo sin conexión (service worker con precache).'
      ]
    },
    {
      v: 'v3.2', items: [
        'Parser universal de ventas (Tango, maestra o exports propios) compartido por Ventas y Costos.',
        'Validación anti-ceros: siempre avisa qué columnas detectó.'
      ]
    },
    {
      v: 'v3.0 – v3.1', items: [
        'Los módulos aceptan encabezados de Tango y de los Excel del portal (round-trip).',
        'Hoja Indicadores en todos los exports; hotfix de caché del parser.'
      ]
    }
  ];

  // --------------------------------------------
  // Utilidades
  // --------------------------------------------
  function $(sel) { return document.querySelector(sel); }

  function pref(clave, def) {
    try { return (window.MA_Prefs && MA_Prefs.get(clave)) ?? def; } catch (e) { return def; }
  }

  function fmtNum(n) { return Number(n || 0).toLocaleString('es-AR'); }

  function fmtFecha(iso) {
    try {
      return new Date(iso).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });
    } catch (e) { return ''; }
  }

  function fmtBytes(b) {
    if (!b || b < 0) return '0 KB';
    if (b < 1024 * 1024) return Math.max(1, Math.round(b / 1024)) + ' KB';
    if (b < 1024 * 1024 * 1024) return (b / (1024 * 1024)).toFixed(1).replace('.', ',') + ' MB';
    return (b / (1024 * 1024 * 1024)).toFixed(2).replace('.', ',') + ' GB';
  }

  function escapeHTML(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function tamanoKB(valor) {
    let texto = '';
    try { texto = JSON.stringify(valor) || ''; } catch (e) { return 0; }
    return Math.max(1, Math.round((texto.length * 2) / 1024));
  }

  // Aviso simple flotante
  let _avisoTimer = null;
  function aviso(msg, tipo) {
    const el = $('#cfgEstado');
    if (!el) return;
    el.className = 'cfg-aviso' + (tipo === 'error' ? ' error' : '');
    el.textContent = msg;
    void el.offsetWidth;
    el.classList.add('visible');
    clearTimeout(_avisoTimer);
    _avisoTimer = setTimeout(() => el.classList.remove('visible'), 4200);
  }

  // Aviso con acción (A9 deshacer): visible 10 segundos
  function avisoConAccion(msg, textoBoton, cb, ms) {
    const el = $('#cfgEstado');
    if (!el) { if (confirm(msg + '\n\n' + textoBoton + '?')) cb(); return; }
    clearTimeout(_avisoTimer);
    el.className = 'cfg-aviso visible';
    el.innerHTML = '';
    const span = document.createElement('span');
    span.textContent = msg;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-sm cfg-btn-deshacer';
    btn.textContent = textoBoton;
    btn.addEventListener('click', () => {
      clearTimeout(_avisoTimer);
      el.classList.remove('visible');
      cb();
    });
    el.appendChild(span);
    el.appendChild(btn);
    _avisoTimer = setTimeout(() => el.classList.remove('visible'), ms || 10000);
  }

  // Descripción legible de un registro guardado por sección
  function describir(clave, v) {
    if (Array.isArray(v)) {
      return fmtNum(v.length) + (clave === 'stock' ? ' movimientos' : ' filas');
    }
    if (v && typeof v === 'object') {
      const partes = [];
      if (Array.isArray(v.v)) partes.push(fmtNum(v.v.length) + ' filas de ventas');
      if (Array.isArray(v.c)) partes.push(fmtNum(v.c.length) + ' productos');
      else if (v.c && typeof v.c === 'object') partes.push(fmtNum(Object.keys(v.c).length) + ' productos con costos');
      return partes.join(' · ') || 'datos guardados';
    }
    return 'datos guardados';
  }

  // Estado de los datos propios del Dashboard (localStorage)
  function leerDashboardRaw() {
    const items = [];
    try {
      CLAVES_DASH.forEach(function (d) {
        const raw = localStorage.getItem(DASH_PREFIX + d.clave);
        if (!raw) return;
        items.push({ clave: d.clave, nombre: d.nombre, raw: raw });
      });
    } catch (e) { /* sin localStorage */ }
    return items;
  }

  function leerDashboard() {
    const presentes = [];
    let bytes = 0;
    const items = leerDashboardRaw();
    items.forEach(function (d) {
      presentes.push(d.nombre.toLowerCase());
      bytes += d.raw.length * 2;
    });
    return {
      hayDatos: presentes.length > 0,
      detalle: presentes.length ? presentes.join(', ') : '',
      kb: Math.max(1, Math.round(bytes / 1024)),
      items: items
    };
  }

  // --------------------------------------------
  // Modal genérico (vista previa A3 / snapshots A4) con foco gestionado (G4)
  // --------------------------------------------
  let _modalFocoPrevio = null;
  function cerrarModal() {
    const m = document.getElementById('cfgModal');
    if (m) m.remove();
    if (_modalFocoPrevio && document.contains(_modalFocoPrevio)) {
      try { _modalFocoPrevio.focus(); } catch (e) { /* noop */ }
    }
    _modalFocoPrevio = null;
  }

  function abrirModal(titulo, nodoContenido) {
    cerrarModal();
    _modalFocoPrevio = document.activeElement;
    const fondo = document.createElement('div');
    fondo.id = 'cfgModal';
    fondo.className = 'cfg-modal-fondo';
    fondo.innerHTML =
      '<div class="cfg-modal" role="dialog" aria-modal="true" aria-label="' + escapeHTML(titulo) + '">' +
      '<div class="cfg-modal-head"><h3>' + escapeHTML(titulo) + '</h3>' +
      '<button type="button" class="cfg-modal-cerrar" aria-label="Cerrar">&times;</button></div>' +
      '<div class="cfg-modal-cuerpo"></div></div>';
    fondo.querySelector('.cfg-modal-cuerpo').appendChild(nodoContenido);
    fondo.addEventListener('click', (e) => { if (e.target === fondo) cerrarModal(); });
    fondo.querySelector('.cfg-modal-cerrar').addEventListener('click', cerrarModal);
    document.addEventListener('keydown', function esc(e) {
      if (e.key === 'Escape') { cerrarModal(); document.removeEventListener('keydown', esc); }
    });
    document.body.appendChild(fondo);
    fondo.querySelector('.cfg-modal-cerrar').focus();
    return fondo;
  }

  // --------------------------------------------
  // Cuota de almacenamiento (A5) + protección (A6)
  // --------------------------------------------
  async function initCuota() {
    const cont = $('#cfgCuota');
    if (!cont) return;
    if (!navigator.storage || !navigator.storage.estimate) { cont.hidden = true; return; }
    try {
      const est = await navigator.storage.estimate();
      const uso = est.usage || 0, total = est.quota || 0;
      $('#cuotaTexto').textContent = 'Este portal ocupa ' + fmtBytes(uso) +
        (total ? ' del espacio disponible (' + fmtBytes(total) + ')' : '') + '.';
      if (total) {
        const pct = Math.min(100, (uso / total) * 100);
        const llenado = $('#cuotaLlenado');
        llenado.style.width = Math.max(1.5, pct) + '%';
        llenado.classList.toggle('lleno', pct > 80);
      }
      cont.hidden = false;

      // A6: persistencia del almacenamiento
      const btn = $('#btnPersistir');
      if (btn && navigator.storage.persist && navigator.storage.persisted) {
        const yaPersiste = await navigator.storage.persisted();
        pintarPersistir(btn, yaPersiste);
        btn.onclick = async () => {
          try {
            const concedido = await navigator.storage.persist();
            pintarPersistir(btn, concedido);
            aviso(concedido
              ? '🛡️ Listo: el navegador protegerá estos datos aunque falte espacio.'
              : 'El navegador no concedió la protección por ahora (usá el portal con más frecuencia e intentá de nuevo).');
          } catch (e) {
            aviso('No se pudo pedir la protección del almacenamiento.', 'error');
          }
        };
      } else if (btn) {
        btn.hidden = true;
      }
    } catch (e) { cont.hidden = true; }
  }

  function pintarPersistir(btn, concedido) {
    btn.hidden = false;
    btn.disabled = !!concedido;
    btn.textContent = concedido ? '✔ Datos protegidos' : '🛡️ Proteger mis datos';
    btn.title = concedido
      ? 'El navegador ya marcó estos datos como persistentes.'
      : 'Le pide al navegador no borrar los datos del portal por falta de espacio.';
  }

  // --------------------------------------------
  // Tarjetas de almacenamiento
  // --------------------------------------------
  function tarjetaHTML(t) {
    const conDatos = !!t.detalle;
    return (
      '<div class="storage-card" data-id="' + t.id + '">' +
      '<div class="sc-head"><span class="sc-icono">' + t.icono + '</span>' +
      '<span class="sc-nombre">' + escapeHTML(t.nombre) + '</span></div>' +
      '<span class="storage-badge ' + (conDatos ? 'con-datos">Con datos' : 'vacio">Vacío') + '</span>' +
      '<div class="sc-detalle">' + (conDatos ? escapeHTML(t.detalle) : 'Sin datos cargados todavía.') + '</div>' +
      '<div class="sc-fecha">' + (t.fecha ? 'Guardados: ' + t.fecha : '') + '</div>' +
      '<div class="sc-acciones">' +
      (t.acciones || '') +
      (conDatos
        ? '<button type="button" class="btn btn-secondary btn-sm" data-ver="' + t.id + '">👁 Ver</button>' +
          '<button type="button" class="btn btn-secondary btn-sm" data-snap="' + t.id + '" title="Guardar una copia nombrada de estos datos">📸</button>' +
          '<button type="button" class="btn btn-danger btn-sm" data-borrar="' + t.id + '">🗑</button>'
        : '') +
      '</div></div>'
    );
  }

  const BTN_EXPORTAR = '<button type="button" class="btn btn-secondary btn-sm" data-exportar="ID" title="Descargar estos datos como archivo .json">⬇️</button>';

  async function renderTarjetas() {
    const grid = $('#storageGrid');
    if (!grid || !window.Persistencia || !Persistencia.disponible()) {
      if (grid) grid.innerHTML = '<div class="cfg-cargando">Este navegador no soporta almacenamiento local.</div>';
      return;
    }
    grid.innerHTML = '<div class="cfg-cargando">Consultando almacenamiento…</div>';

    let resultados;
    try {
      resultados = await Promise.all([
        Persistencia.leer('ventas'),
        Persistencia.leer('stock'),
        Persistencia.leer('costos'),
        Persistencia.claves('chats')
      ]);
    } catch (e) {
      grid.innerHTML = '<div class="cfg-cargando">No se pudo consultar el almacenamiento.</div>';
      return;
    }

    const regs = { ventas: resultados[0], stock: resultados[1], costos: resultados[2] };
    const chatsClaves = resultados[3] || [];

    const tarjetas = [
      {
        id: 'ventas', icono: '💰', nombre: 'Ventas',
        detalle: regs.ventas ? describir('ventas', regs.ventas.v) : '',
        fecha: regs.ventas ? fmtFecha(regs.ventas.fecha) : '',
        acciones: regs.ventas ? BTN_EXPORTAR.replace('ID', 'ventas') : ''
      },
      {
        id: 'stock', icono: '📦', nombre: 'Stock',
        detalle: regs.stock ? describir('stock', regs.stock.v) : '',
        fecha: regs.stock ? fmtFecha(regs.stock.fecha) : '',
        acciones: regs.stock ? BTN_EXPORTAR.replace('ID', 'stock') : ''
      },
      {
        id: 'costos', icono: '🏷️', nombre: 'Costos',
        detalle: regs.costos ? describir('costos', regs.costos.v) : '',
        fecha: regs.costos ? fmtFecha(regs.costos.fecha) : '',
        acciones: regs.costos ? BTN_EXPORTAR.replace('ID', 'costos') : ''
      },
      {
        id: 'dashboard', icono: '📊', nombre: 'Dashboard',
        detalle: (function () {
          const d = leerDashboard();
          return d.hayDatos ? (d.detalle + ' · ~' + d.kb + ' KB') : '';
        })(),
        fecha: '',
        acciones: leerDashboard().hayDatos ? BTN_EXPORTAR.replace('ID', 'dashboard') : ''
      },
      {
        id: 'chats', icono: '💬', nombre: 'Chats con IA',
        detalle: chatsClaves.length
          ? fmtNum(chatsClaves.length) + (chatsClaves.length === 1 ? ' conversación' : ' conversaciones')
          : '',
        fecha: '',
        acciones: ''
      }
    ];

    grid.innerHTML = tarjetas.map(tarjetaHTML).join('');
    renderListaChats();
  }

  // --------------------------------------------
  // Captura / restauración por tarjeta (para Deshacer A9 y backups)
  // --------------------------------------------
  async function capturarPorId(id) {
    if (SECCIONES_DATOS.includes(id)) {
      const reg = await Persistencia.leer(id);
      return reg ? [{ tipo: 'idb', clave: id, reg: reg }] : [];
    }
    if (id === 'dashboard') {
      return leerDashboardRaw().map(d => ({ tipo: 'ls', clave: d.clave, raw: d.raw }));
    }
    if (id === 'chats') {
      const claves = await Persistencia.claves('chats');
      const captura = [];
      for (const c of claves) {
        const reg = await Persistencia.leer(c, 'chats');
        if (reg) captura.push({ tipo: 'chat', clave: c, reg: reg });
      }
      return captura;
    }
    return [];
  }

  async function restaurarCaptura(captura) {
    if (!captura || !captura.length) return;
    for (const c of captura) {
      if (c.tipo === 'idb') await Persistencia.guardar(c.clave, c.reg.v, 'datos');
      else if (c.tipo === 'chat') await Persistencia.guardar(c.clave, c.reg.v, 'chats');
      else if (c.tipo === 'ls') {
        try { localStorage.setItem(DASH_PREFIX + c.clave, c.raw); } catch (e) { /* noop */ }
      }
    }
  }

  async function borrarPorId(id) {
    if (id === 'dashboard') {
      CLAVES_DASH.forEach(function (d) {
        try { localStorage.removeItem(DASH_PREFIX + d.clave); } catch (e) { /* noop */ }
      });
      return true;
    }
    if (id === 'chats') {
      const claves = await Persistencia.claves('chats');
      await Promise.all(claves.map(function (c) { return Persistencia.borrar(c, 'chats'); }));
      return true;
    }
    return Persistencia.borrar(id);
  }

  function initAcciones() {
    const grid = $('#storageGrid');
    if (grid) {
      grid.addEventListener('click', async function (ev) {
        const btnBorrar = ev.target.closest('[data-borrar]');
        const btnVer = ev.target.closest('[data-ver]');
        const btnSnap = ev.target.closest('[data-snap]');
        const btnExp = ev.target.closest('[data-exportar]');

        if (btnVer) { verDataset(btnVer.getAttribute('data-ver')); return; }
        if (btnSnap) { panelSnapshots(btnSnap.getAttribute('data-snap')); return; }
        if (btnExp) { exportarDataset(btnExp.getAttribute('data-exportar')); return; }

        if (btnBorrar) {
          const id = btnBorrar.getAttribute('data-borrar');
          const nombres = { ventas: 'los datos de Ventas', stock: 'los datos de Stock', costos: 'los datos de Costos', dashboard: 'los datos del Dashboard', chats: 'las conversaciones del asistente IA' };
          if (!confirm('¿Borrar ' + (nombres[id] || 'estos datos') + '?')) return;
          btnBorrar.disabled = true;
          const captura = await capturarPorId(id);
          const ok = await borrarPorId(id);
          if (ok && captura.length) {
            avisoConAccion('🗑 ' + (nombres[id] || 'Datos') + ' borrados.', '↺ Deshacer', async () => {
              await restaurarCaptura(captura);
              renderTarjetas();
              aviso('Datos restaurados.');
              try {
                if (window.Persistencia) Persistencia.registrarLog('Restauración (deshacer)', nombres[id] || id);
              } catch (e) { /* noop */ }
            });
          } else {
            aviso(ok ? '🗑 Datos borrados. El menú se actualiza al recargar la página.' : 'No se pudieron borrar los datos.', ok ? '' : 'error');
          }
          renderTarjetas();
        }
      });
    }

    const btnTodo = $('#btnLiberarTodo');
    if (btnTodo) {
      btnTodo.addEventListener('click', async function () {
        if (!confirm('¿Borrar TODOS los datos guardados en este navegador?\n\nSe eliminan: ventas, stock, costos, datos del Dashboard y conversaciones del chat.\nLos archivos originales en tu computadora no se tocan.')) return;
        btnTodo.disabled = true;
        try {
          const captura = [].concat(
            await capturarPorId('ventas'),
            await capturarPorId('stock'),
            await capturarPorId('costos'),
            await capturarPorId('dashboard'),
            await capturarPorId('chats')
          );
          await Promise.all(['ventas', 'stock', 'costos'].map(function (c) { return Persistencia.borrar(c); }));
          const chatsClaves = await Persistencia.claves('chats');
          await Promise.all(chatsClaves.map(function (c) { return Persistencia.borrar(c, 'chats'); }));
          CLAVES_DASH.forEach(function (d) {
            try { localStorage.removeItem(DASH_PREFIX + d.clave); } catch (e) { /* noop */ }
          });
          avisoConAccion('🧹 Todos los datos fueron liberados.', '↺ Deshacer todo', async () => {
            await restaurarCaptura(captura);
            renderTarjetas();
            aviso('Datos restaurados.');
          });
        } catch (e) {
          aviso('Ocurrió un error al liberar los datos.', 'error');
        }
        btnTodo.disabled = false;
        renderTarjetas();
      });
    }

    const btnRefrescar = $('#btnRefrescar');
    if (btnRefrescar) btnRefrescar.addEventListener('click', function () { renderTarjetas(); initCuota(); });
  }

  // --------------------------------------------
  // Vista previa de datasets (A3)
  // --------------------------------------------
  function tablaMini(filas, maxFilas) {
    const cont = document.createElement('div');
    cont.className = 'cfg-preview-tabla';
    if (!filas || !filas.length) {
      cont.innerHTML = '<p class="cfg-hint">(sin filas)</p>';
      return cont;
    }
    const cols = [];
    filas.slice(0, 5).forEach(f => Object.keys(f || {}).forEach(k => { if (!cols.includes(k)) cols.push(k); }));
    const mostradas = cols.slice(0, 8);
    let html = '<table><thead><tr>' + mostradas.map(c => '<th>' + escapeHTML(c) + '</th>').join('') + '</tr></thead><tbody>';
    filas.slice(0, maxFilas || 10).forEach(f => {
      html += '<tr>' + mostradas.map(c => {
        let v = (f || {})[c];
        if (v instanceof Date) v = fmtFecha(v);
        if (typeof v === 'number') v = fmtNum(Math.round(v * 100) / 100);
        return '<td>' + escapeHTML(v == null || v === '' ? '—' : String(v).slice(0, 40)) + '</td>';
      }).join('') + '</tr>';
    });
    html += '</tbody></table>';
    if (filas.length > (maxFilas || 10)) {
      html += '<p class="cfg-hint">Mostrando ' + (maxFilas || 10) + ' de ' + fmtNum(filas.length) + ' filas.</p>';
    }
    cont.innerHTML = html;
    return cont;
  }

  async function verDataset(id) {
    const nodo = document.createElement('div');
    try {
      if (SECCIONES_DATOS.includes(id)) {
        const reg = await Persistencia.leer(id);
        if (!reg) { aviso('No hay datos guardados.', 'error'); return; }
        const titulo = { ventas: 'Ventas', stock: 'Stock', costos: 'Costos' }[id];
        nodo.appendChild(Object.assign(document.createElement('p'), {
          className: 'cfg-hint',
          textContent: titulo + ' · guardados el ' + fmtFecha(reg.fecha) + ' · ~' + tamanoKB(reg) + ' KB'
        }));
        nodo.appendChild(tablaMini(Array.isArray(reg.v) ? reg.v : [], 10));
      } else if (id === 'dashboard') {
        const items = leerDashboardRaw();
        if (!items.length) { aviso('No hay datos guardados.', 'error'); return; }
        items.forEach(d => {
          let arr = null;
          try { arr = JSON.parse(d.raw); } catch (e) { /* noop */ }
          const h = document.createElement('h4');
          h.className = 'cfg-subtitulo';
          h.textContent = d.nombre + ' (' + fmtNum(Array.isArray(arr) ? arr.length : 0) + ' filas)';
          nodo.appendChild(h);
          nodo.appendChild(tablaMini(Array.isArray(arr) ? arr : [], 6));
        });
      } else {
        return;
      }
    } catch (e) {
      aviso('No se pudo leer el dataset.', 'error');
      return;
    }
    abrirModal('Vista previa de los datos', nodo);
  }

  // --------------------------------------------
  // Exportar un dataset suelto (A7)
  // --------------------------------------------
  async function exportarDataset(id) {
    try {
      let payload = null;
      let nombre = id;
      if (SECCIONES_DATOS.includes(id)) {
        const reg = await Persistencia.leer(id);
        if (!reg) { aviso('No hay datos guardados.', 'error'); return; }
        payload = { app: 'marzialetty-analitic', tipo: 'dataset', versionFormato: 1, seccion: id, creado: new Date().toISOString(), registro: { v: reg.v, fecha: reg.fecha } };
        nombre = { ventas: 'Ventas', stock: 'Stock', costos: 'Costos' }[id];
      } else if (id === 'dashboard') {
        const items = leerDashboardRaw();
        if (!items.length) { aviso('No hay datos guardados.', 'error'); return; }
        const obj = {};
        items.forEach(d => { obj[d.clave] = JSON.parse(d.raw); });
        payload = { app: 'marzialetty-analitic', tipo: 'dataset', versionFormato: 1, seccion: 'dashboard', creado: new Date().toISOString(), registros: obj };
        nombre = 'Dashboard';
      } else {
        return;
      }
      const blob = new Blob([JSON.stringify(payload, null, 1)], { type: 'application/json' });
      descargarBlob(blob, maNombreArchivo(nombre + '_datos_' + new Date().toISOString().slice(0, 10) + '.json'));
      aviso('⬇️ Dataset descargado como archivo .json.');
    } catch (e) {
      aviso('No se pudo exportar el dataset.', 'error');
    }
  }

  // --------------------------------------------
  // Snapshots con nombre por sección (A4)
  // --------------------------------------------
  async function panelSnapshots(seccion) {
    if (!Persistencia.disponible()) return;
    const nodo = document.createElement('div');

    const filaGuardar = document.createElement('div');
    filaGuardar.className = 'cfg-snap-guardar';
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 40;
    input.placeholder = { ventas: 'ej: Ventas cierre septiembre', stock: 'ej: Stock inventario', costos: 'ej: Costos actuales', dashboard: 'ej: Dashboard mensual' }[seccion] || 'Nombre de la copia';
    const btnGuardar = document.createElement('button');
    btnGuardar.type = 'button';
    btnGuardar.className = 'btn btn-primary btn-sm';
    btnGuardar.textContent = '📸 Guardar copia actual';
    filaGuardar.appendChild(input);
    filaGuardar.appendChild(btnGuardar);
    nodo.appendChild(filaGuardar);

    const lista = document.createElement('ul');
    lista.className = 'cfg-lista-chats';
    nodo.appendChild(lista);

    btnGuardar.addEventListener('click', async () => {
      const nombre = (input.value || '').trim() ||
        ({ ventas: 'Ventas', stock: 'Stock', costos: 'Costos', dashboard: 'Dashboard' }[seccion]) +
        ' ' + new Date().toLocaleDateString('es-AR');
      let ok = false;
      if (SECCIONES_DATOS.includes(seccion)) {
        const reg = await Persistencia.leer(seccion);
        if (!reg) { aviso('Primero cargá datos en esa sección.', 'error'); return; }
        ok = await Persistencia.guardar(seccion + ':' + nombre, { v: reg.v, fechaOriginal: reg.fecha, nombre: nombre }, 'snapshots');
      } else if (seccion === 'dashboard') {
        const items = leerDashboardRaw();
        if (!items.length) { aviso('Primero cargá datos en el Dashboard.', 'error'); return; }
        const obj = {};
        items.forEach(d => { obj[d.clave] = d.raw; });
        ok = await Persistencia.guardar(seccion + ':' + nombre, { v: obj, nombre: nombre }, 'snapshots');
      }
      if (ok) {
        aviso('📸 Copia "' + nombre + '" guardada.');
        try { Persistencia.registrarLog('Snapshot', seccion + ': ' + nombre); } catch (e) { /* noop */ }
        refrescar();
      } else {
        aviso(pref('modoPrivado', false)
          ? 'El modo privado está activado: no se puede guardar ahora.'
          : 'No se pudo guardar la copia.', 'error');
      }
    });

    async function refrescar() {
      const claves = (await Persistencia.claves('snapshots')) || [];
      const propias = claves.filter(c => typeof c === 'string' && c.startsWith(seccion + ':')).sort().reverse();
      lista.innerHTML = '';
      if (!propias.length) {
        lista.innerHTML = '<li class="cfg-chat-vacio">Todavía no hay copias guardadas de esta sección.</li>';
        return;
      }
      for (const c of propias) {
        const reg = await Persistencia.leer(c, 'snapshots');
        const li = document.createElement('li');
        li.className = 'cfg-chat-item';
        const nombre = (reg && reg.nombre) || String(c).split(':').slice(1).join(':');
        const cuando = reg && reg.fecha ? fmtFecha(reg.fecha) : '';
        li.innerHTML =
          '<div class="cc-info"><strong>' + escapeHTML(nombre) + '</strong>' +
          '<span>' + (cuando ? 'creada ' + escapeHTML(cuando) : '') + '</span></div>' +
          '<div class="cc-acciones">' +
          '<button type="button" class="btn btn-primary btn-sm" data-restaurar>↺ Restaurar</button>' +
          '<button type="button" class="btn btn-danger btn-sm" data-borrar-snap>🗑</button></div>';
        li.querySelector('[data-restaurar]').addEventListener('click', async () => {
          const r2 = await Persistencia.leer(c, 'snapshots');
          if (!r2) return;
          let ok = false;
          if (SECCIONES_DATOS.includes(seccion)) ok = await Persistencia.guardar(seccion, r2.v, 'datos');
          else if (seccion === 'dashboard' && r2.v && typeof r2.v === 'object') {
            ok = true;
            Object.keys(r2.v).forEach(k => {
              try { localStorage.setItem(DASH_PREFIX + k, r2.v[k]); } catch (e) { ok = false; }
            });
          }
          if (ok) {
            aviso('↺ Copia restaurada. La sección la va a ofrecer (o cargar sola) al abrirla.');
            try { Persistencia.registrarLog('Restauración de snapshot', seccion); } catch (e) { /* noop */ }
            renderTarjetas();
          } else aviso('No se pudo restaurar la copia.', 'error');
        });
        li.querySelector('[data-borrar-snap]').addEventListener('click', async () => {
          if (!confirm('¿Borrar la copia "' + nombre + '"?')) return;
          await Persistencia.borrar(c, 'snapshots');
          refrescar();
        });
        lista.appendChild(li);
      }
    }

    await refrescar();
    abrirModal('Copias guardadas · ' + ({ ventas: 'Ventas', stock: 'Stock', costos: 'Costos', dashboard: 'Dashboard' }[seccion] || seccion), nodo);
  }

  // --------------------------------------------
  // Conversaciones del chat: listado, borrado y export individual (C4/C5)
  // --------------------------------------------
  async function renderListaChats() {
    const ul = $('#listaChats');
    if (!ul || !Persistencia.disponible()) return;
    const claves = ((await Persistencia.claves('chats')) || []).filter(c => typeof c === 'string').sort();
    ul.innerHTML = '';
    if (!claves.length) {
      ul.innerHTML = '<li class="cfg-chat-vacio">No hay conversaciones guardadas.</li>';
      return;
    }
    for (const c of claves) {
      const reg = await Persistencia.leer(c, 'chats');
      const mensajes = reg && Array.isArray(reg.v) ? reg.v : [];
      const li = document.createElement('li');
      li.className = 'cfg-chat-item';
      li.innerHTML =
        '<div class="cc-info"><strong>💬 ' + escapeHTML(NOMBRES_CHAT[c] || c) + '</strong>' +
        '<span>' + fmtNum(mensajes.length) + ' mensajes' + (reg && reg.fecha ? ' · última actividad ' + escapeHTML(fmtFecha(reg.fecha)) : '') + '</span></div>' +
        '<div class="cc-acciones">' +
        (mensajes.length ? '<button type="button" class="btn btn-secondary btn-sm" data-exportar-chat title="Descargar conversación (.txt)">⬇️</button>' : '') +
        '<button type="button" class="btn btn-danger btn-sm" data-borrar-chat title="Borrar esta conversación">🗑</button></div>';
      const expBtn = li.querySelector('[data-exportar-chat]');
      if (expBtn) {
        expBtn.addEventListener('click', () => exportarChatTxt(c, mensajes));
      }
      li.querySelector('[data-borrar-chat]').addEventListener('click', async () => {
        if (!confirm('¿Borrar la conversación de ' + (NOMBRES_CHAT[c] || c) + '?')) return;
        await Persistencia.borrar(c, 'chats');
        aviso('Conversación borrada.');
        renderListaChats();
        renderTarjetas();
      });
      ul.appendChild(li);
    }
  }

  function exportarChatTxt(clave, mensajes) {
    const nombre = NOMBRES_CHAT[clave] || clave;
    const lineas = ['MARZIALETTY ANALITIC - Conversación del asistente IA',
      'Sección: ' + nombre,
      'Exportada: ' + new Date().toLocaleString('es-AR'),
      '========================================', ''];
    mensajes.forEach(m => {
      lineas.push((m.role === 'user' ? 'YO: ' : 'ASISTENTE: ') + (m.content || ''), '');
    });
    const blob = new Blob([lineas.join('\n')], { type: 'text/plain;charset=utf-8' });
    descargarBlob(blob, maNombreArchivo('conversacion-' + clave.replace('chat_', '') + '-' + new Date().toISOString().slice(0, 10) + '.txt'));
    aviso('⬇️ Conversación descargada.');
  }

  // --------------------------------------------
  // Copias de seguridad completas (A1/A2) y solo preferencias (G2)
  // --------------------------------------------
  async function backupCompletoObjeto() {
    const [regs, chatClaves, chatRegs] = await Promise.all([
      Promise.all(SECCIONES_DATOS.map(s => Persistencia.leer(s))),
      Persistencia.claves('chats'),
      Promise.all((await Persistencia.claves('chats')).map(c => Persistencia.leer(c, 'chats')))
    ]);
    const chats = [];
    (chatClaves || []).forEach((c, i) => {
      if (chatRegs[i]) chats.push({ clave: c, v: chatRegs[i].v, fecha: chatRegs[i].fecha });
    });
    const dashItems = {};
    leerDashboardRaw().forEach(d => { dashItems[d.clave] = d.raw; });
    return {
      app: 'marzialetty-analitic',
      tipo: 'backup-completo',
      versionFormato: 1,
      creado: new Date().toISOString(),
      versionApp: String(window.MA_VERSION || ''),
      datos: { ventas: regs[0], stock: regs[1], costos: regs[2] },
      chats: chats,
      dashboard: dashItems,
      prefs: MA_Prefs.todo()
    };
  }

  function descargarJSON(obj, nombre) {
    const blob = new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' });
    descargarBlob(blob, nombre);
  }

  function initBackups() {
    const btnExp = $('#btnBackupExportar');
    if (btnExp) {
      btnExp.addEventListener('click', async () => {
        if (!Persistencia.disponible()) { aviso('Este navegador no soporta el almacenamiento necesario.', 'error'); return; }
        if (pref('modoPrivado', false)) {
          aviso('El modo privado está activado: apagalo para exportar los datos guardados.', 'error');
          return;
        }
        btnExp.disabled = true;
        try {
          const obj = await backupCompletoObjeto();
          descargarJSON(obj, maNombreArchivo('copia-marzialetty-completa-' + new Date().toISOString().slice(0, 10) + '.json'));
          aviso('⬇️ Copia completa descargada. Guardala en un lugar seguro.');
        } catch (e) {
          console.error(e);
          aviso('No se pudo armar la copia de seguridad.', 'error');
        }
        btnExp.disabled = false;
      });
    }

    const inpBackup = $('#inputBackupImportar');
    if (inpBackup) {
      inpBackup.addEventListener('change', async () => {
        const file = inpBackup.files && inpBackup.files[0];
        inpBackup.value = '';
        if (!file) return;
        let obj = null;
        try { obj = JSON.parse(await file.text()); } catch (e) {
          aviso('El archivo no es un JSON válido.', 'error'); return;
        }
        const error = MA_Prefs.validarBackup(obj, ['backup-completo']);
        if (error) { aviso(error, 'error'); return; }
        if (pref('modoPrivado', false)) {
          aviso('El modo privado está activado: apagalo para poder restaurar datos.', 'error');
          return;
        }
        const d = obj.datos || {};
        const resumen = [
          d.ventas ? 'Ventas: ' + describir('ventas', d.ventas.v) : '',
          d.stock ? 'Stock: ' + describir('stock', d.stock.v) : '',
          d.costos ? 'Costos: ' + describir('costos', d.costos.v) : '',
          (obj.chats || []).length ? (obj.chats.length + ' conversación(es) del chat') : '',
          Object.keys(obj.dashboard || {}).length ? 'datos del Dashboard' : '',
          'preferencias del portal'
        ].filter(Boolean).join(' · ');
        if (!confirm('Restaurar esta copia del ' + fmtFecha(obj.creado) + ' (portal v' + (obj.versionApp || '?') + ')?\n\nIncluye: ' + resumen + '.\n\nVa a reemplazar lo que esté guardado ahora en este navegador.')) return;
        try {
          for (const s of SECCIONES_DATOS) {
            if (d[s] && d[s].v !== undefined) await Persistencia.guardar(s, d[s].v, 'datos');
          }
          for (const ch of (obj.chats || [])) {
            await Persistencia.guardar(ch.clave, ch.v, 'chats');
          }
          Object.keys(obj.dashboard || {}).forEach(k => {
            try { localStorage.setItem(DASH_PREFIX + k, String(obj.dashboard[k])); } catch (e) { /* noop */ }
          });
          if (obj.prefs && typeof obj.prefs === 'object') MA_Prefs.reemplazar(obj.prefs);
          sincronizarControles();
          renderTarjetas();
          initCuota();
          renderLog();
          aviso('✅ Copia restaurada correctamente.');
          try { Persistencia.registrarLog('Importación de copia completa', resumen.slice(0, 110)); } catch (e) { /* noop */ }
        } catch (e) {
          console.error(e);
          aviso('Ocurrió un error durante la restauración.', 'error');
        }
      });
    }

    const btnPrefsExp = $('#btnPrefsExportar');
    if (btnPrefsExp) {
      btnPrefsExp.addEventListener('click', () => {
        descargarJSON({
          app: 'marzialetty-analitic', tipo: 'preferencias', versionFormato: 1,
          creado: new Date().toISOString(), versionApp: String(window.MA_VERSION || ''),
          prefs: MA_Prefs.todo()
        }, maNombreArchivo('preferencias-marzialetty-' + new Date().toISOString().slice(0, 10) + '.json'));
        aviso('⬇️ Preferencias descargadas.');
      });
    }

    const inpPrefs = $('#inputPrefsImportar');
    if (inpPrefs) {
      inpPrefs.addEventListener('change', async () => {
        const file = inpPrefs.files && inpPrefs.files[0];
        inpPrefs.value = '';
        if (!file) return;
        let obj = null;
        try { obj = JSON.parse(await file.text()); } catch (e) {
          aviso('El archivo no es un JSON válido.', 'error'); return;
        }
        const error = MA_Prefs.validarBackup(obj, ['preferencias']);
        if (error) { aviso(error, 'error'); return; }
        MA_Prefs.reemplazar(obj.prefs || {});
        sincronizarControles();
        aviso('✅ Preferencias aplicadas.');
      });
    }

    const btnReset = $('#btnPrefsRestablecer');
    if (btnReset) {
      btnReset.addEventListener('click', () => {
        if (!confirm('¿Volver todas las preferencias a sus valores iniciales? Tus datos cargados no se tocan.')) return;
        MA_Prefs.restablecer();
        sincronizarControles();
        aviso('↺ Preferencias restablecidas.');
      });
    }
  }

  // --------------------------------------------
  // Segmentos y switches auxiliares
  // --------------------------------------------
  function marcarSeg(contSel, attr, valor) {
    const grupo = $(contSel);
    if (!grupo) return;
    grupo.querySelectorAll('[' + attr + ']').forEach(b => {
      b.classList.toggle('activo', String(b.getAttribute(attr)) === String(valor));
    });
  }

  function initSeg(grupoSel, attr, valorInicial, alElegir) {
    const grupo = $(grupoSel);
    if (!grupo) return;
    marcarSeg(grupoSel, attr, valorInicial);
    grupo.addEventListener('click', ev => {
      const btn = ev.target.closest('[' + attr + ']');
      if (!btn) return;
      const val = btn.getAttribute(attr);
      marcarSeg(grupoSel, attr, val);
      alElegir(val);
    });
  }

  function vincularSwitch(id, clave, textoOk, textoOff) {
    const sw = $(id);
    if (!sw) return;
    sw.checked = !!pref(clave, false);
    sw.addEventListener('change', () => {
      MA_Prefs.set(clave, sw.checked);
      aviso(sw.checked ? textoOk : (textoOff || 'Preferencia actualizada.'));
    });
  }

  // --------------------------------------------
  // Preferencias de informes (B1/B2/B3/B4/B5/B6)
  // --------------------------------------------
  function initInformes() {
    const inpNegocio = $('#inpNegocio');
    if (inpNegocio) {
      inpNegocio.value = pref('negocio', 'Marzialetty');
      inpNegocio.addEventListener('change', () => {
        MA_Prefs.set('negocio', inpNegocio.value);
        aviso('Los próximos informes saldrán con el nombre "' + pref('negocio', 'Marzialetty') + '".');
      });
    }

    // Logo (B2)
    const inpLogo = $('#inpLogo');
    const imgPrev = $('#logoPreview');
    const btnQuitarLogo = $('#btnLogoQuitar');
    function pintarLogo() {
      const logo = pref('logo', null);
      if (imgPrev) {
        imgPrev.hidden = !logo;
        if (logo) imgPrev.src = logo;
      }
      if (btnQuitarLogo) btnQuitarLogo.hidden = !logo;
    }
    pintarLogo();
    if (inpLogo) {
      inpLogo.addEventListener('change', () => {
        const f = inpLogo.files && inpLogo.files[0];
        inpLogo.value = '';
        if (!f) return;
        if (!/^image\/(png|jpe?g)$/.test(f.type)) { aviso('Usá una imagen PNG o JPG.', 'error'); return; }
        if (f.size > 400 * 1024) { aviso('La imagen es muy pesada (máximo 400 KB).', 'error'); return; }
        const lector = new FileReader();
        lector.onload = () => {
          if (MA_Prefs.set('logo', lector.result)) {
            pintarLogo();
            aviso('🖼️ Logo listo: va a aparecer en los PDF ejecutivos.');
          } else aviso('No se pudo guardar el logo.', 'error');
        };
        lector.readAsDataURL(f);
      });
    }
    if (btnQuitarLogo) {
      btnQuitarLogo.addEventListener('click', () => {
        MA_Prefs.set('logo', null);
        pintarLogo();
        aviso('Logo quitado.');
      });
    }

    // Moneda y decimales (B3)
    const selMoneda = $('#selMoneda');
    if (selMoneda) {
      selMoneda.value = pref('moneda', '$');
      selMoneda.addEventListener('change', () => {
        MA_Prefs.set('moneda', selMoneda.value);
        aviso('Importes con "' + (selMoneda.value || 'sin símbolo') + '" a partir de ahora.');
      });
    }
    const selDecimales = $('#selDecimales');
    if (selDecimales) {
      selDecimales.value = String(pref('decimales', 2));
      selDecimales.addEventListener('change', () => {
        MA_Prefs.set('decimales', Number(selDecimales.value));
        aviso('Decimales actualizados.');
      });
    }

    // Filas por página (B4)
    initSeg('#segFilas', 'data-filas', pref('filasPorPagina', 100), v => {
      MA_Prefs.set('filasPorPagina', Number(v));
      aviso('Las tablas van a mostrar ' + v + ' filas por página (se aplica al recargar la sección).');
    });

    // Opciones PDF (B5) y Excel (B6)
    vincularSwitch('#swPdfHallazgos', 'pdfHallazgos', 'PDFs con hallazgos automáticos.', 'PDFs sin hallazgos automáticos.');
    vincularSwitch('#swPdfHorizontal', 'pdfHorizontal', 'PDFs en orientación horizontal.', 'PDFs en orientación vertical.');
    vincularSwitch('#swPdfKpisExtra', 'pdfKpisExtra', 'PDFs con KPIs secundarios.', 'PDFs solo con los 4 KPIs principales.');
    vincularSwitch('#swExcelIndicadores', 'excelIndicadores', 'Excel con hoja Indicadores.', 'Excel sin hoja Indicadores.');
    vincularSwitch('#swExcelGraficos', 'excelGraficos', 'Excel con gráficos nativos.', 'Excel sin gráficos (más livianos).');

    const inpPrefijo = $('#inpPrefijo');
    if (inpPrefijo) {
      inpPrefijo.value = pref('excelPrefijo', '');
      inpPrefijo.addEventListener('change', () => {
        MA_Prefs.set('excelPrefijo', inpPrefijo.value);
        aviso(inpPrefijo.value.trim() ? ('Archivos con prefijo "' + inpPrefijo.value.trim() + '_".') : 'Archivos sin prefijo.');
      });
    }
  }

  // --------------------------------------------
  // Asistente IA (C1/C2/C3/C6)
  // --------------------------------------------
  function initIA() {
    // Estado de conexión (C1)
    const dot = $('#dotEstadoIA');
    const txt = $('#txtEstadoIA');
    function pintarEstado(estado) {
      if (dot) {
        dot.classList.toggle('ok', estado === 'conectado');
        dot.classList.toggle('mal', estado === 'sin-conexion');
      }
      if (txt) {
        txt.textContent = estado === 'conectado' ? 'Asistente conectado y listo para usar.'
          : estado === 'sin-conexion' ? 'Sin conexión con el asistente (¿hay internet?). El resto del portal funciona igual.'
          : 'Verificando conexión del asistente…';
      }
    }
    if (window.EstadoChat) {
      EstadoChat.suscribir(pintarEstado);
      EstadoChat.verificar();
    } else if (txt) {
      txt.textContent = 'El chat no está disponible en este momento.';
    }

    // Modelo (C2) y tono (C3)
    initSeg('#segModelo', 'data-modelo', pref('chatModelo', 'completo'), v => {
      MA_Prefs.set('chatModelo', v);
      aviso(v === 'rapido' ? '⚡ Modelo rápido: respuestas instantáneas.' : '🧠 Modelo completo: mejores análisis.');
    });
    initSeg('#segTono', 'data-tono', pref('chatTono', 'equilibrado'), v => {
      MA_Prefs.set('chatTono', v);
      aviso('Tono ' + v + ' aplicado.');
    });

    // Memoria (C6)
    const selMemoria = $('#selMemoria');
    if (selMemoria) {
      selMemoria.value = String(pref('chatMemoria', 10));
      selMemoria.addEventListener('change', () => {
        MA_Prefs.set('chatMemoria', Number(selMemoria.value));
        aviso('El asistente recordará ' + selMemoria.value + ' mensajes.');
      });
    }
  }

  // --------------------------------------------
  // Tema (existente) + tamaño de letra (D1) + contraste (D2) + animaciones (D3)
  // --------------------------------------------
  function aplicarTemaElegido(eleccion) {
    MA_Prefs.set('tema', eleccion);
    let efectivo = eleccion;
    if (eleccion === 'sistema') {
      efectivo = (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
    }
    document.documentElement.dataset.theme = efectivo;
    window.dispatchEvent(new CustomEvent('tema-cambiado', { detail: { tema: efectivo } }));
    marcarSeg('#segTema', 'data-tema', eleccion);
    aviso(eleccion === 'sistema'
      ? 'Tema según la configuración del sistema.'
      : 'Tema ' + (eleccion === 'dark' ? 'oscuro' : 'claro') + ' activado.');
  }

  function initApariencia() {
    const grupo = $('#segTema');
    if (grupo) {
      marcarSeg('#segTema', 'data-tema', MA_Prefs.get('tema') || 'sistema');
      grupo.addEventListener('click', ev => {
        const btn = ev.target.closest('[data-tema]');
        if (btn) aplicarTemaElegido(btn.dataset.tema);
      });
    }

    initSeg('#segLetra', 'data-letra', pref('tamanoLetra', 100), v => {
      MA_Prefs.set('tamanoLetra', Number(v));
      aviso('Letra al ' + v + '%.');
    });

    vincularSwitch('#swAltoContraste', 'altoContraste', 'Contraste alto activado.', 'Contraste alto desactivado.');
    vincularSwitch('#swReducirAnim', 'reducirAnimaciones', 'Animaciones reducidas.', 'Animaciones normales.');
  }

  // --------------------------------------------
  // Al iniciar las secciones (radio existente -> MA_Prefs)
  // --------------------------------------------
  function initPreferenciaInicio() {
    const form = $('#cfgInicio');
    if (!form) return;
    const prefActual = pref('restauracion', 'preguntar');
    form.querySelectorAll('input[name="cfgInicio"]').forEach(r => { r.checked = r.value === prefActual; });
    form.addEventListener('change', ev => {
      if (ev.target.name !== 'cfgInicio') return;
      MA_Prefs.set('restauracion', ev.target.value);
      aviso('Listo: al iniciar las secciones, ' + (TEXTO_PREF[ev.target.value] || ev.target.value) + '.');
    });
  }

  // --------------------------------------------
  // Registro de actividad (E3)
  // --------------------------------------------
  async function renderLog() {
    const cont = $('#cfgLog');
    if (!cont || !Persistencia.disponible()) return;
    const logs = await Persistencia.leerLogs(20);
    if (!logs.length) {
      cont.innerHTML = '<div class="cfg-cargando">Sin movimientos todavía. Acá aparecen los archivos que proceses y exportes.</div>';
      return;
    }
    let html = '<div class="cfg-log-tabla"><table><thead><tr><th>Cuándo</th><th>Acción</th><th>Detalle</th></tr></thead><tbody>';
    logs.forEach(l => {
      html += '<tr><td>' + escapeHTML(fmtFecha(l.fecha)) + '</td><td>' + escapeHTML(l.accion) + '</td><td>' + escapeHTML(l.detalle || '') + '</td></tr>';
    });
    html += '</tbody></table></div>';
    cont.innerHTML = html;
  }

  function initLog() {
    renderLog();
    const btn = $('#btnVaciarLog');
    if (btn) {
      btn.addEventListener('click', async () => {
        if (!confirm('¿Vaciar el registro de actividad?')) return;
        await Persistencia.vaciarLogs();
        renderLog();
        aviso('Registro vaciado.');
      });
    }
  }

  // --------------------------------------------
  // Modo privado (F3)
  // --------------------------------------------
  function initModoPrivado() {
    const sw = $('#swModoPrivado');
    if (!sw) return;
    sw.checked = !!pref('modoPrivado', false);
    sw.addEventListener('change', () => {
      MA_Prefs.set('modoPrivado', sw.checked);
      if (sw.checked) {
        aviso('🕶️ Modo privado ACTIVADO: mientras esté así, nada nuevo queda guardado.', '');
      } else {
        aviso('Modo privado desactivado: el portal vuelve a guardar normalmente.');
      }
    });
  }

  // --------------------------------------------
  // Diagnóstico (E1/E2/E5)
  // --------------------------------------------
  function navegadorTexto() {
    const ua = navigator.userAgent || '';
    if (/Edg\//.test(ua)) return 'Edge';
    if (/OPR\//.test(ua)) return 'Opera';
    if (/Firefox\//.test(ua)) return 'Firefox';
    if (/Chrome\//.test(ua)) return 'Chrome';
    if (/Safari\//.test(ua)) return 'Safari';
    return 'Navegador';
  }

  async function versionPublicada() {
    try {
      const resp = await fetch('/js/comun.js?nocache=' + Date.now(), { cache: 'no-store' });
      if (!resp.ok) return null;
      const m = /MA_VERSION\s*=\s*'([^']+)'/.exec(await resp.text());
      return m ? m[1] : null;
    } catch (e) { return null; }
  }

  async function datosDiagnostico() {
    let sw = 'no disponible';
    try {
      if (navigator.serviceWorker) {
        sw = navigator.serviceWorker.controller ? 'activo' : 'registrándose…';
      }
    } catch (e) { /* noop */ }
    let espacio = '—';
    try {
      if (navigator.storage && navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        espacio = fmtBytes(est.usage || 0) + (est.quota ? ' de ' + fmtBytes(est.quota) : '');
      }
    } catch (e) { /* noop */ }
    const publicada = await versionPublicada();
    const instalada = String(window.MA_VERSION || '?');
    let estado = 'no se pudo verificar';
    if (publicada) estado = publicada === instalada ? 'actualizado' : 'desactualizado';
    return { instalada, publicada, estado, sw, espacio, red: navigator.onLine ? 'conectado' : 'sin conexión', navegador: navegadorTexto() };
  }

  async function renderDiag() {
    const cont = $('#cfgDiag');
    if (!cont) return;
    const d = await datosDiagnostico();
    const badgeEstado = d.estado === 'actualizado'
      ? '<span class="cfg-badge ok">actualizado</span>'
      : d.estado === 'desactualizado'
        ? '<span class="cfg-badge mal">recargá para actualizar</span>'
        : '<span class="cfg-badge">sin verificar</span>';
    cont.innerHTML =
      '<dl class="cfg-diag">' +
      '<div><dt>Versión instalada</dt><dd>v' + escapeHTML(d.instalada) + ' ' + badgeEstado + '</dd></div>' +
      '<div><dt>Versión publicada</dt><dd>' + (d.publicada ? 'v' + escapeHTML(d.publicada) : 'no disponible (¿sin internet?)') + '</dd></div>' +
      '<div><dt>Service worker</dt><dd>' + escapeHTML(d.sw) + '</dd></div>' +
      '<div><dt>Red</dt><dd>' + escapeHTML(d.red) + '</dd></div>' +
      '<div><dt>Espacio ocupado</dt><dd>' + escapeHTML(d.espacio) + '</dd></div>' +
      '<div><dt>Navegador</dt><dd>' + escapeHTML(d.navegador) + '</dd></div>' +
      '</dl>';
  }

  function initDiag() {
    renderDiag();
    window.addEventListener('online', renderDiag);
    window.addEventListener('offline', renderDiag);

    const btnAct = $('#btnForzarActualizacion');
    if (btnAct) {
      btnAct.addEventListener('click', async () => {
        btnAct.disabled = true;
        try {
          if (window.caches) {
            const ks = await caches.keys();
            await Promise.all(ks.map(k => caches.delete(k)));
          }
          if (navigator.serviceWorker) {
            const regs = await navigator.serviceWorker.getRegistrations();
            regs.forEach(r => {
              try { if (r.waiting) r.waiting.postMessage({ type: 'SKIP_WAITING' }); } catch (e) { /* noop */ }
            });
          }
        } catch (e) { /* igual recargamos */ }
        location.reload();
      });
    }

    const btnRep = $('#btnReportarProblema');
    if (btnRep) {
      btnRep.addEventListener('click', async () => {
        const d = await datosDiagnostico();
        let logs = [];
        try { logs = (await Persistencia.leerLogs(8)) || []; } catch (e) { /* noop */ }
        const lineas = [
          '--- REPORTE DE PROBLEMA · Marzialetty Analitic ---',
          'Fecha: ' + new Date().toLocaleString('es-AR'),
          'Versión instalada: v' + d.instalada + ' (' + d.estado + ')',
          'Versión publicada: ' + (d.publicada ? 'v' + d.publicada : 'no verificada'),
          'Service worker: ' + d.sw,
          'Red: ' + d.red,
          'Espacio: ' + d.espacio,
          'Navegador: ' + d.navegador + ' — ' + navigator.userAgent,
          'Últimas actividades:',
          ...(logs.length ? logs.map(l => '  · [' + fmtFecha(l.fecha) + '] ' + l.accion + (l.detalle ? ' — ' + l.detalle : '')) : ['  (vacío)']),
          '',
          'Descripción del problema:',
          '(escribí acá qué pasó y en qué pantalla)'
        ].join('\n');
        let ok = false;
        try {
          await navigator.clipboard.writeText(lineas);
          ok = true;
        } catch (e) {
          try {
            const ta = document.createElement('textarea');
            ta.value = lineas;
            document.body.appendChild(ta);
            ta.select();
            ok = document.execCommand('copy');
            ta.remove();
          } catch (e2) { ok = false; }
        }
        if (ok) aviso('📋 Diagnóstico copiado al portapapeles: pegalo en tu mensaje y contanos qué pasó.');
        else abrirModal('Copiá este reporte', (() => {
          const ta = document.createElement('textarea');
          ta.className = 'cfg-textarea-reporte';
          ta.readOnly = true;
          ta.value = lineas;
          return ta;
        })());
      });
    }
  }

  // --------------------------------------------
  // Acerca de (versión + changelog E4)
  // --------------------------------------------
  function initAcerca() {
    const el = $('#cfgVersion');
    if (el) {
      el.textContent = 'Versión ' + (window.MA_VERSION || '?') + (window.MA_BUILD ? ' · ' + window.MA_BUILD : '');
    }
    const ul = $('#cfgChangelog');
    if (ul) {
      ul.innerHTML = CHANGELOG.map(e =>
        '<li><strong>' + escapeHTML(e.v) + '</strong><ul>' +
        e.items.map(i => '<li>' + escapeHTML(i) + '</li>').join('') +
        '</ul></li>').join('');
    }
  }

  // --------------------------------------------
  // Sincronizar todos los controles con las preferencias vigentes
  // (se usa al iniciar y después de importar preferencias)
  // --------------------------------------------
  function sincronizarControles() {
    const inpNegocio = $('#inpNegocio');
    if (inpNegocio) inpNegocio.value = pref('negocio', 'Marzialetty');
    const selMoneda = $('#selMoneda');
    if (selMoneda) selMoneda.value = pref('moneda', '$');
    const selDecimales = $('#selDecimales');
    if (selDecimales) selDecimales.value = String(pref('decimales', 2));
    const inpPrefijo = $('#inpPrefijo');
    if (inpPrefijo) inpPrefijo.value = pref('excelPrefijo', '');
    const selMemoria = $('#selMemoria');
    if (selMemoria) selMemoria.value = String(pref('chatMemoria', 10));

    marcarSeg('#segFilas', 'data-filas', pref('filasPorPagina', 100));
    marcarSeg('#segModelo', 'data-modelo', pref('chatModelo', 'completo'));
    marcarSeg('#segTono', 'data-tono', pref('chatTono', 'equilibrado'));
    marcarSeg('#segLetra', 'data-letra', pref('tamanoLetra', 100));
    marcarSeg('#segTema', 'data-tema', MA_Prefs.get('tema') || 'sistema');

    [['#swPdfHallazgos', 'pdfHallazgos'], ['#swPdfHorizontal', 'pdfHorizontal'], ['#swPdfKpisExtra', 'pdfKpisExtra'],
     ['#swExcelIndicadores', 'excelIndicadores'], ['#swExcelGraficos', 'excelGraficos'],
     ['#swAltoContraste', 'altoContraste'], ['#swReducirAnim', 'reducirAnimaciones'], ['#swModoPrivado', 'modoPrivado']]
      .forEach(([id, clave]) => {
        const sw = $(id);
        if (sw) sw.checked = !!pref(clave, false);
      });

    const logo = pref('logo', null);
    const imgPrev = $('#logoPreview');
    if (imgPrev) { imgPrev.hidden = !logo; if (logo) imgPrev.src = logo; }
    const btnQuitar = $('#btnLogoQuitar');
    if (btnQuitar) btnQuitar.hidden = !logo;

    const inicio = pref('restauracion', 'preguntar');
    const form = $('#cfgInicio');
    if (form) form.querySelectorAll('input[name="cfgInicio"]').forEach(r => { r.checked = r.value === inicio; });
  }

  // --------------------------------------------
  // Init
  // --------------------------------------------
  function init() {
    renderTarjetas();
    initCuota();
    initAcciones();
    initBackups();
    initInformes();
    initIA();
    initApariencia();
    initPreferenciaInicio();
    initLog();
    initModoPrivado();
    initDiag();
    initAcerca();
    sincronizarControles();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
