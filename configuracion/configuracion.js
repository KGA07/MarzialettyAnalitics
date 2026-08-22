// ============================================
// CONFIGURACION.JS - Marzialetty Analitic
// Preferencias del portal y gestión de los datos
// guardados en este navegador (IndexedDB +
// localStorage del Dashboard + chats).
// ============================================

(function () {
  'use strict';

  const PREF_RESTAURACION = 'ma_restauracion';
  const DASH_PREFIX = 'marzialetty_dash_';
  const CLAVES_DASH = [
    { clave: 'ventas_v1', nombre: 'Ventas' },
    { clave: 'movimientos_v1', nombre: 'Movimientos de stock' },
    { clave: 'costos_v1', nombre: 'Costos' }
  ];
  const TEXTO_PREF = {
    preguntar: 'preguntar cada vez',
    auto: 'restaurar automáticamente',
    nunca: 'no ofrecer restaurar'
  };

  // --------------------------------------------
  // Utilidades
  // --------------------------------------------
  function $(sel) { return document.querySelector(sel); }

  function fmtNum(n) { return Number(n || 0).toLocaleString('es-AR'); }

  function fmtFecha(iso) {
    try {
      return new Date(iso).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });
    } catch (e) { return ''; }
  }

  function tamanoKB(valor) {
    let texto = '';
    try { texto = JSON.stringify(valor) || ''; } catch (e) { return 0; }
    return Math.max(1, Math.round((texto.length * 2) / 1024));
  }

  function escapeHTML(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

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
  function leerDashboard() {
    const presentes = [];
    let bytes = 0;
    try {
      CLAVES_DASH.forEach(function (d) {
        const raw = localStorage.getItem(DASH_PREFIX + d.clave);
        if (!raw) return;
        presentes.push(d.nombre.toLowerCase());
        bytes += raw.length * 2;
      });
    } catch (e) { /* sin localStorage */ }
    return {
      hayDatos: presentes.length > 0,
      detalle: presentes.length ? presentes.join(', ') : '',
      kb: Math.max(1, Math.round(bytes / 1024))
    };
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
      (conDatos
        ? '<button type="button" class="btn btn-danger btn-sm" data-borrar="' + t.id + '">🗑 Borrar</button>'
        : '') +
      '</div></div>'
    );
  }

  async function renderTarjetas() {
    const grid = $('#storageGrid');
    if (!grid || !window.Persistencia || !Persistencia.disponible()) {
      if (grid) grid.innerHTML = '<div class="cfg-cargando">Este navegador no soporta almacenamiento local.</div>';
      return;
    }
    grid.innerHTML = '<div class="cfg-cargando">Consultando almacenamiento…</div>';

    try {
      var resultados = await Promise.all([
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
        fecha: regs.ventas ? fmtFecha(regs.ventas.fecha) : ''
      },
      {
        id: 'stock', icono: '📦', nombre: 'Stock',
        detalle: regs.stock ? describir('stock', regs.stock.v) : '',
        fecha: regs.stock ? fmtFecha(regs.stock.fecha) : ''
      },
      {
        id: 'costos', icono: '🏷️', nombre: 'Costos',
        detalle: regs.costos ? describir('costos', regs.costos.v) : '',
        fecha: regs.costos ? fmtFecha(regs.costos.fecha) : ''
      },
      {
        id: 'dashboard', icono: '📊', nombre: 'Dashboard',
        detalle: (function () {
          const d = leerDashboard();
          return d.hayDatos ? (d.detalle + ' · ~' + d.kb + ' KB') : '';
        })(),
        fecha: ''
      },
      {
        id: 'chats', icono: '💬', nombre: 'Chats con IA',
        detalle: chatsClaves.length
          ? fmtNum(chatsClaves.length) + (chatsClaves.length === 1 ? ' conversación' : ' conversaciones')
          : '',
        fecha: ''
      }
    ];

    grid.innerHTML = tarjetas.map(tarjetaHTML).join('');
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
        const btn = ev.target.closest('[data-borrar]');
        if (!btn) return;
        const id = btn.getAttribute('data-borrar');
        const nombres = { ventas: 'los datos de Ventas', stock: 'los datos de Stock', costos: 'los datos de Costos', dashboard: 'los datos del Dashboard', chats: 'las conversaciones del asistente IA' };
        if (!confirm('¿Borrar ' + (nombres[id] || 'estos datos') + '? Esta acción no se puede deshacer.')) return;
        btn.disabled = true;
        const ok = await borrarPorId(id);
        aviso(ok ? '🗑 Datos borrados. El menú se actualiza al recargar la página.' : 'No se pudieron borrar los datos.', ok ? 'ok' : 'error');
        renderTarjetas();
      });
    }

    const btnTodo = $('#btnLiberarTodo');
    if (btnTodo) {
      btnTodo.addEventListener('click', async function () {
        if (!confirm('¿Borrar TODOS los datos guardados en este navegador?\n\nSe eliminan: ventas, stock, costos, datos del Dashboard y conversaciones del chat.\nLos archivos originales en tu computadora no se tocan.')) return;
        btnTodo.disabled = true;
        try {
          await Promise.all(['ventas', 'stock', 'costos'].map(function (c) { return Persistencia.borrar(c); }));
          const chatsClaves = await Persistencia.claves('chats');
          await Promise.all(chatsClaves.map(function (c) { return Persistencia.borrar(c, 'chats'); }));
          CLAVES_DASH.forEach(function (d) {
            try { localStorage.removeItem(DASH_PREFIX + d.clave); } catch (e) { /* noop */ }
          });
          aviso('🧹 Listo, todos los datos fueron liberados.');
        } catch (e) {
          aviso('Ocurrió un error al liberar los datos.', 'error');
        }
        btnTodo.disabled = false;
        renderTarjetas();
      });
    }

    const btnRefrescar = $('#btnRefrescar');
    if (btnRefrescar) btnRefrescar.addEventListener('click', renderTarjetas);
  }

  // --------------------------------------------
  // Tema claro / oscuro / sistema
  // --------------------------------------------
  function temaGuardado() {
    try { return localStorage.getItem('ma_tema'); } catch (e) { return null; }
  }

  function marcarTemaActivo(eleccion) {
    document.querySelectorAll('#segTema [data-tema]').forEach(function (b) {
      b.classList.toggle('activo', b.dataset.tema === eleccion);
    });
  }

  function aplicarTemaElegido(eleccion) {
    try {
      if (eleccion === 'sistema') localStorage.removeItem('ma_tema');
      else localStorage.setItem('ma_tema', eleccion);
    } catch (e) { /* modo privado */ }
    let efectivo = eleccion;
    if (eleccion === 'sistema') {
      efectivo = (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
    }
    document.documentElement.dataset.theme = efectivo;
    window.dispatchEvent(new CustomEvent('tema-cambiado', { detail: { tema: efectivo } }));
    marcarTemaActivo(eleccion);
    aviso(eleccion === 'sistema'
      ? 'Tema según la configuración del sistema.'
      : 'Tema ' + (eleccion === 'dark' ? 'oscuro' : 'claro') + ' activado.');
  }

  function initTemaSelector() {
    const grupo = $('#segTema');
    if (!grupo) return;
    marcarTemaActivo(temaGuardado() || 'sistema');
    grupo.addEventListener('click', function (ev) {
      const btn = ev.target.closest('[data-tema]');
      if (!btn) return;
      aplicarTemaElegido(btn.dataset.tema);
    });
  }

  // --------------------------------------------
  // Preferencia "al iniciar las secciones"
  // --------------------------------------------
  function initPreferenciaInicio() {
    const form = $('#cfgInicio');
    if (!form) return;
    let pref = 'preguntar';
    try { pref = localStorage.getItem(PREF_RESTAURACION) || 'preguntar'; } catch (e) { /* noop */ }
    form.querySelectorAll('input[name="cfgInicio"]').forEach(function (r) {
      r.checked = r.value === pref;
    });
    form.addEventListener('change', function (ev) {
      if (ev.target.name !== 'cfgInicio') return;
      try { localStorage.setItem(PREF_RESTAURACION, ev.target.value); } catch (e) { /* noop */ }
      aviso('Listo: al iniciar las secciones, ' + (TEXTO_PREF[ev.target.value] || ev.target.value) + '.');
    });
  }

  // --------------------------------------------
  // Acerca de
  // --------------------------------------------
  function initAcerca() {
    const el = $('#cfgVersion');
    if (!el) return;
    el.textContent = 'Versión ' + (window.MA_VERSION || '?') + (window.MA_BUILD ? ' · ' + window.MA_BUILD : '');
  }

  // --------------------------------------------
  // Init
  // --------------------------------------------
  function init() {
    renderTarjetas();
    initAcciones();
    initTemaSelector();
    initPreferenciaInicio();
    initAcerca();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
