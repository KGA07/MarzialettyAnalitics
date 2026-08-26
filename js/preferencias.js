// ============================================
// PREFERENCIAS.JS - Centro único de preferencias
// Marzialetty Analitic (CFG-G1)
// --------------------------------------------
// Todas las preferencias del portal viven en UNA clave de
// localStorage ("ma_prefs_v1"), con valores por defecto,
// validación y migración automática desde las claves viejas
// (ma_tema, ma_restauracion), que siguen espejándose para que
// cualquier página en caché siga funcionando igual.
// Además aplica al cargar: tamaño de letra (D1), alto contraste
// (D2), menos animaciones (D3) y atajos de teclado (D4).
// Funciona también en Node (tests) sin DOM.
// ============================================

(function (global) {
  'use strict';

  var CLAVE = 'ma_prefs_v1';

  // ---------- Valores por defecto ----------
  var DEFAULTS = {
    tema: 'sistema',            // light | dark | sistema
    restauracion: 'preguntar',  // preguntar | auto | nunca
    tamanoLetra: 100,           // 90 | 100 | 110 | 125 (% sobre rem)
    altoContraste: false,       // D2
    reducirAnimaciones: false,  // D3
    filasPorPagina: 100,        // 25 | 50 | 100 (igual al valor histórico)
    negocio: 'Marzialetty',     // B1
    logo: null,                 // B2 dataURL (png/jpg, <=400KB)
    moneda: '$',                // B3
    decimales: 2,               // B3
    pdfHallazgos: true,         // B5
    pdfHorizontal: false,       // B5
    pdfKpisExtra: true,         // B5 (KPIs 5 y 6)
    excelIndicadores: true,     // B6
    excelGraficos: true,        // B6
    excelPrefijo: '',           // B6
    chatModelo: 'completo',     // C2 rapido | completo
    chatTono: 'equilibrado',    // C3 resumido | equilibrado | detallado
    chatMemoria: 10,            // C6 10 | 20 | 40
    modoPrivado: false          // F3
  };

  // ---------- Validadores por clave ----------
  function unaDe(opciones) {
    return function (v) { return opciones.indexOf(v) !== -1 ? v : null; };
  }
  var VALIDADORES = {
    tema: unaDe(['light', 'dark', 'sistema']),
    restauracion: unaDe(['preguntar', 'auto', 'nunca']),
    tamanoLetra: unaDe([90, 100, 110, 125]),
    altoContraste: function (v) { return typeof v === 'boolean' ? v : null; },
    reducirAnimaciones: function (v) { return typeof v === 'boolean' ? v : null; },
    filasPorPagina: unaDe([25, 50, 100]),
    negocio: function (v) {
      if (typeof v !== 'string') return null;
      v = v.trim().slice(0, 40);
      return v === '' ? DEFAULTS.negocio : v;
    },
    logo: function (v) {
      if (v === null || v === undefined || v === '') return null;
      if (typeof v !== 'string') return null;
      if (!/^data:image\/(png|jpe?g);base64,/.test(v)) return null;
      if (v.length > 550000) return null; // ~400KB de imagen
      return v;
    },
    moneda: function (v) {
      if (typeof v !== 'string') return null;
      v = v.trim().slice(0, 4);
      return v === '' ? DEFAULTS.moneda : v;
    },
    decimales: unaDe([0, 1, 2]),
    pdfHallazgos: function (v) { return typeof v === 'boolean' ? v : null; },
    pdfHorizontal: function (v) { return typeof v === 'boolean' ? v : null; },
    pdfKpisExtra: function (v) { return typeof v === 'boolean' ? v : null; },
    excelIndicadores: function (v) { return typeof v === 'boolean' ? v : null; },
    excelGraficos: function (v) { return typeof v === 'boolean' ? v : null; },
    excelPrefijo: function (v) {
      if (typeof v !== 'string') return '';
      return v.replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 20);
    },
    chatModelo: unaDe(['rapido', 'completo']),
    chatTono: unaDe(['resumido', 'equilibrado', 'detallado']),
    chatMemoria: unaDe([10, 20, 40]),
    modoPrivado: function (v) { return typeof v === 'boolean' ? v : null; }
  };

  // ---------- Almacenamiento (inyectable para tests) ----------
  var _storage = null;
  function storage() {
    if (_storage) return _storage;
    try {
      if (typeof localStorage !== 'undefined') return localStorage;
    } catch (e) { /* acceso bloqueado */ }
    _storage = {
      getItem: function () { return null; },
      setItem: function () {},
      removeItem: function () {}
    };
    return _storage;
  }

  // ---------- Lectura / escritura cruda ----------
  function leerCrudo() {
    var txt = null;
    try { txt = storage().getItem(CLAVE); } catch (e) { /* noop */ }
    if (!txt || typeof txt !== 'string') return null;
    try {
      var obj = JSON.parse(txt);
      return (obj && typeof obj === 'object' && !Array.isArray(obj)) ? obj : null;
    } catch (e) { return null; }
  }

  function escribirCrudo(obj) {
    try { storage().setItem(CLAVE, JSON.stringify(obj)); return true; }
    catch (e) { return false; }
  }

  // Sanitiza un objeto parcial contra DEFAULTS + VALIDADORES
  function sanear(parcial, base) {
    var salida = {};
    var fuente = base || {};
    Object.keys(DEFAULTS).forEach(function (k) { salida[k] = fuente[k] !== undefined ? fuente[k] : DEFAULTS[k]; });
    if (parcial && typeof parcial === 'object') {
      Object.keys(parcial).forEach(function (k) {
        if (!(k in VALIDADORES)) return; // clave desconocida: ignorada
        var val = VALIDADORES[k](parcial[k]);
        if (val !== null && val !== undefined) salida[k] = val;
      });
    }
    return salida;
  }

  // ---------- Migración desde claves viejas ----------
  function migrar() {
    var existente = leerCrudo();
    if (existente) return sanear(null, existente);
    var heredado = {};
    try {
      var temaViejo = storage().getItem('ma_tema');
      if (temaViejo === 'light' || temaViejo === 'dark') heredado.tema = temaViejo;
      var restoViejo = storage().getItem('ma_restauracion');
      if (restoViejo === 'preguntar' || restoViejo === 'auto' || restoViejo === 'nunca') {
        heredado.restauracion = restoViejo;
      }
    } catch (e) { /* noop */ }
    var inicial = sanear(heredado);
    escribirCrudo(inicial);
    return inicial;
  }

  var _prefs = migrar();

  // Espejos de compatibilidad: páginas viejas en caché leen estas claves
  function reflejarLegado(clave, valor) {
    try {
      if (clave === 'tema') {
        if (valor === 'sistema') storage().removeItem('ma_tema');
        else storage().setItem('ma_tema', valor);
      } else if (clave === 'restauracion') {
        storage().setItem('ma_restauracion', valor);
      }
    } catch (e) { /* noop */ }
  }

  // ---------- Aplicación visual temprana ----------
  function aplicarVisuales() {
    if (typeof document === 'undefined' || !document.documentElement) return;
    var raiz = document.documentElement;
    raiz.style.fontSize = _prefs.tamanoLetra + '%';
    raiz.classList.toggle('ma-alto-contraste', !!_prefs.altoContraste);
    raiz.classList.toggle('ma-sin-anim', !!_prefs.reducirAnimaciones);
  }

  // ---------- API pública ----------
  var api = {
    CLAVE: CLAVE,

    get: function (clave) {
      if (!(clave in DEFAULTS)) return undefined;
      // El tema tiene un segundo escritor vivo (botón claro/oscuro de comun.js,
      // presente en todas las páginas, incluso en cachés viejas): la clave
      // heredada manda y aquí se re-sincroniza en cada lectura.
      if (clave === 'tema') {
        try {
          var legado = storage().getItem('ma_tema');
          if ((legado === 'light' || legado === 'dark') && _prefs.tema !== legado) {
            _prefs.tema = legado;
            escribirCrudo(_prefs);
          } else if (!legado && _prefs.tema !== 'sistema') {
            _prefs.tema = 'sistema';
            escribirCrudo(_prefs);
          }
        } catch (e) { /* noop */ }
      }
      return _prefs[clave];
    },

    set: function (clave, valor) {
      if (!(clave in VALIDADORES)) return false;
      var limpio = VALIDADORES[clave](valor);
      if (limpio === null || limpio === undefined) return false;
      _prefs[clave] = limpio;
      var ok = escribirCrudo(_prefs);
      reflejarLegado(clave, limpio);
      if (clave === 'tamanoLetra' || clave === 'altoContraste' || clave === 'reducirAnimaciones') aplicarVisuales();
      if (typeof document !== 'undefined') {
        try {
          document.dispatchEvent(new CustomEvent('ma-prefs', { detail: { clave: clave, valor: limpio } }));
          if (clave === 'tema' && limpio !== 'sistema') {
            document.documentElement.dataset.theme = limpio;
          } else if (clave === 'tema' && typeof matchMedia === 'function') {
            document.documentElement.dataset.theme =
              matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
          }
        } catch (e) { /* entorno sin DOM completo */ }
      }
      return ok;
    },

    todo: function () { return sanear(null, _prefs); },

    // Fusiona un objeto parcial validándolo (usado por importar preferencias)
    reemplazar: function (parcial) {
      _prefs = sanear(parcial, _prefs);
      var ok = escribirCrudo(_prefs);
      reflejarLegado('tema', _prefs.tema);
      reflejarLegado('restauracion', _prefs.restauracion);
      aplicarVisuales();
      return ok;
    },

    restablecer: function () {
      _prefs = sanear(null);
      var ok = escribirCrudo(_prefs);
      reflejarLegado('tema', _prefs.tema);
      reflejarLegado('restauracion', _prefs.restauracion);
      aplicarVisuales();
      return ok;
    },

    // Valida estructura de un backup antes de importar (lo usa Configuración)
    validarBackup: function (obj, tiposValidos) {
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return 'El archivo no tiene el formato esperado.';
      if (obj.app !== 'marzialetty-analitic') return 'El archivo no es una copia de este portal.';
      if (tiposValidos.indexOf(obj.tipo) === -1) return 'El archivo no es del tipo esperado (' + tiposValidos.join(' / ') + ').';
      if (typeof obj.versionFormato !== 'number' || obj.versionFormato > 1) return 'La copia fue hecha con una versión más nueva. Actualizá el portal primero.';
      return null;
    },

    // Para tests: permitir almacenamiento alternativo antes del primer uso
    _usarStorage: function (s) { _storage = s; _prefs = migrar(); },
    _aplicarVisuales: aplicarVisuales
  };

  // ---------- Atajos de teclado (D4) ----------
  // Alt+I Inicio · Alt+V Ventas · Alt+C Costos · Alt+S Stock
  // Alt+D Dashboard · Alt+P Configuración (Preferencias)
  var ATAJOS = [
    { tecla: 'i', ruta: '/index.html', nombre: 'Inicio' },
    { tecla: 'v', ruta: '/ventas/', nombre: 'Ventas' },
    { tecla: 'c', ruta: '/costos/', nombre: 'Costos' },
    { tecla: 's', ruta: '/stock/', nombre: 'Stock' },
    { tecla: 'd', ruta: '/Dashboard/', nombre: 'Dashboard' },
    { tecla: 'p', ruta: '/configuracion/', nombre: 'Configuración' }
  ];

  function initAtajos() {
    if (typeof document === 'undefined') return;
    document.addEventListener('keydown', function (e) {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      var t = (e.key || '').toLowerCase();
      if (!t || t.length !== 1) return;
      var atajo = null;
      for (var i = 0; i < ATAJOS.length; i++) {
        if (ATAJOS[i].tecla === t) { atajo = ATAJOS[i]; break; }
      }
      if (!atajo) return;
      // Los atajos elegidos no colisionan con combinaciones del navegador.
      e.preventDefault();
      // Profundidad real del directorio actual para armar ruta relativa:
      // "/" -> 0 · "/ventas/ventas.html" -> 1
      var segs = location.pathname.split('/');
      var profundidad = Math.max(0, segs.length - 2);
      var prefijo = new Array(profundidad + 1).join('../');
      location.href = prefijo + atajo.ruta.replace(/^\//, '');
    });
  }

  // ---------- Init en navegador ----------
  if (typeof document !== 'undefined') {
    aplicarVisuales();
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initAtajos);
    } else {
      initAtajos();
    }
  }

  global.MA_Prefs = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

})(typeof window !== 'undefined' ? window : globalThis);
