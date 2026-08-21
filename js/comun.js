// ============================================
// COMUN.JS - UTILIDADES COMPARTIDAS DEL PORTAL
// Marzialetty Analitic v2.2
// Cargar SIEMPRE antes del JS de cada módulo.
// ============================================

'use strict';

(function () {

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

  window.fmtMiles = function (n, decimales = 2) {
    return Number(n || 0).toLocaleString('es-AR', { maximumFractionDigits: decimales });
  };

  window.fmtMoneda = function (n, decimales = 2) {
    return '$' + fmtMiles(n, decimales);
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

  document.addEventListener('DOMContentLoaded', initMenuMovil);
  initServiceWorker();

})();
