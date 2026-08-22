// ============================================
// TABLA PRO - búsqueda + orden por columna
// Se integra con la paginación que ya tienen las secciones:
// cada sección llama TablaPro.filtrar() antes de paginar.
// El encabezado fijo es CSS (styles.css).
// ============================================

(function () {
  'use strict';

  const estados = {}; // seccion -> { busqueda, sortCampo, sortDir }

  function estadoDe(seccion) {
    if (!estados[seccion]) estados[seccion] = { busqueda: '', sortCampo: null, sortDir: 1 };
    return estados[seccion];
  }

  window.TablaPro = {
    // filas: array de objetos; campos: [{campo, texto?(d)}...] alineados con los <th>
    // Devuelve el array filtrado y ordenado según el estado de la sección.
    filtrar(seccion, filas, campos) {
      const est = estadoDe(seccion);
      let salida = filas;

      if (est.busqueda) {
        const q = est.busqueda.toLowerCase();
        salida = salida.filter(d => campos.some(c =>
          String(c.texto ? c.texto(d) : (d[c.campo] ?? '')).toLowerCase().includes(q)));
      }
      if (est.sortCampo) {
        const cfg = campos.find(c => c.campo === est.sortCampo);
        const val = d => {
          const v = cfg && cfg.texto ? cfg.texto(d) : d[est.sortCampo];
          if (v == null) return '';
          if (typeof v === 'number') return v;
          const n = parseFloat(String(v).replace(/\./g, '').replace(',', '.').replace(/[^0-9.\-]/g, ''));
          return isFinite(n) && String(v).match(/[0-9]/) ? n : String(v).toLowerCase();
        };
        salida = [...salida].sort((a, b) => {
          const va = val(a), vb = val(b);
          if (va < vb) return -1 * est.sortDir;
          if (va > vb) return 1 * est.sortDir;
          return 0;
        });
      }
      return salida;
    },

    // Inyecta el buscador sobre la tabla y conecta clicks en <th> (por índice).
    // columnas: mismo array de `campos` que filtrar(); onChange: re-render callback.
    controles(seccion, tablaEl, campos, onChange) {
      if (!tablaEl || tablaEl.dataset.maPro === '1') {
        this.refrescarIndicadores(seccion, tablaEl);
        return;
      }
      tablaEl.dataset.maPro = '1';
      const est = estadoDe(seccion);

      // buscador
      const cont = document.createElement('div');
      cont.className = 'ma-tabla-controles';
      cont.innerHTML =
        '<input type="search" class="ma-tabla-buscar" placeholder="🔍 Buscar en la tabla..." aria-label="Buscar en la tabla">';
      tablaEl.parentElement.insertBefore(cont, tablaEl);
      let timer = null;
      cont.querySelector('.ma-tabla-buscar').addEventListener('input', (e) => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          est.busqueda = e.target.value.trim();
          onChange();
        }, 180);
      });

      // orden por click en th (alineado por índice con `campos`)
      const ths = tablaEl.querySelectorAll('thead th');
      ths.forEach((th, i) => {
        if (!campos[i]) return;
        th.style.cursor = 'pointer';
        th.title = 'Clic para ordenar';
        th.addEventListener('click', () => {
          const campo = campos[i].campo;
          if (est.sortCampo === campo) est.sortDir *= -1;
          else { est.sortCampo = campo; est.sortDir = 1; est.sortIdx = i; }
          this.refrescarIndicadores(seccion, tablaEl);
          onChange();
        });
      });
    },

    refrescarIndicadores(seccion, tablaEl) {
      const est = estadoDe(seccion);
      if (!tablaEl) return;
      const ths = tablaEl.querySelectorAll('thead th');
      ths.forEach(th => th.classList.remove('ma-sort-asc', 'ma-sort-desc'));
      if (est.sortCampo != null && ths[est.sortIdx]) {
        ths[est.sortIdx].classList.add(est.sortDir === 1 ? 'ma-sort-asc' : 'ma-sort-desc');
      }
    }
  };
})();
