// ============================================
// PERSISTENCIA (IndexedDB) - Marzialetty Analitic
// Guarda los datasets cargados por sección para poder recuperarlos
// tras recargar la página. Siempre PREGUNTA antes de restaurar.
// También: puntos verdes en el menú + chip de versión (via comun.js).
// ============================================

(function () {
  'use strict';

  const DB_NOMBRE = 'marzialetty-db';
  const DB_VERSION = 1;
  const STORE_DATOS = 'datos';
  const STORE_CHATS = 'chats';
  let _dbPromesa = null;

  function abrirDB() {
    if (_dbPromesa) return _dbPromesa;
    _dbPromesa = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) { reject(new Error('sin indexedDB')); return; }
      const req = indexedDB.open(DB_NOMBRE, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_DATOS)) db.createObjectStore(STORE_DATOS);
        if (!db.objectStoreNames.contains(STORE_CHATS)) db.createObjectStore(STORE_CHATS);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return _dbPromesa;
  }

  function tx(store, modo) {
    return abrirDB().then(db => db.transaction(store, modo).objectStore(store));
  }

  function pedir(store, metodo, ...args) {
    return tx(store, 'readonly').then(s => new Promise((res, rej) => {
      const r = s[metodo](...args);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }));
  }

  window.Persistencia = {
    disponible: () => ('indexedDB' in window),

    guardar(clave, valor, store) {
      return tx(store || STORE_DATOS, 'readwrite').then(s => new Promise((res, rej) => {
        const r = s.put({ v: valor, fecha: new Date().toISOString() }, clave);
        r.onsuccess = () => res(true);
        r.onerror = () => rej(r.error);
      })).catch(e => { console.warn('Persistencia.guardar', clave, e); return false; });
    },

    // Devuelve { v, fecha } o null
    leer(clave, store) {
      return pedir(store || STORE_DATOS, 'get', clave)
        .then(r => (r && r.v !== undefined ? r : null))
        .catch(() => null);
    },

    borrar(clave, store) {
      return tx(store || STORE_DATOS, 'readwrite').then(s => new Promise((res) => {
        const r = s.delete(clave);
        r.onsuccess = () => res(true);
        r.onerror = () => res(false);
      })).catch(() => false);
    },

    // Lista de claves guardadas en un store (para Configuración / puntos del menú)
    claves(store) {
      return pedir(store || STORE_DATOS, 'getAllKeys').catch(() => []);
    },

    // --------------------------------------------
    // Banner "tenés datos guardados" con decisión del usuario
    // opciones: { clave, titulo, descripcion(datos), alRestaurar(datos),
    //             contenedor (elemento donde insertar; default upload-card) }
    // --------------------------------------------
    ofrecerRestauracion(opciones) {
      // Comportamiento elegido en Configuración: 'preguntar' (default) | 'auto' | 'nunca'
      let pref = 'preguntar';
      try { pref = localStorage.getItem('ma_restauracion') || 'preguntar'; } catch (e) { /* noop */ }
      this.leer(opciones.clave).then(reg => {
        if (!reg || pref === 'nunca') return;
        if (pref === 'auto') {
          try { opciones.alRestaurar(reg.v); } catch (e) { console.error('Error auto-restaurando datos:', e); }
          return;
        }
        const cont = opciones.contenedor ||
          document.querySelector('.upload-section') ||
          document.querySelector('.upload-card') ||
          document.querySelector('main') ||
          document.body;
        const viejo = document.getElementById('ma-banner-restore');
        if (viejo) viejo.remove();

        const desc = opciones.descripcion
          ? opciones.descripcion(reg.v)
          : JSON.stringify(reg.v).length + ' caracteres';

        const banner = document.createElement('div');
        banner.id = 'ma-banner-restore';
        banner.className = 'ma-banner-restore';
        banner.innerHTML =
          '<div class="ma-br-texto">' +
          '<strong>📁 Tenés datos guardados</strong>' +
          '<span>' + escapeHTML(desc) + ' · guardados el ' +
          new Date(reg.fecha).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) +
          '</span></div>' +
          '<div class="ma-br-botones">' +
          '<button type="button" class="btn btn-primary btn-sm" data-ma="usar">Usar datos guardados</button>' +
          '<button type="button" class="btn btn-secondary btn-sm" data-ma="cero">Empezar de cero</button>' +
          '</div>';

        banner.querySelector('[data-ma="usar"]').addEventListener('click', () => {
          banner.remove();
          try { opciones.alRestaurar(reg.v); } catch (e) {
            console.error('Error restaurando datos:', e);
            showStatusSafe('❌ No se pudieron restaurar los datos guardados.', 'error');
          }
        });
        banner.querySelector('[data-ma="cero"]').addEventListener('click', () => {
          this.borrar(opciones.clave);
          banner.remove();
          if (opciones.alVaciar) opciones.alVaciar();
        });

        cont.insertAdjacentElement('afterbegin', banner);

        function showStatusSafe(msg, tipo) {
          if (typeof window.showStatus === 'function') window.showStatus(msg, tipo);
          else alert(msg);
        }
      });
    }
  };

  // --------------------------------------------
  // Puntos verdes en el menú según datos guardados
  // --------------------------------------------
  const SECCIONES_IDB = [
    { clave: 'ventas', patron: /ventas/ },
    { clave: 'costos', patron: /costos/ },
    { clave: 'stock', patron: /stock/ }
  ];
  const DASH_PREFIX = 'marzialetty_dash_';

  function pintarPuntosMenu() {
    const links = document.querySelectorAll('.main-nav .nav-link');
    if (!links.length) return;
    const conDatos = {};
    let pendientes = SECCIONES_IDB.length;

    SECCIONES_IDB.forEach(({ clave }) => {
      Persistencia.leer(clave).then(reg => {
        conDatos[clave] = !!reg;
        if (--pendientes === 0) pintar(conDatos);
      });
    });
    // Dashboard: su persistencia propia en localStorage (data-manager)
    try {
      conDatos.dashboard = ['ventas_v1', 'movimientos_v1', 'costos_v1']
        .some(k => !!localStorage.getItem(DASH_PREFIX + k));
    } catch (e) { /* sin localStorage */ }
    pintar(conDatos);

    function pintar(mapa) {
      links.forEach(a => {
        const href = (a.getAttribute('href') || '').toLowerCase();
        let clave = null;
        if (/ventas/.test(href)) clave = 'ventas';
        else if (/costos/.test(href)) clave = 'costos';
        else if (/stock/.test(href)) clave = 'stock';
        else if (/dashboard/.test(href)) clave = 'dashboard';
        if (!clave || !mapa[clave]) return;
        if (a.querySelector('.ma-dot')) return;
        const dot = document.createElement('span');
        dot.className = 'ma-dot';
        dot.title = 'Con datos cargados';
        a.appendChild(dot);
      });
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', pintarPuntosMenu);
    } else {
      pintarPuntosMenu();
    }
  }
})();
