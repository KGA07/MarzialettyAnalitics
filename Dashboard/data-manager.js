// ============================================
// DATA MANAGER - CARGA Y PROCESAMIENTO DE ARCHIVOS
// Ventas | Movimientos de Stock | Precios de Costos
// ============================================

'use strict';

const DataManager = (() => {

  // ============================================
  // CONFIGURACIÓN
  // ============================================

  const STORAGE_PREFIX = 'marzialetty_dash_';
  const CLAVES = { ventas: 'ventas_v1', movimientos: 'movimientos_v1', costos: 'costos_v1' };

  // Mapeo opcional de códigos de depósito a nombres de sucursal.
  // Sobrescrito por config.json -> mapaDepositos
  const NOMBRES_DEPOSITOS = { '02': 'Las Heras', '04': 'Pico Truncado' };

  // Sucursales configurables (config.json -> sucursales)
  const SUCURSALES = ['Las Heras', 'Pico Truncado'];

  const SUCURSAL_TODAS = 'Ambas sucursales';

  // Tipos de comprobante que se consideran transferencias internas
  // (excluidos del cálculo de compras): TRA=transferencia, EPT=entrada por transferencia
  const TIPOS_TRANSFERENCIA = ['TRA', 'EPT'];

  // Prioridad de columnas de costo: reposición -> última compra -> standard
  const FUENTES_COSTO = [
    { candidatos: ['importe reposicion'], etiqueta: 'Reposición' },
    { candidatos: ['importe moneda corriente ultima compra', 'importe ultima compra'], etiqueta: 'Última compra' },
    { candidatos: ['importe moneda corriente costo standard', 'importe costo standard'], etiqueta: 'Costo standard' }
  ];

  const MESES_NOMBRES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

  const state = {
    ventas: [],
    movimientos: [],
    costos: {},
    meta: { ventas: null, movimientos: null, costos: null },
    archivos: { ventas: [], movimientos: [], costos: [] },
    modo: 'demo',
    avisoCuota: false
  };

  // ============================================
  // UTILIDADES DE PARSING
  // ============================================

  function norm(v) {
    return String(v == null ? '' : v)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v == null) return 0;
    let s = String(v).replace(/[$\s\u00a0]/g, '');
    if (!s) return 0;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    const n = parseFloat(s);
    return isFinite(n) ? n : 0;
  }

  function fecha(v) {
    if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
    if (typeof v === 'number' && isFinite(v)) {
      const ms = Math.round((v - 25569) * 86400 * 1000);
      const d = new Date(ms);
      return isNaN(d.getTime()) ? null : new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    }
    if (v == null) return null;
    const s = String(v).trim();
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    m = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})/);
    if (m) {
      let anio = +m[3];
      if (anio < 100) anio += 2000;
      return new Date(anio, +m[2] - 1, +m[1]);
    }
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  }

  function mesKey(d) {
    if (!d) return null;
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }

  function fechaClave(d) {
    if (!d) return null;
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function etiquetaMes(key) {
    if (!key) return '';
    const [a, m] = key.split('-');
    return MESES_NOMBRES[+m - 1] + ' ' + a;
  }

  function truncar(s, n) {
    s = String(s || '');
    return s.length > n ? s.substring(0, n - 1) + '…' : s;
  }

  function fmtMiles(n) {
    return Math.round(n).toLocaleString('es-AR');
  }

  // --------------------------------------------
  // LITROS POR ENVASE
  // 1) Columna "Descripción Adicional" (contenido del envase: 1 / 3,6 / 20 / 25)
  // 2) Fallback: parsear la descripción ("... 20L", "... 1/4L", "... 25Kg")
  // Kg se cuenta 1:1 como litro (convención del rubro pinturería).
  // --------------------------------------------
  const RE_ENVASE = /(\d+(?:[.,]\d+)?(?:\/\d+)?)\s*(LT|LTS|L|KG|KGS)\b/i;

  function fraccionAStr(s) {
    const m = String(s).trim().match(/^(\d+(?:[.,]\d+)?)\/(\d+)$/);
    if (m) return num(m[1]) / num(m[2]);
    return num(s);
  }

  function litrosDesdeDescripcion(desc) {
    if (!desc) return 0;
    const m = String(desc).match(RE_ENVASE);
    if (!m) return 0;
    let v = fraccionAStr(m[1]);
    const unidad = m[2].toUpperCase();
    if (unidad === 'ML') v = v / 1000;
    return v > 0 ? v : 0;
  }

  function calcularLitrosUnidad(descAdicional, descripcion) {
    let lu = descAdicional != null && String(descAdicional).trim() !== '' ? num(descAdicional) : 0;
    if (lu > 0) return lu;
    return litrosDesdeDescripcion(descripcion);
  }

  // Aviso de progreso tolerante (el overlay solo existe en el navegador)
  function avisarCarga(texto) {
    try {
      if (typeof window !== 'undefined' && typeof window.mostrarCarga === 'function') {
        window.mostrarCarga(texto);
      }
    } catch (e) { /* noop */ }
  }

  // ============================================
  // DETECCIÓN DE TIPO DE ARCHIVO
  // ============================================

  const FIRMAS = {
    ventas: ['litros totales', 'cliente', 'razon social', 'clasificacion', 'cantidad', 'fecha'],
    movimientos: ['cod_artic', 'entrada', 'salida', 'fecha_mov', 'origen'],
    costos: ['importe reposicion', 'ultima compra', 'costo standard']
  };

  function puntuarHeaders(headers) {
    const h = headers.map(norm);
    const res = {};
    for (const [tipo, tokens] of Object.entries(FIRMAS)) {
      res[tipo] = tokens.filter(t => h.some(x => x.includes(t))).length;
    }
    return res;
  }

  function detectarTipo(headers) {
    const scores = puntuarHeaders(headers);
    let mejor = null, max = 1;
    for (const [tipo, s] of Object.entries(scores)) {
      if (s > max) { max = s; mejor = tipo; }
    }
    return mejor;
  }

  function detectarFilaCabecera(aoa) {
    let mejorIdx = -1, mejorScore = 0, mejorTipo = null;
    const limite = Math.min(aoa.length, 6);
    for (let i = 0; i < limite; i++) {
      const fila = (aoa[i] || []).filter(c => c != null && String(c).trim() !== '');
      if (fila.length < 3) continue;
      const tipo = detectarTipo(fila);
      const score = tipo ? puntuarHeaders(fila)[tipo] : 0;
      if (tipo && score > mejorScore) {
        mejorScore = score; mejorIdx = i; mejorTipo = tipo;
      }
    }
    return { fila: mejorIdx, tipo: mejorTipo };
  }

  function buscarCol(headers, candidatos, excluir) {
    const excl = excluir || [];
    const h = headers.map(norm);
    for (const cand of candidatos) {
      const exacto = h.findIndex((x, i) => x === cand && !excl.includes(i));
      if (exacto !== -1) return exacto;
    }
    for (const cand of candidatos) {
      const idx = h.findIndex((x, i) => x.includes(cand) && !excl.includes(i));
      if (idx !== -1) return idx;
    }
    return -1;
  }

  // ============================================
  // CONVERSORES A MODELO INTERNO
  // ============================================

  function aVentas(aoa, filaCab, sucursal) {
    const headers = aoa[filaCab];
    const c = {
      codigo: buscarCol(headers, ['codigo', 'cod. articulo', 'cod articulo', 'codigo articulo']),
      descripcion: buscarCol(headers, ['descripcion']),
      litrosUnidad: buscarCol(headers, ['litros/unidad', 'litros unidad']),
      descAdicional: buscarCol(headers, ['descripcion adicional', 'desc adicional', 'adicional']),
      cantidad: buscarCol(headers, ['cantidad']),
      // 'Litros' simple: columna del histórico maestro de la contadora
      litrosTotales: buscarCol(headers, ['litros totales', 'litros']),
      total: -1,
      cliente: buscarCol(headers, ['cliente']),
      clasificacion: buscarCol(headers, ['clasificacion']),
      fecha: buscarCol(headers, ['fecha']),
      // Orden específico→genérico: evita confundir "Tipo" de producto con el comprobante
      tipo: buscarCol(headers, ['tipo de comprobante', 'tipo comprobante', 'tipo comp', 'tipocomp', 'tipo']),
      sucursalCol: buscarCol(headers, ['sucursal']),
      nroComp: buscarCol(headers, ['nro. comprobante', 'nro comprobante', 'nro. comp', 'nro comp'])
    };
    c.total = buscarCol(headers, ['total ($)', 'total $', 'importe total', 'total'], [c.litrosTotales]);
    c.cliente = buscarCol(headers, ['cliente', 'razon social', 'razon']);
    const faltantes = ['descripcion', 'total', 'fecha'].filter(k => c[k] === -1);
    if (faltantes.length) {
      throw new Error('Columnas de ventas no encontradas: ' + faltantes.join(', '));
    }
    const filas = [];
    for (let i = filaCab + 1; i < aoa.length; i++) {
      const r = aoa[i];
      if (!r || r.every(x => x == null || String(x).trim() === '')) continue;
      // Descartar filas de totales que agregan algunos exports de Tango
      const codCelda = c.codigo !== -1 ? String(r[c.codigo] ?? '').trim() : '';
      if (codCelda.toLowerCase() === 'total') continue;
      const f = fecha(c.fecha !== -1 ? r[c.fecha] : null);
      const descripcion = c.descripcion !== -1 ? String(r[c.descripcion] ?? '').trim() : '(sin nombre)';
      const luCol = c.litrosUnidad !== -1 ? num(r[c.litrosUnidad]) : 0;
      const litrosUnidad = luCol > 0
        ? luCol
        : calcularLitrosUnidad(c.descAdicional !== -1 ? r[c.descAdicional] : null, descripcion);
      const cantidad = c.cantidad !== -1 ? num(r[c.cantidad]) : 0;
      // Litros de la fila: columna explícita del maestro/export si existe
      // (se respeta tal cual, incluso 0 o negativos de N/C); si no hay
      // columna, envase x cantidad.
      const litrosExplicito = c.litrosTotales !== -1 ? Number(r[c.litrosTotales]) : NaN;
      const litrosTotales = isFinite(litrosExplicito) && litrosExplicito !== 0
        ? litrosExplicito
        : (isFinite(litrosExplicito) ? 0 : litrosUnidad * cantidad);
      const sucFila = c.sucursalCol !== -1 ? String(r[c.sucursalCol] ?? '').trim() : '';
      filas.push({
        codigo: c.codigo !== -1 ? String(r[c.codigo] ?? '').trim() : '',
        descripcion,
        litrosUnidad,
        cantidad,
        litrosTotales,
        total: c.total !== -1 ? num(r[c.total]) : 0,
        cliente: c.cliente !== -1 ? String(r[c.cliente] ?? '').trim() : '',
        clasificacion: c.clasificacion !== -1 ? String(r[c.clasificacion] ?? '').trim() : 'Sin clasificar',
        fecha: f,
        mes: mesKey(f),
        tipo: c.tipo !== -1 ? String(r[c.tipo] ?? '').trim().toUpperCase() : '',
        nroComprobante: c.nroComp !== -1 ? String(r[c.nroComp] ?? '').trim().toUpperCase() : '',
        sucursal: sucFila || sucursal || SUCURSAL_TODAS
      });
    }
    if (!filas.length) throw new Error('El archivo de ventas no contiene filas de datos.');
    return filas;
  }

  function aMovimientos(aoa, filaCab) {
    const headers = aoa[filaCab];
    const c = {
      // Candidatos ampliados: también los Excel que este portal exporta
      // (round-trip: descargar de Stock y volver a subir al Dashboard).
      codigo: buscarCol(headers, ['cod_artic', 'codigo', 'cod. articulo']),
      descripcion: buscarCol(headers, ['des_artic', 'descripcion']),
      fecha: buscarCol(headers, ['fecha_mov', 'fecha']),
      tComp: buscarCol(headers, ['t_comp', 'tipo comp', 'tipo de comprobante']),
      nroComp: buscarCol(headers, ['n_comp', 'nro comp', 'nro. comprobante']),
      codDep: buscarCol(headers, ['cod_dep', 'deposito']),
      origen: buscarCol(headers, ['origen']),
      entrada: buscarCol(headers, ['entrada']),
      salida: buscarCol(headers, ['salida']),
      saldo: buscarCol(headers, ['saldo'])
    };
    const faltantes = ['codigo', 'fecha', 'entrada', 'salida'].filter(k => c[k] === -1);
    if (faltantes.length) {
      throw new Error('Columnas de movimientos no encontradas: ' + faltantes.join(', '));
    }
    const filas = [];
    for (let i = filaCab + 1; i < aoa.length; i++) {
      const r = aoa[i];
      if (!r || r.every(x => x == null || String(x).trim() === '')) continue;
      // Descartar filas sin código (pies de totales que agrega Tango)
      const codMov = c.codigo !== -1 ? String(r[c.codigo] ?? '').trim() : '';
      const entradaMov = num(r[c.entrada]);
      const salidaMov = num(r[c.salida]);
      if (!codMov && entradaMov === 0 && salidaMov === 0) continue;
      const f = fecha(c.fecha !== -1 ? r[c.fecha] : null);
      filas.push({
        codigo: codMov,
        descripcion: c.descripcion !== -1 ? String(r[c.descripcion] ?? '').trim() : '',
        litrosUnidad: litrosDesdeDescripcion(c.descripcion !== -1 ? r[c.descripcion] : null),
        fecha: f,
        mes: mesKey(f),
        tComp: c.tComp !== -1 ? String(r[c.tComp] ?? '').trim().toUpperCase() : '',
        nroComp: c.nroComp !== -1 ? String(r[c.nroComp] ?? '').trim().toUpperCase() : '',
        codDep: c.codDep !== -1 ? String(r[c.codDep] ?? '').trim() : '',
        origen: c.origen !== -1 ? String(r[c.origen] ?? '').trim() : '',
        entrada: entradaMov,
        salida: salidaMov,
        saldo: c.saldo !== -1 ? num(r[c.saldo]) : 0
      });
      const ultima = filas[filas.length - 1];
      ultima.sucursal = nombreDeposito(ultima.codDep);
    }
    if (!filas.length) throw new Error('El archivo de movimientos no contiene filas de datos.');
    return filas;
  }

  function aCostos(aoa, filaCab) {
    const headers = aoa[filaCab];
    const cCodigo = buscarCol(headers, ['codigo']);
    const cDesc = buscarCol(headers, ['descripcion']);
    if (cCodigo === -1) throw new Error('Columna "Código de artículo" no encontrada.');
    const colsCosto = FUENTES_COSTO
      .map(f => ({ ...f, idx: buscarCol(headers, f.candidatos) }))
      .filter(f => f.idx !== -1);
    if (!colsCosto.length) {
      throw new Error('No se encontraron columnas de costo (reposición / última compra / standard).');
    }
    const mapa = {};
    let conCosto = 0;
    for (let i = filaCab + 1; i < aoa.length; i++) {
      const r = aoa[i];
      if (!r || r.every(x => x == null || String(x).trim() === '')) continue;
      const codigo = String(r[cCodigo] ?? '').trim();
      if (!codigo) continue;
      for (const f of colsCosto) {
        const v = num(r[f.idx]);
        if (v > 0 && !mapa[codigo]) {
          mapa[codigo] = { costo: v, fuente: f.etiqueta };
          conCosto++;
          break;
        }
      }
    }
    if (!conCosto) throw new Error('Ningún artículo tiene costo mayor a cero.');
    return { mapa, conCosto };
  }

  // ============================================
  // LECTURA DE ARCHIVOS (CSV / XLSX / XLS)
  // ============================================

  function decodificarTexto(buffer) {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch (e) {
      return new TextDecoder('windows-1252').decode(buffer);
    }
  }

  function detectarDelimitador(linea) {
    const candidatos = [';', '\t', ','];
    let mejor = ';', max = 0;
    for (const d of candidatos) {
      const n = linea.split(d).length;
      if (n > max) { max = n; mejor = d; }
    }
    return mejor;
  }

  function partirLineaCSV(linea, delim) {
    const out = [];
    let cur = '', enComillas = false;
    for (let i = 0; i < linea.length; i++) {
      const ch = linea[i];
      if (ch === '"') {
        if (enComillas && linea[i + 1] === '"') { cur += '"'; i++; }
        else enComillas = !enComillas;
      } else if (ch === delim && !enComillas) {
        out.push(cur); cur = '';
      } else cur += ch;
    }
    out.push(cur);
    return out.map(s => s.trim());
  }

  function csvAAoa(texto) {
    const lineas = texto.split(/\r\n|\n|\r/).filter(l => l.trim() !== '');
    if (!lineas.length) throw new Error('El archivo CSV está vacío.');
    const delim = detectarDelimitador(lineas[0]);
    return lineas.map(l => partirLineaCSV(l, delim));
  }

  async function cargarArchivo(file, etiquetas) {
    etiquetas = etiquetas || {};
    const nombre = file.name.toLowerCase();
    let aoa, origenHoja = null;

    if (nombre.endsWith('.csv') || nombre.endsWith('.txt')) {
      const buffer = await file.arrayBuffer();
      aoa = csvAAoa(decodificarTexto(buffer));
    } else if (nombre.endsWith('.xlsx') || nombre.endsWith('.xls')) {
      let hojas = null;
      if (typeof window !== 'undefined' && typeof window.leerExcelGrande === 'function') {
        // WEB WORKER + overlay de progreso (no congela la página)
        window.mostrarCarga && window.mostrarCarga('Preparando lectura de "' + file.name + '"...');
        try {
          const res = await window.leerExcelGrande(file, (texto) => {
            window.mostrarCarga && window.mostrarCarga(texto);
          });
          hojas = res.hojas;
        } finally {
          window.ocultarCarga && window.ocultarCarga();
        }
      } else {
        if (typeof XLSX === 'undefined') {
          throw new Error('La librería SheetJS no está cargada (revisá tu conexión a internet).');
        }
        const buffer = await file.arrayBuffer();
        const wb = XLSX.read(new Uint8Array(buffer), { type: 'array', cellDates: true });
        hojas = wb.SheetNames.map(n => ({
          nombre: n,
          aoa: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null })
        }));
      }

      // Detectar TODAS las hojas reconocibles (una mejor candidata por tipo)
      try {
      const porTipo = {};
      for (const hoja of hojas) {
        avisarCarga('Analizando "' + hoja.nombre + '"...');
        const det = detectarFilaCabecera(hoja.aoa);
        if (!det.tipo) continue;
        const score = puntuarHeaders(hoja.aoa[det.fila])[det.tipo];
        if (score < 2) continue;
        if (!porTipo[det.tipo] || score > porTipo[det.tipo].score) {
          porTipo[det.tipo] = { hoja: hoja.aoa, nombreHoja: hoja.nombre, filaCab: det.fila, tipo: det.tipo, score };
        }
      }
      const tiposDetectados = Object.keys(porTipo);

      // PLANILLA MAESTRA: un solo libro alimenta varios módulos a la vez
      if (tiposDetectados.length >= 2) {
        avisarCarga('Procesando planilla maestra (' + tiposDetectados.length + ' secciones)...');
        await new Promise(res => setTimeout(res, 30));
        const detalle = [];
        let totalFilas = 0;
        for (const tipo of tiposDetectados) {
          const sel = porTipo[tipo];
          let filasTipo;
          let extraTipo = {};
          if (tipo === 'ventas') {
            filasTipo = aVentas(sel.hoja, sel.filaCab, etiquetas.ventas || null);
          } else if (tipo === 'movimientos') {
            filasTipo = aMovimientos(sel.hoja, sel.filaCab);
            if (etiquetas.movimientos && etiquetas.movimientos !== SUCURSAL_TODAS) {
              for (const m of filasTipo) {
                if (!NOMBRES_DEPOSITOS[m.codDep]) m.sucursal = etiquetas.movimientos;
              }
            }
          } else {
            const rc = aCostos(sel.hoja, sel.filaCab);
            filasTipo = rc.mapa;
            extraTipo.conCosto = rc.conCosto;
          }
          const metaTipo = {
            nombre: file.name + ' · ' + sel.nombreHoja,
            tipo,
            hoja: sel.nombreHoja,
            filas: tipo === 'costos' ? extraTipo.conCosto : filasTipo.length,
            fechaCarga: new Date().toISOString()
          };
          asignarDatos(tipo, filasTipo, metaTipo);
          detalle.push({ hoja: sel.nombreHoja, tipo, filas: metaTipo.filas });
          totalFilas += metaTipo.filas;
        }
        return {
          tipo: 'planilla_maestra',
          meta: {
            nombre: file.name,
            tipo: 'planilla_maestra',
            hoja: detalle.map(d => d.hoja).join(' + '),
            filas: totalFilas,
            detalle,
            fechaCarga: new Date().toISOString()
          }
        };
      }

      if (!tiposDetectados.length) {
        throw new Error('No se pudo reconocer el tipo de datos. Hojas: ' + hojas.map(h => h.nombre).join(', '));
      }
      const mejor = porTipo[tiposDetectados[0]];
      aoa = mejor.hoja;
      origenHoja = mejor.nombreHoja;
      } finally {
        window.ocultarCarga && window.ocultarCarga();
      }
    } else {
      throw new Error('Formato no soportado. Usá .xlsx, .xls o .csv');
    }

    const det = detectarFilaCabecera(aoa);
    if (!det.tipo) {
      throw new Error('No se reconoció el tipo de archivo (ventas, movimientos de stock o precios de costos).');
    }

    let filas, extra = {};
    const sucursalVentas = etiquetas.ventas || null;
    if (det.tipo === 'ventas') {
      filas = aVentas(aoa, det.fila, sucursalVentas);
      if (sucursalVentas && sucursalVentas !== SUCURSAL_TODAS) extra.sucursal = sucursalVentas;
    }
    else if (det.tipo === 'movimientos') {
      filas = aMovimientos(aoa, det.fila);
      // Fallback: si algún depósito no está mapeado, usar la etiqueta elegida
      if (etiquetas.movimientos && etiquetas.movimientos !== SUCURSAL_TODAS) {
        for (const m of filas) {
          if (!NOMBRES_DEPOSITOS[m.codDep]) m.sucursal = etiquetas.movimientos;
        }
      }
    }
    else {
      const res = aCostos(aoa, det.fila);
      filas = res.mapa;
      extra.conCosto = res.conCosto;
    }

    const meta = {
      nombre: file.name,
      tipo: det.tipo,
      hoja: origenHoja,
      filas: det.tipo === 'costos' ? extra.conCosto : filas.length,
      fechaCarga: new Date().toISOString()
    };
    if (extra.sucursal) meta.sucursal = extra.sucursal;

    asignarDatos(det.tipo, filas, meta);
    return { tipo: det.tipo, meta };
  }

  // ============================================
  // ESTADO Y PERSISTENCIA
  // ============================================

  function storageDisponible() {
    try {
      const k = '__test__';
      localStorage.setItem(k, '1');
      localStorage.removeItem(k);
      return true;
    } catch (e) {
      return false;
    }
  }

  function asignarDatos(tipo, filas, meta) {
    if (tipo === 'costos') {
      state.costos = filas;
    } else {
      // ACUMULACIÓN INTELIGENTE (permite cargar varios meses/años):
      // el archivo entrante reemplaza SOLO sus propios meses+sucursales,
      // conservando el resto del historial ya cargado.
      const mesesNuevos = new Set(filas.map(f => f.mes).filter(Boolean));
      const sucsNuevas = new Set(filas.map(f => f.sucursal).filter(Boolean));
      const previas = state[tipo].filter(f =>
        !(f.mes && mesesNuevos.has(f.mes) && sucsNuevas.has(f.sucursal)));
      let combinadas = previas.concat(filas);
      // Seguro anti-duplicados exactos (misma operación + sucursal + comprobante)
      const vistas = new Set();
      combinadas = combinadas.filter(f => {
        const k = [f.codigo, f.mes, f.sucursal,
          f.cantidad ?? '', f.total != null ? Math.round(f.total * 100) : '',
          f.entrada ?? '', f.salida ?? '',
          f.fecha ? fecha(f.fecha).getTime() : 0,
          String(f.nroComprobante || f.nroComp || '').toUpperCase(),
          f.saldo != null && f.saldo !== '' ? f.saldo : ''].join('|');
        if (vistas.has(k)) return false;
        vistas.add(k);
        return true;
      });
      state[tipo] = combinadas;
    }
    state.meta[tipo] = meta;
    state.archivos[tipo] = (state.archivos[tipo] || []);
    state.archivos[tipo].push({ nombre: meta.nombre, filas: meta.filas, fechaCarga: meta.fechaCarga });
    if (state.archivos[tipo].length > 30) state.archivos[tipo] = state.archivos[tipo].slice(-30);
    persistir(tipo);
    state.modo = 'real';
  }

  function persistir(tipo) {
    if (!storageDisponible()) return;
    try {
      localStorage.setItem(STORAGE_PREFIX + CLAVES[tipo], JSON.stringify({
        filas: state[tipo],
        meta: state.meta[tipo],
        archivos: state.archivos[tipo] || []
      }));
      state.avisoCuota = false;
    } catch (e) {
      // Cuota excedida (~5MB): los datos funcionan en memoria pero no persisten
      console.warn('No se pudo guardar en localStorage:', e);
      state.avisoCuota = true;
    }
  }

  function restaurar(tipo) {
    if (!storageDisponible()) return false;
    try {
      const raw = localStorage.getItem(STORAGE_PREFIX + CLAVES[tipo]);
      if (!raw) return false;
      const obj = JSON.parse(raw);
      if (!obj || !obj.filas) return false;
      if (tipo === 'costos') state.costos = obj.filas;
      else {
        state[tipo] = obj.filas;
        for (const f of state[tipo]) {
          if (f.fecha && typeof f.fecha === 'string') f.fecha = fecha(f.fecha);
        }
      }
      state.meta[tipo] = obj.meta || null;
      state.archivos[tipo] = Array.isArray(obj.archivos) ? obj.archivos : [];
      return true;
    } catch (e) {
      console.warn('Error restaurando ' + tipo, e);
      return false;
    }
  }

  function borrarStorage() {
    if (!storageDisponible()) return;
    for (const k of Object.values(CLAVES)) {
      localStorage.removeItem(STORAGE_PREFIX + k);
    }
  }

  // ============================================
  // DATOS DEMO (fallback)
  // ============================================

  function crearDemo() {
    const productos = [
      { cod: 'D001', desc: 'Deco Latex Int Bco 20L', lu: 20, precio: 45310, costo: 31500 },
      { cod: 'T001', desc: 'Terplast Revoque Acr Bco 25Kg', lu: 25, precio: 82526, costo: 58000 },
      { cod: 'T002', desc: 'Terplast Roman Medio Bco 25kg', lu: 25, precio: 79914, costo: 56000 },
      { cod: 'P001', desc: 'Pival Latex Ext Int MateBco20L', lu: 20, precio: 44910, costo: 31000 },
      { cod: 'TS01', desc: 'Tersinol Latex Int Mate Bco20L', lu: 20, precio: 56990, costo: 40000 },
      { cod: 'M001', desc: 'Multicolor Látex Ext-Int Bco 25kg', lu: 25, precio: 67682, costo: 47000 },
      { cod: 'D002', desc: 'Deco Latex Ext Int Bco 20L', lu: 20, precio: 46995, costo: 33000 }
    ];
    const clientes = ['CONSUMIDOR FINAL', 'CASAL DUO SRL', 'Hogar y Obras', 'Tiburon', 'Accesorios'];
    const clasif = ['Hogar y Obras', 'Revoques y masillas', 'Tiburon', 'Accesorios', 'Diluyentes'];
    const ventas = [];
    let seed = 7;
    const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    for (let m = 0; m < 6; m++) {
      for (const p of productos) {
        const cant = 2 + Math.floor(rnd() * 8);
        const total = cant * p.precio * (0.9 + rnd() * 0.2);
        ventas.push({
          codigo: p.cod,
          descripcion: p.desc,
          litrosUnidad: p.lu,
          cantidad: cant,
          litrosTotales: cant * p.lu,
          total: Math.round(total * 100) / 100,
          cliente: clientes[Math.floor(rnd() * clientes.length)],
          clasificacion: clasif[Math.floor(rnd() * clasif.length)],
          fecha: new Date(2026, m, 3 + Math.floor(rnd() * 25)),
          mes: '2026-' + String(m + 1).padStart(2, '0'),
          tipo: 'FAC'
        });
      }
    }
    const deps = ['02', '03', '04'];
    const movimientos = [];
    for (let m = 0; m < 6; m++) {
      deps.forEach((dep, di) => {
        movimientos.push({
          codigo: productos[di].cod,
          descripcion: productos[di].desc,
          fecha: new Date(2026, m, 5),
          mes: '2026-' + String(m + 1).padStart(2, '0'),
          tComp: 'ECA', codDep: dep, origen: 'STOCK',
          entrada: 40 + di * 10, salida: 0, saldo: 100 + di * 20
        });
        movimientos.push({
          codigo: productos[di].cod,
          descripcion: productos[di].desc,
          fecha: new Date(2026, m, 18),
          mes: '2026-' + String(m + 1).padStart(2, '0'),
          tComp: 'FAC', codDep: dep, origen: 'VENTAS',
          entrada: 0, salida: 15 + di * 5, saldo: 60 + di * 10
        });
      });
    }
    const costos = {};
    for (const p of productos) costos[p.cod] = { costo: p.costo, fuente: 'Reposición' };
    return { ventas, movimientos, costos };
  }

  function cargarDemo() {
    const demo = crearDemo();
    state.ventas = demo.ventas;
    state.movimientos = demo.movimientos;
    state.costos = demo.costos;
    state.meta = { ventas: null, movimientos: null, costos: null };
    state.modo = 'demo';
  }

  function restablecerDemo() {
    borrarStorage();
    cargarDemo();
  }

  function init() {
    const cargados = ['ventas', 'movimientos', 'costos'].map(restaurar);
    if (cargados.some(Boolean)) {
      state.modo = 'real';
    } else {
      cargarDemo();
    }
    return estadoResumen();
  }

  function estadoResumen() {
    return {
      modo: state.modo,
      meta: { ...state.meta },
      archivos: {
        ventas: (state.archivos.ventas || []).length,
        movimientos: (state.archivos.movimientos || []).length,
        costos: (state.archivos.costos || []).length
      },
      tiene: {
        ventas: state.ventas.length > 0,
        movimientos: state.movimientos.length > 0,
        costos: Object.keys(state.costos).length > 0
      }
    };
  }

  // ============================================
  // CÁLCULOS
  // ============================================

  function nombreDeposito(code) {
    return NOMBRES_DEPOSITOS[code] || ('Depósito ' + code);
  }

  const _cacheDesc = new Map();
  function aggDescPorCodigo(codigo) {
    if (_cacheDesc.has(codigo)) return _cacheDesc.get(codigo);
    let desc = null;
    for (const v of state.ventas) {
      if (v.codigo === codigo && v.descripcion) { desc = v.descripcion; break; }
    }
    if (!desc) {
      for (const m of state.movimientos) {
        if (m.codigo === codigo && m.descripcion) { desc = m.descripcion; break; }
      }
    }
    _cacheDesc.set(codigo, desc);
    return desc;
  }

  function calcular(filtros) {
    filtros = filtros || {};
    const mesFiltro = filtros.mes || 'todos';
    const depFiltro = filtros.deposito || 'todos';
    const metrica = filtros.metrica || 'facturacion';

    const alertas = [];
    const hayCostos = Object.keys(state.costos).length > 0;
    if (state.avisoCuota) {
      alertas.push('Los datos cargados superan el límite de almacenamiento del navegador: funcionarán en esta sesión, pero no persistirán si cerrás la página. Volvé a cargar los archivos la próxima vez.');
    }

    // ---- meses disponibles ----
    const mesesSet = new Set();
    for (const v of state.ventas) if (v.mes) mesesSet.add(v.mes);
    for (const m of state.movimientos) if (m.mes) mesesSet.add(m.mes);
    const meses = [...mesesSet].sort().map(k => ({ key: k, label: etiquetaMes(k) }));

    // ---- depósitos disponibles ----
    const depsSet = new Set();
    for (const m of state.movimientos) if (m.codDep) depsSet.add(m.codDep);
    const depositos = [...depsSet].sort().map(c => ({ code: c, label: nombreDeposito(c) }));

    // ---- filtrado ----
    const ventasF = state.ventas.filter(v =>
      (mesFiltro === 'todos' || v.mes === mesFiltro));
    const movsF = state.movimientos.filter(m =>
      (mesFiltro === 'todos' || m.mes === mesFiltro) &&
      (depFiltro === 'todos' || m.codDep === depFiltro));

    // ---- KPI: ventas ----
    const totalVentas = ventasF.reduce((s, v) => s + v.total, 0);
    const unidadesVendidas = ventasF.reduce((s, v) => s + v.cantidad, 0);
    const litrosVendidos = ventasF.reduce((s, v) => s + v.litrosTotales, 0);

    // ---- unidades movidas (excluyendo transferencias internas) ----
    let unidadesEntrada = 0, unidadesSalida = 0;
    for (const m of movsF) {
      if (TIPOS_TRANSFERENCIA.includes(m.tComp)) continue;
      if (m.entrada > 0) unidadesEntrada += m.entrada;
      if (m.salida > 0) unidadesSalida += m.salida;
    }

    // ---- KPI: compras (entradas excluyendo transferencias internas) ----
    let compras = null;
    if (hayCostos) {
      compras = 0;
      for (const m of movsF) {
        if (m.entrada > 0 && !TIPOS_TRANSFERENCIA.includes(m.tComp)) {
          const c = state.costos[m.codigo];
          if (c) compras += m.entrada * c.costo;
        }
      }
    } else {
      alertas.push('Precios de costos sin cargar: compras y stock sin valorizar.');
    }

    // ---- KPI: margen bruto ----
    let margenPct = null, ventaConCosto = 0, margenAbs = 0, ventasSinCosto = 0;
    if (hayCostos) {
      for (const v of ventasF) {
        const c = state.costos[v.codigo];
        if (c) {
          ventaConCosto += v.total;
          margenAbs += v.total - c.costo * v.cantidad;
        } else ventasSinCosto += v.total;
      }
      if (ventaConCosto > 0) margenPct = (margenAbs / ventaConCosto) * 100;
      if (ventasSinCosto > 0) {
        alertas.push('$ ' + fmtMiles(ventasSinCosto) + ' de facturación sin costo asignado fue excluida del cálculo de margen.');
      }
    }

    // ---- KPI: stock valorizado (último saldo por artículo+depósito) ----
    const ultimoSaldo = new Map();
    for (let i = 0; i < state.movimientos.length; i++) {
      const m = state.movimientos[i];
      if (depFiltro !== 'todos' && m.codDep !== depFiltro) continue;
      const key = m.codigo + '|' + m.codDep;
      const previo = ultimoSaldo.get(key);
      if (!previo || (m.fecha && previo.fecha && m.fecha >= previo.fecha)) {
        ultimoSaldo.set(key, m);
      }
    }
    let stockValorizado = null;
    const porDeposito = {};
    if (hayCostos) {
      stockValorizado = 0;
      for (const [, m] of ultimoSaldo) {
        const c = state.costos[m.codigo];
        if (c && m.saldo) {
          const val = m.saldo * c.costo;
          stockValorizado += val;
          porDeposito[m.codDep] = (porDeposito[m.codDep] || 0) + val;
        }
      }
    }

    // ---- gráfico: entradas vs salidas mensual ----
    const mesesGrafico = mesFiltro === 'todos'
      ? meses.filter(m => state.movimientos.some(x => x.mes === m.key))
      : meses.filter(m => m.key === mesFiltro);
    const esLabels = mesesGrafico.map(m => etiquetaMes(m.key));
    const esEntradas = mesesGrafico.map(m =>
      movsF.filter(x => x.mes === m.key).reduce((s, x) => s + x.entrada, 0));
    const esSalidas = mesesGrafico.map(m =>
      movsF.filter(x => x.mes === m.key).reduce((s, x) => s + x.salida, 0));

    // ---- gráfico: distribución por depósito (stock valorizado) ----
    const distLabels = Object.keys(porDeposito).sort().map(nombreDeposito);
    const distDatos = Object.keys(porDeposito).sort().map(k => Math.round(porDeposito[k]));

    // ---- top productos según métrica ----
    const agg = new Map();
    for (const v of ventasF) {
      const k = v.codigo + '|' + v.descripcion;
      if (!agg.has(k)) agg.set(k, { codigo: v.codigo, descripcion: v.descripcion, clasificacion: v.clasificacion, litros: 0, unidades: 0, total: 0 });
      const a = agg.get(k);
      a.litros += v.litrosTotales;
      a.unidades += v.cantidad;
      a.total += v.total;
    }
    const productosAgg = [...agg.values()];

    // ---- gráfico: ventas por clasificación ----
    const aggClas = new Map();
    for (const v of ventasF) {
      aggClas.set(v.clasificacion, (aggClas.get(v.clasificacion) || 0) + v.total);
    }
    const porClasificacion = {
      labels: [...aggClas.keys()],
      datos: [...aggClas.values()].map(v => Math.round(v))
    };
    const campoMetrica = metrica === 'litros' ? 'litros' : metrica === 'unidades' ? 'unidades' : 'total';
    const topProductos = [...productosAgg]
      .sort((a, b) => b[campoMetrica] - a[campoMetrica])
      .slice(0, 5);

    // ---- gráfico: evolución mensual de ventas ----
    const evoLabels = (mesFiltro === 'todos' ? meses : meses.filter(m => m.key === mesFiltro))
      .filter(m => state.ventas.some(v => v.mes === m.key))
      .map(m => etiquetaMes(m.key));
    const evoDatos = (mesFiltro === 'todos' ? meses : meses.filter(m => m.key === mesFiltro))
      .filter(m => state.ventas.some(v => v.mes === m.key))
      .map(m => Math.round(state.ventas.filter(v => v.mes === m.key).reduce((s, v) => s + v.total, 0)));

    // ---- comparativo anual por mes ----
    const anios = new Set(meses.map(m => m.key.split('-')[0]));
    const aniosArr = [...anios].sort();
    const NOMBRES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const comparativoAnual = {
      disponible: aniosArr.length > 1,
      labels: NOMBRES_CORTOS,
      datasets: aniosArr.map(a => ({
        label: a,
        datos: NOMBRES_CORTOS.map((_, i) => Math.round(
          state.ventas
            .filter(v => v.mes === a + '-' + String(i + 1).padStart(2, '0'))
            .reduce((s, v) => s + v.total, 0)
        ))
      }))
    };

    // ---- tabla: detalle por producto ----
    const tabla = productosAgg
      .map(p => {
        const c = hayCostos ? state.costos[p.codigo] : null;
        const margen = (c && p.total > 0)
          ? ((p.total - c.costo * p.unidades) / p.total) * 100
          : null;
        return {
          producto: p.descripcion,
          clasificacion: p.clasificacion,
          litros: p.litros,
          unidades: p.unidades,
          facturacion: p.total,
          porcentaje: totalVentas > 0 ? (p.total / totalVentas) * 100 : 0,
          margenPct: margen
        };
      })
      .sort((a, b) => b.facturacion - a.facturacion);

    // ---- margen por producto (top 5 en $) ----
    const margenProductos = productosAgg
      .map(p => {
        const c = state.costos[p.codigo];
        return { descripcion: p.descripcion, margen: c ? p.total - c.costo * p.unidades : 0 };
      })
      .filter(p => p.margen > 0)
      .sort((a, b) => b.margen - a.margen)
      .slice(0, 5);

    return {
      modo: state.modo,
      meta: state.meta,
      tiene: estadoResumen().tiene,
      meses, depositos,
      filtrosAplicados: { mes: mesFiltro, deposito: depFiltro, metrica },
      kpis: {
        ventas: totalVentas,
        compras,
        margenPct,
        stockValorizado,
        unidadesVendidas,
        litrosVendidos,
        unidadesEntrada,
        unidadesSalida,
        registrosVentas: ventasF.length
      },
      charts: {
        entradasSalidas: { labels: esLabels, entradas: esEntradas, salidas: esSalidas },
        distribucionDepositos: { labels: distLabels, datos: distDatos },
        porClasificacion,
        topProductos: {
          labels: topProductos.map(p => truncar(p.descripcion, 25)),
          datos: topProductos.map(p => Math.round(p[campoMetrica] * 100) / 100),
          metrica
        },
        evolucion: { labels: evoLabels, datos: evoDatos },
        margenProductos: {
          labels: margenProductos.map(p => truncar(p.descripcion, 25)),
          datos: margenProductos.map(p => Math.round(p.margen))
        },
        comparativoAnual
      },
      tabla,
      alertas
    };
  }

  // ============================================
  // REPORTE EJECUTIVO (replica el dashboard de la administrativa)
  // ============================================

  const NOMBRES_CORTOS_MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

  function tituloPeriodo(mesesKeys) {
    if (!mesesKeys.length) return 'SIN DATOS';
    const porAnio = {};
    mesesKeys.forEach(k => {
      const [a, m] = k.split('-');
      (porAnio[a] = porAnio[a] || []).push(+m);
    });
    const anios = Object.keys(porAnio).sort();
    const partes = [];
    for (const a of anios) {
      const ms = [...new Set(porAnio[a])].sort((x, y) => x - y);
      const primera = MESES_NOMBRES[ms[0] - 1].toUpperCase();
      const ultima = MESES_NOMBRES[ms[ms.length - 1] - 1].toUpperCase();
      let etiqueta;
      if (ms.length >= 5 && ms[0] <= 3) etiqueta = 'PRIMER SEMESTRE';
      else if (ms.length >= 5 && ms[0] >= 6) etiqueta = 'SEGUNDO SEMESTRE';
      else etiqueta = primera !== ultima ? `${primera} - ${ultima}` : primera;
      partes.push(`${etiqueta} ${a}`);
    }
    return partes.join(' / ');
  }

  function calcularReporte(filtros) {
    filtros = filtros || {};
    const sucFiltro = filtros.sucursal || 'todas';

    const alertas = [];
    const hayCostos = Object.keys(state.costos).length > 0;

    // ---- filtrado por sucursal (coincidencia exacta de etiqueta) ----
    const ventasF = state.ventas.filter(v => sucFiltro === 'todas' || v.sucursal === sucFiltro);
    const movsF = state.movimientos.filter(m => sucFiltro === 'todas' || m.sucursal === sucFiltro);

    // ---- período analizado ----
    const mesesSet = new Set();
    ventasF.forEach(v => { if (v.mes) mesesSet.add(v.mes); });
    movsF.forEach(m => { if (m.mes) mesesSet.add(m.mes); });
    const mesesKeys = [...mesesSet].sort();
    const titulo = tituloPeriodo(mesesKeys);

    // ---- KPI 1: LITROS VENDIDOS ----
    const litrosVendidos = ventasF.reduce((s, v) => s + v.litrosTotales, 0);

    // ---- KPI 2: VENTAS TOTALES ----
    const ventasTotales = ventasF.reduce((s, v) => s + v.total, 0);

    // ---- KPI 3: VARIACIÓN VS. AÑO ANTERIOR (mismos meses) ----
    const aniosPresentes = [...new Set(mesesKeys.map(k => k.split('-')[0]))].sort();
    const anioActual = aniosPresentes[aniosPresentes.length - 1];
    const anioPrevio = String(+anioActual - 1);
    const mesesActuales = mesesKeys.filter(k => k.startsWith(anioActual)).map(k => k.slice(5));
    const clavesPrevias = mesesActuales.map(m => anioPrevio + '-' + m);
    const litrosPrevios = state.ventas
      .filter(v => clavesPrevias.includes(v.mes))
      .reduce((s, v) => s + v.litrosTotales, 0);
    const variacionDisponible = litrosPrevios > 0 && litrosVendidos > 0;
    let variacionPct = null, deltaLitros = 0, sucursalLider = '';
    if (variacionDisponible) {
      deltaLitros = litrosVendidos - litrosPrevios;
      variacionPct = (deltaLitros / litrosPrevios) * 100;
      // sucursal que más aportó al crecimiento
      const porSuc = {};
      for (const v of ventasF) {
        if (!v.litrosTotales) continue;
        const prev = state.ventas.find(x =>
          x.mes && clavesPrevias.includes(x.mes) &&
          x.codigo === v.codigo && x.sucursal === v.sucursal);
        if (prev) porSuc[v.sucursal] = (porSuc[v.sucursal] || 0) + (v.litrosTotales - prev.litrosTotales);
      }
      const orden = Object.entries(porSuc).sort((a, b) => b[1] - a[1]);
      if (orden.length && orden[0][1] > 0) sucursalLider = orden[0][0];
    } else if (state.ventas.length) {
      alertas.push(`Para calcular la variación interanual también se necesitan datos de ${anioPrevio} en el archivo de ventas.`);
    }

    // ---- KPI 4: STOCK FINAL EN LITROS (último saldo por artículo+depósito dentro del período) ----
    const finPeriodo = mesesKeys.length ? mesesKeys[mesesKeys.length - 1] : null;
    const ultimoSaldo = new Map();
    for (const m of movsF) {
      if (!m.codDep) continue;
      if (finPeriodo && m.mes && m.mes > finPeriodo) continue;
      const key = m.codigo + '|' + m.codDep;
      const previo = ultimoSaldo.get(key);
      if (!previo || (m.fecha && previo.fecha && m.fecha >= previo.fecha)) ultimoSaldo.set(key, m);
    }
    let stockFinalLitros = 0, stockValorizado = null;
    for (const [, m] of ultimoSaldo) {
      if (m.saldo > 0) stockFinalLitros += m.saldo * (m.litrosUnidad || 0);
      if (hayCostos && m.saldo > 0) {
        const c = state.costos[m.codigo];
        if (c) stockValorizado = (stockValorizado || 0) + m.saldo * c.costo;
      }
    }

    // ---- KPI 5: COMPRAS REALIZADAS (entradas sin transferencias internas) ----
    let comprasLitros = 0, comprasPesos = null;
    const comprasPorMes = {};
    for (const m of movsF) {
      if (m.entrada <= 0 || TIPOS_TRANSFERENCIA.includes(m.tComp)) continue;
      const lit = m.entrada * (m.litrosUnidad || 0);
      comprasLitros += lit;
      if (m.mes) comprasPorMes[m.mes] = (comprasPorMes[m.mes] || 0) + lit;
      if (hayCostos) {
        const c = state.costos[m.codigo];
        if (c) comprasPesos = (comprasPesos || 0) + m.entrada * c.costo;
      }
    }
    if (!hayCostos) alertas.push('Precios de costos sin cargar: las compras no quedan valorizadas en pesos.');

    // ---- B2: DÍAS DE COBERTURA DE STOCK (rotación) ----
    // Días que alcanza el stock actual al ritmo de venta del período.
    const UMBRAL_REPOSICION = 15;   // menos días que esto = reponer pronto
    const UMBRAL_SOBRESTOCK = 90;   // más días que esto = capital dormido
    const diasConVenta = new Set();
    for (const v of ventasF) {
      if (v.total > 0 && v.fecha) diasConVenta.add(fechaClave(v.fecha));
    }
    const diasPeriodo = Math.max(diasConVenta.size || mesesKeys.length * 30, 1);
    const litrosDiaGlobal = litrosVendidos / diasPeriodo;
    const coberturaGlobalDias = (litrosDiaGlobal > 0 && stockFinalLitros > 0)
      ? stockFinalLitros / litrosDiaGlobal
      : null;

    // Cobertura por producto (saldo final en litros ÷ consumo diario en litros)
    const ventaProdLitros = new Map();
    for (const v of ventasF) {
      if (!v.codigo || v.litrosTotales <= 0) continue;
      ventaProdLitros.set(v.codigo, (ventaProdLitros.get(v.codigo) || 0) + v.litrosTotales);
    }
    const saldoProdLitros = new Map();
    for (const [, m] of ultimoSaldo) {
      saldoProdLitros.set(m.codigo, (saldoProdLitros.get(m.codigo) || 0) + m.saldo * (m.litrosUnidad || 0));
    }
    const coberturas = [];
    for (const [codigo, litVend] of ventaProdLitros) {
      const desc = (aggDescPorCodigo(codigo) || codigo);
      const saldoL = saldoProdLitros.get(codigo) || 0;
      const litDia = litVend / diasPeriodo;
      coberturas.push({
        codigo,
        descripcion: desc,
        saldoLitros: Math.round(saldoL * 10) / 10,
        coberturaDias: litDia > 0 ? Math.round(saldoL / litDia) : (saldoL > 0 ? Infinity : 0)
      });
    }
    const urgentesReposicion = coberturas
      .filter(c => c.coberturaDias < UMBRAL_REPOSICION)
      .sort((a, b) => a.coberturaDias - b.coberturaDias)
      .slice(0, 6);
    const sobrestock = coberturas
      .filter(c => c.coberturaDias > UMBRAL_SOBRESTOCK)
      .sort((a, b) => b.coberturaDias - a.coberturaDias)
      .slice(0, 4);
    const sinStockConVenta = coberturas.filter(c => c.coberturaDias === 0);

    if (urgentesReposicion.length) {
      alertas.push('Reposición sugerida: ' + urgentesReposicion.length +
        ' producto(s) con menos de ' + UMBRAL_REPOSICION + ' días de cobertura. Los más urgente(s): ' +
        urgentesReposicion.slice(0, 3).map(c => c.descripcion + ' (' + c.coberturaDias + ' días)').join('; ') + '.');
    }
    if (sobrestock.length) {
      alertas.push('Sobrestock detectado: ' + sobrestock.map(c =>
        truncar(c.descripcion, 24) + ' (' + c.coberturaDias + ' días)').join('; ') +
        '. Capital de trabajo inmovilizado.');
    }
    if (sinStockConVenta.length) {
      alertas.push('Ventas del período con stock final en cero: ' + sinStockConVenta.length +
        ' producto(s). Verificar quiebres de stock.');
    }

    // ---- B6: ANÁLISIS DE CLIENTES ----
    const clientesMap = new Map();
    for (const v of ventasF) {
      const nombre = (v.cliente || '').trim();
      if (!nombre) continue;
      if (!clientesMap.has(nombre)) {
        clientesMap.set(nombre, { nombre, total: 0, filas: 0, ultimaFecha: null, meses: new Set() });
      }
      const cl = clientesMap.get(nombre);
      cl.total += v.total;
      cl.filas++;
      if (v.mes) cl.meses.add(v.mes);
      if (v.fecha && (!cl.ultimaFecha || v.fecha > cl.ultimaFecha)) cl.ultimaFecha = v.fecha;
    }
    const fechaMaxPeriodo = ventasF.reduce((mx, v) => (v.fecha && v.fecha > mx ? v.fecha : mx), new Date(0));
    const ultimoMesVentas = mesesKeys.length ? mesesKeys[mesesKeys.length - 1] : null;
    const clientesArr = [...clientesMap.values()];
    const topClientes = clientesArr
      .sort((a, b) => b.total - a.total)
      .slice(0, 8)
      .map(cl => ({
        nombre: cl.nombre,
        total: Math.round(cl.total),
        compras: cl.filas,
        diasSinCompra: cl.ultimaFecha && fechaMaxPeriodo.getTime() > 0
          ? Math.round((fechaMaxPeriodo - cl.ultimaFecha) / 86400000)
          : null
      }));
    let clientesNuevos = 0, clientesPerdidos = [], clientesActivos = 0;
    if (ultimoMesVentas) {
      const mesesPreviosAlUltimo = mesesKeys.filter(k => k < ultimoMesVentas);
      for (const cl of clientesArr) {
        const enUltimoMes = cl.meses.has(ultimoMesVentas);
        const enPrevios = mesesPreviosAlUltimo.some(m => cl.meses.has(m));
        if (enUltimoMes && !enPrevios) clientesNuevos++;
        if (enUltimoMes) clientesActivos++;
        if (!enUltimoMes && enPrevios) {
          clientesPerdidos.push({
            nombre: cl.nombre,
            total: Math.round(cl.total),
            diasSinCompra: cl.ultimaFecha && fechaMaxPeriodo.getTime() > 0
              ? Math.round((fechaMaxPeriodo - cl.ultimaFecha) / 86400000)
              : null
          });
        }
      }
      clientesPerdidos.sort((a, b) => b.total - a.total);
      if (clientesPerdidos.length >= 3) {
        alertas.push('Clientes que dejaron de comprar en ' + etiquetaMes(ultimoMesVentas) + ': ' +
          clientesPerdidos.length + '. Los de mayor histórico: ' +
          clientesPerdidos.slice(0, 3).map(c => c.nombre).join(', ') + '.');
      }
    }
    const totalClientesFact = clientesArr.reduce((s, c) => s + c.total, 0);
    const concentracionPct = totalClientesFact > 0
      ? (clientesArr.length ? Math.max(...clientesArr.map(c => c.total)) : 0) / totalClientesFact * 100
      : 0;
    if (concentracionPct > 40 && clientesArr.length > 1) {
      alertas.push('Concentración de riesgo: un solo cliente representa el ' +
        concentracionPct.toFixed(1) + '% de la facturación del período.');
    }
    const analisisClientes = {
      totalClientes: clientesArr.length,
      activosUltimoMes: clientesActivos,
      nuevos: clientesNuevos,
      perdidos: clientesPerdidos.slice(0, 10),
      concentracionPct: Math.round(concentracionPct * 10) / 10,
      top: topClientes,
      ultimoMes: ultimoMesVentas ? etiquetaMes(ultimoMesVentas) : null,
      disponible: clientesArr.length > 0
    };

    // ---- B8: CAÍDA DE VENTAS MES vs MES PREVIO ----
    const ventasPorMesOrden = mesesKeys
      .map(k => ({ mes: k, total: ventasF.filter(v => v.mes === k).reduce((s, v) => s + v.total, 0) }))
      .filter(x => x.total > 0);
    if (ventasPorMesOrden.length >= 2) {
      const ult = ventasPorMesOrden[ventasPorMesOrden.length - 1];
      const prev = ventasPorMesOrden[ventasPorMesOrden.length - 2];
      if (prev.total > 0) {
        const caidaPct = ((ult.total - prev.total) / prev.total) * 100;
        if (caidaPct <= -25) {
          alertas.push('Caída de ventas: ' + etiquetaMes(ult.mes) + ' cayó ' +
            Math.abs(caidaPct).toFixed(1) + '% respecto de ' + etiquetaMes(prev.mes) + '.');
        }
      }
    }
    // ---- B8: COMPRAS CRECIENDO MÁS RÁPIDO QUE VENTAS ----
    if (comprasPesos != null && ventasTotales > 0 && comprasPesos > ventasTotales * 0.9) {
      alertas.push('Las compras del período representan el ' +
        ((comprasPesos / ventasTotales) * 100).toFixed(0) +
        '% de las ventas: revisar que no se esté sobre-comprando.');
    }

    // ---- GRÁFICO: ventas en litros por sucursal (mensual) ----
    const sucursalesDetectadas = [...new Set(
      ventasF.filter(v => v.litrosTotales > 0).map(v => v.sucursal)
    )];
    const mesesVentas = [...new Set(ventasF.filter(v => v.litrosTotales > 0).map(v => v.mes))]
      .filter(Boolean).sort();
    const ventasLitrosSucursal = {
      labels: mesesVentas.map(k => NOMBRES_CORTOS_MES[+k.slice(5) - 1] + ' ' + k.slice(2, 4)),
      datasets: sucursalesDetectadas.map(s => ({
        label: s,
        datos: mesesVentas.map(k => Math.round(ventasF
          .filter(v => v.mes === k && v.sucursal === s)
          .reduce((acc, v) => acc + v.litrosTotales, 0)))
      }))
    };

    // ---- GRÁFICO: comparativo litros año actual vs anterior ----
    const aniosLitros = new Set();
    state.ventas.forEach(v => { if (v.mes && v.litrosTotales > 0) aniosLitros.add(v.mes.split('-')[0]); });
    const aniosArr = [...aniosLitros].sort();
    const mesesConDatos = [...new Set(
      state.ventas.filter(v => v.litrosTotales > 0 && aniosArr.includes(String(anioActual)))
        .map(v => +v.mes.slice(5))
    )].sort((a, b) => a - b);
    const comparativoLitros = {
      disponible: aniosArr.length > 1,
      sucursal: sucFiltro,
      labels: mesesConDatos.map(m => NOMBRES_CORTOS_MES[m - 1]),
      datasets: aniosArr.map(a => ({
        label: a,
        datos: mesesConDatos.map(m => Math.round(state.ventas
          .filter(v => v.mes === a + '-' + String(m).padStart(2, '0') && v.litrosTotales > 0)
          .reduce((s, v) => s + v.litrosTotales, 0)))
      })),
      anioActual, anioPrevio
    };

    // ---- GRÁFICO: litros comprados por mes ----
    const comprasLabels = Object.keys(comprasPorMes).sort()
      .map(k => NOMBRES_CORTOS_MES[+k.slice(5) - 1] + ' ' + k.slice(2, 4));
    const comprasDatos = Object.keys(comprasPorMes).sort().map(k => Math.round(comprasPorMes[k]));

    // ---- GRÁFICO: flujo de stock en litros (acumulado entradas - salidas) ----
    const mesesMovs = [...new Set(movsF.map(m => m.mes).filter(Boolean))].sort();
    let acum = 0;
    const flujoDatos = mesesMovs.map(k => {
      acum += movsF
        .filter(m => m.mes === k)
        .reduce((s, m) => s + (m.entrada - m.salida) * (m.litrosUnidad || 0), 0);
      return Math.round(acum);
    });
    const flujoStock = {
      labels: mesesMovs.map(k => NOMBRES_CORTOS_MES[+k.slice(5) - 1] + ' ' + k.slice(2, 4)),
      datos: flujoDatos
    };

    // ---- GRÁFICO: top productos en litros por sucursal ----
    const aggProd = new Map();
    for (const v of ventasF) {
      if (v.litrosTotales <= 0) continue;
      if (!aggProd.has(v.codigo)) aggProd.set(v.codigo, { descripcion: v.descripcion, porSucursal: {}, litros: 0 });
      const p = aggProd.get(v.codigo);
      p.porSucursal[v.sucursal] = (p.porSucursal[v.sucursal] || 0) + v.litrosTotales;
      p.litros += v.litrosTotales;
    }
    const topLitros = [...aggProd.values()].sort((a, b) => b.litros - a.litros).slice(0, 6);
    const sucursalesTop = [...new Set(topLitros.flatMap(p => Object.keys(p.porSucursal)))];
    const topProductosLitros = {
      labels: topLitros.map(p => truncar(p.descripcion, 26)),
      datasets: sucursalesTop.map(s => ({
        label: s,
        datos: topLitros.map(p => Math.round(p.porSucursal[s] || 0))
      }))
    };

    // ---- GRÁFICO: top productos en $ ----
    const aggDol = new Map();
    for (const v of ventasF) {
      if (!aggDol.has(v.codigo)) aggDol.set(v.codigo, { descripcion: v.descripcion, total: 0 });
      aggDol.get(v.codigo).total += v.total;
    }
    const topDol = [...aggDol.values()].sort((a, b) => b.total - a.total).slice(0, 6);
    const topProductosDolares = {
      labels: topDol.map(p => truncar(p.descripcion, 26)),
      datos: topDol.map(p => Math.round(p.total))
    };

    return {
      modo: state.modo,
      meta: state.meta,
      tituloPeriodo: titulo,
      sucursalFiltro: sucFiltro,
      sucursalesConfig: [SUCURSAL_TODAS, ...SUCURSALES],
      kpis: {
        litrosVendidos,
        ventasTotales,
        variacion: { disponible: variacionDisponible, pct: variacionPct, deltaLitros, sucursalLider, anioPrevio },
        stockFinalLitros,
        stockValorizado,
        comprasLitros,
        comprasPesos,
        cobertura: {
          dias: coberturaGlobalDias != null ? Math.round(coberturaGlobalDias) : null,
          diasPeriodo,
          umbralReposicion: UMBRAL_REPOSICION,
          umbralSobrestock: UMBRAL_SOBRESTOCK,
          urgentes: urgentesReposicion,
          sobrestock
        }
      },
      clientes: analisisClientes,
      charts: {
        ventasLitrosSucursal,
        comparativoLitros,
        comprasLitros: { labels: comprasLabels, datos: comprasDatos },
        flujoStock,
        topProductosLitros,
        topProductosDolares
      },
      alertas
    };
  }

  // ============================================
  // B7: COMPARADOR DE PERÍODOS LIBRE (mes A vs mes B)
  // ============================================

  function calcularComparacion(claveA, claveB) {
    if (!claveA || !claveB) return { disponible: false };
    const vA = state.ventas.filter(v => v.mes === claveA);
    const vB = state.ventas.filter(v => v.mes === claveB);
    if (!vA.length && !vB.length) return { disponible: false };

    function resumen(filas) {
      return {
        ventas: filas.reduce((s, v) => s + v.total, 0),
        litros: filas.reduce((s, v) => s + v.litrosTotales, 0),
        unidades: filas.reduce((s, v) => s + v.cantidad, 0),
        comprobantes: filas.length
      };
    }
    const a = resumen(vA), b = resumen(vB);
    const delta = (x, y) => (y > 0 ? ((x - y) / y) * 100 : null);

    // Delta por producto entre los dos meses
    const prodA = new Map(), prodB = new Map();
    for (const v of vA) {
      const k = v.codigo || v.descripcion;
      if (!prodA.has(k)) prodA.set(k, { descripcion: v.descripcion, total: 0 });
      prodA.get(k).total += v.total;
    }
    for (const v of vB) {
      const k = v.codigo || v.descripcion;
      if (!prodB.has(k)) prodB.set(k, { descripcion: v.descripcion, total: 0 });
      prodB.get(k).total += v.total;
    }
    const union = new Map();
    for (const [k, p] of prodA) union.set(k, { descripcion: p.descripcion, a: p.total, b: 0 });
    for (const [k, p] of prodB) {
      if (!union.has(k)) union.set(k, { descripcion: p.descripcion, a: 0, b: 0 });
      union.get(k).b += p.total;
    }
    const conDelta = [...union.values()].map(p => ({
      descripcion: truncar(p.descripcion, 34),
      mesA: Math.round(p.a),
      mesB: Math.round(p.b),
      delta$: Math.round(p.a - p.b),
      deltaPct: (p.a > 0 && p.b > 0) ? ((p.a - p.b) / p.b) * 100 : null
    })).sort((x, y) => Math.abs(y.delta$) - Math.abs(x.delta$));

    return {
      disponible: true,
      etiquetaA: etiquetaMes(claveA),
      etiquetaB: etiquetaMes(claveB),
      kpis: {
        ventas: { a: a.ventas, b: b.ventas, pct: delta(a.ventas, b.ventas) },
        litros: { a: a.litros, b: b.litros, pct: delta(a.litros, b.litros) },
        unidades: { a: a.unidades, b: b.unidades, pct: delta(a.unidades, b.unidades) },
        comprobantes: { a: a.comprobantes, b: b.comprobantes, pct: delta(a.comprobantes, b.comprobantes) }
      },
      productos: {
        crecieron: conDelta.filter(p => p.delta$ > 0).slice(0, 6),
        cayeron: conDelta.filter(p => p.delta$ < 0).slice(0, 6)
      }
    };
  }

  return {
    init,
    cargarArchivo,
    calcular,
    calcularReporte,
    calcularComparacion,
    restablecerDemo,
    estadoResumen,
    etiquetaMes,
    fmtMiles,
    nombreDeposito,
    SUCURSAL_TODAS,
    sucursalesConfig: () => [SUCURSAL_TODAS, ...SUCURSALES],
    _internos: {
      norm, num, fecha, detectarTipo, detectarFilaCabecera, csvAAoa,
      aVentas, aMovimientos, aCostos, puntuarHeaders,
      litrosDesdeDescripcion, estado: state
    }
  };
})();
