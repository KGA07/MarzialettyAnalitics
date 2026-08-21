// ============================================
// CONTEXTOS DE DATOS PARA EL CHAT IA
// Cada módulo expone un resumen compacto de lo
// que el usuario tiene cargado en pantalla.
// El chat inyecta este resumen como system prompt,
// así la IA responde con NÚMEROS REALES.
// ============================================

'use strict';

(function () {

  const TODOS = 'todas';

  function n(x, dec = 0) {
    const v = Number(x) || 0;
    return v.toLocaleString('es-AR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  }

  function pesos(x) {
    return '$' + n(x);
  }

  function pct(x) {
    return (Number(x) || 0).toFixed(1).replace('.', ',') + '%';
  }

  function truncar(s, m) {
    s = String(s || '');
    return s.length > m ? s.slice(0, m - 1) + '…' : s;
  }

  const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  function mesBonito(key) {
    const m = String(key || '').match(/^(\d{4})-(\d{2})$/);
    return m ? MESES_CORTOS[+m[2] - 1] + ' ' + m[1] : key;
  }

  // ---------- DASHBOARD ----------
  function contextoDashboard() {
    const rep = DashboardState.reporte || DataManager.calcularReporte({ sucursal: TODOS });
    const mod = DashboardState.modelo || DataManager.calcular({});
    const k = rep.kpis;

    const lineas = [];
    lineas.push('MODO: ' + (rep.modo === 'real'
      ? 'datos reales cargados por el usuario desde archivos de Tango ERP'
      : 'DATOS DE EJEMPLO (el usuario aún no cargó archivos)'));
    lineas.push('Página: Dashboard Integral (Ventas + Compras + Stock)');
    lineas.push('Período: ' + rep.tituloPeriodo);

    lineas.push('\nKPIs GENERALES:');
    lineas.push('- Litros vendidos: ' + n(k.litrosVendidos) + ' Lts');
    lineas.push('- Ventas totales: ' + pesos(k.ventasTotales));
    if (k.variacion.disponible) {
      lineas.push('- Variación vs ' + k.variacion.anioPrevio + ': ' +
        (k.variacion.pct >= 0 ? '+' : '') + k.variacion.pct.toFixed(2).replace('.', ',') + '%' +
        ' (' + n(k.variacion.deltaLitros) + ' Lts)' +
        (k.variacion.sucursalLider ? ', lidera ' + k.variacion.sucursalLider : ''));
    } else {
      lineas.push('- Variación interanual: sin datos de años anteriores cargados');
    }
    lineas.push('- Stock final: ' + n(k.stockFinalLitros) + ' Lts' +
      (k.stockValorizado != null ? ' (valorizado ' + pesos(k.stockValorizado) + ')' : ''));
    lineas.push('- Compras: ' + n(k.comprasLitros) + ' Lts' +
      (k.comprasPesos != null ? ' por ' + pesos(k.comprasPesos) : ''));

    if (k.margenPct != null) {
      lineas.push('- Margen bruto: ' + pct(k.margenPct) +
        ' (ganancia bruta aprox ' + pesos(k.ventasTotales * k.margenPct / 100) + ')');
    }

    // Cobertura de stock (días de venta que alcanza el stock)
    if (k.cobertura && k.cobertura.dias != null) {
      let lineaCob = '- Cobertura de stock: ' + k.cobertura.dias + ' días de venta';
      if (k.cobertura.urgentes.length) {
        lineaCob += '. REPOSICIÓN URGENTE (menos de ' + k.cobertura.umbralReposicion + ' días): ' +
          k.cobertura.urgentes.slice(0, 3).map(c =>
            truncar(c.descripcion, 24) + ' (' + c.coberturaDias + ' días)').join('; ');
      }
      lineas.push(lineaCob);
    }

    // Análisis de clientes
    const cl = rep.clientes;
    if (cl && cl.disponible) {
      lineas.push('\nCLIENTES: ' + cl.totalClientes + ' en total, ' +
        cl.activosUltimoMes + ' activos en ' + (cl.ultimoMes || 'el último mes') +
        (cl.nuevos ? ', +' + cl.nuevos + ' nuevos' : '') +
        (cl.concentracionPct > 40 ? '. ATENCIÓN: concentración del ' + cl.concentracionPct + '% en un cliente' : ''));
      if (cl.top && cl.top.length) {
        lineas.push('TOP CLIENTES: ' + cl.top.slice(0, 5)
          .map(c => truncar(c.nombre, 20) + ': ' + pesos(c.total)).join(' | '));
      }
      if (cl.perdidos && cl.perdidos.length) {
        lineas.push('DEJARON DE COMPRAR en ' + (cl.ultimoMes || '') + ': ' +
          cl.perdidos.slice(0, 4).map(p => truncar(p.nombre, 22)).join(', ') +
          (cl.perdidos.length > 4 ? ' y ' + (cl.perdidos.length - 4) + ' más' : ''));
      }
    }

    // Por sucursal
    const sucursales = DataManager.sucursalesConfig().filter(s => s !== DataManager.SUCURSAL_TODAS);
    if (sucursales.length) {
      lineas.push('\nPOR SUCURSAL:');
      for (const s of sucursales) {
        try {
          const r = DataManager.calcularReporte({ sucursal: s });
          lineas.push('- ' + s + ': ' + n(r.kpis.litrosVendidos) + ' Lts vendidos | ' +
            pesos(r.kpis.ventasTotales) + ' | stock final ' + n(r.kpis.stockFinalLitros) + ' Lts');
        } catch (e) { /* sucursal sin datos */ }
      }
    }

    // Evolución mensual (litros y pesos)
    const vls = rep.charts.ventasLitrosSucursal;
    if (vls.labels.length) {
      const totPorMes = vls.labels.map((l, i) =>
        vls.datasets.reduce((s, d) => s + (d.datos[i] || 0), 0));
      lineas.push('\nLITROS POR MES: ' + vls.labels.map((l, i) => l + ': ' + n(totPorMes[i])).join(' | '));
    }
    const evo = mod.charts.evolucion;
    if (evo.labels.length) {
      lineas.push('VENTAS ($) POR MES: ' + evo.labels.map((l, i) => l + ': ' + pesos(evo.datos[i])).join(' | '));
    }

    // Top productos en litros
    const tl = rep.charts.topProductosLitros;
    if (tl.labels.length) {
      const tot = tl.datasets.reduce((acc, d) => acc.map((v, i) => v + (d.datos[i] || 0)), tl.labels.map(() => 0));
      lineas.push('\nTOP PRODUCTOS EN LITROS:');
      tl.labels.forEach((l, i) => lineas.push('- ' + l + ': ' + n(tot[i]) + ' Lts'));
    }

    // Top productos en pesos
    const td = rep.charts.topProductosDolares;
    if (td.labels.length) {
      lineas.push('TOP PRODUCTOS EN VENTAS ($):');
      td.labels.forEach((l, i) => lineas.push('- ' + l + ': ' + pesos(td.datos[i])));
    }

    // Clasificaciones
    const cls = mod.charts.porClasificacion;
    if (cls.labels.length) {
      const pares = cls.labels.map((l, i) => ({ l, v: cls.datos[i] })).sort((a, b) => b.v - a.v).slice(0, 6);
      lineas.push('\nVENTAS POR CLASIFICACIÓN: ' + pares.map(p => p.l + ': ' + pesos(p.v)).join(' | '));
    }

    return lineas.join('\n').slice(0, 6000);
  }

  // ---------- VENTAS ----------
  function contextoVentas() {
    const d = datosOriginales;
    if (!Array.isArray(d) || !d.length) return null;

    let total = 0, unidades = 0, litros = 0;
    const porClas = new Map(), porCli = new Map(), porProd = new Map(), porMes = new Map();
    for (const r of d) {
      total += r.total || 0;
      unidades += r.cantidad || 0;
      litros += r.litros || 0;
      const c = r.clasificacion || 'Sin clasificar';
      porClas.set(c, (porClas.get(c) || 0) + (r.total || 0));
      const cli = r.cliente || 'Sin cliente';
      porCli.set(cli, (porCli.get(cli) || 0) + (r.total || 0));
      const key = (r.codigo || '') + '|' + r.descripcion;
      const p = porProd.get(key) || { desc: r.descripcion, litros: 0, total: 0, u: 0 };
      p.litros += r.litros || 0; p.total += r.total || 0; p.u += r.cantidad || 0;
      porProd.set(key, p);
      const mes = String(r.fecha || '').slice(0, 7);
      if (mes) porMes.set(mes, (porMes.get(mes) || 0) + (r.total || 0));
    }

    const meses = [...porMes.keys()].sort();
    const lineas = [
      'Página: módulo de Ventas',
      'Registros: ' + n(d.length),
      'Período: ' + (meses.length ? mesBonito(meses[0]) + ' a ' + mesBonito(meses[meses.length - 1]) : 's/f'),
      'Facturación total: ' + pesos(total),
      'Unidades: ' + n(unidades) + ' | Litros: ' + n(litros),
      '\nVENTAS POR MES: ' + [...porMes.entries()].sort()
        .map(([m, v]) => mesBonito(m) + ': ' + pesos(v)).join(' | ')
    ];

    const clases = [...porClas.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    lineas.push('POR CLASIFICACIÓN: ' + clases.map(([c, v]) => c + ': ' + pesos(v) + ' (' + pct(v * 100 / total) + ')').join(' | '));

    const clientes = [...porCli.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    lineas.push('\nTOP CLIENTES: ' + clientes.map(([c, v]) => truncar(c, 24) + ': ' + pesos(v)).join(' | '));

    const prods = [...porProd.values()].sort((a, b) => b.total - a.total).slice(0, 6);
    lineas.push('TOP PRODUCTOS EN $:');
    prods.forEach(p => lineas.push('- ' + truncar(p.desc, 28) + ': ' + pesos(p.total) + ' (' + n(p.u) + ' u, ' + n(p.litros) + ' Lts)'));

    return lineas.join('\n').slice(0, 5000);
  }

  // ---------- COSTOS ----------
  function contextoCostos() {
    const d = datosCombinados;
    if (!Array.isArray(d) || !d.length) return null;

    let fact = 0, costo = 0, sinCosto = 0;
    const porProd = new Map();
    for (const r of d) {
      fact += r.totalVenta || 0;
      costo += r.totalCosto || 0;
      if (!r.precioCostoUnit) sinCosto++;
      const key = (r.codigo || '') + '|' + r.descripcion;
      const p = porProd.get(key) || { desc: r.descripcion, fact: 0, gan: 0, margen: r.margen || 0 };
      p.fact += r.totalVenta || 0; p.gan += r.ganancia || 0;
      porProd.set(key, p);
    }
    const ganancia = fact - costo;
    const margenGlobal = fact > 0 ? (ganancia / fact) * 100 : 0;

    const ordenGan = [...porProd.values()].sort((a, b) => b.gan - a.gan);
    const lineas = [
      'Página: módulo de Costos y Rentabilidad',
      'Registros combinados: ' + n(d.length),
      'Facturación: ' + pesos(fact),
      'Costo de mercadería vendida: ' + pesos(costo),
      'Ganancia bruta: ' + pesos(ganancia) + ' (margen ' + pct(margenGlobal) + ')',
      'Productos sin costo asignado: ' + n(sinCosto),
      '\nTOP 5 MÁS RENTABLES EN $:',
      ...ordenGan.slice(0, 5).map(p => '- ' + truncar(p.desc, 28) + ': ganancia ' + pesos(p.gan) + ' sobre ' + pesos(p.fact)),
      'PEORES 3 MÁRGENES:',
      ...ordenGan.slice(-3).reverse().map(p => '- ' + truncar(p.desc, 28) + ': ganancia ' + pesos(p.gan))
    ];
    return lineas.join('\n').slice(0, 4500);
  }

  // ---------- STOCK ----------
  function contextoStock() {
    const d = datosStock;
    if (!Array.isArray(d) || !d.length) return null;

    let entradas = 0, salidas = 0;
    const porDep = new Map(), porProd = new Map();
    const meses = new Set();
    for (const r of d) {
      entradas += r.entrada || 0;
      salidas += r.salida || 0;
      const dep = r.deposito || 's/d';
      const pd = porDep.get(dep) || { ent: 0, sal: 0, saldo: 0 };
      pd.ent += r.entrada || 0; pd.sal += r.salida || 0; pd.saldo = Math.max(pd.saldo, r.saldo || 0);
      porDep.set(dep, pd);
      const key = (r.codigo || '') + '|' + r.descripcion;
      const pp = porProd.get(key) || { desc: r.descripcion, sal: 0, ent: 0 };
      pp.sal += r.salida || 0; pp.ent += r.entrada || 0;
      porProd.set(key, pp);
      const mes = String(r.fecha || '').slice(0, 7);
      if (mes) meses.add(mes);
    }

    const listaMeses = [...meses].sort();
    const lineas = [
      'Página: módulo de Control de Stock',
      'Movimientos: ' + n(d.length),
      'Período: ' + (listaMeses.length ? mesBonito(listaMeses[0]) + ' a ' + mesBonito(listaMeses[listaMeses.length - 1]) : 's/f'),
      'Entradas totales: ' + n(entradas) + ' u | Salidas totales: ' + n(salidas) + ' u',
      '\nPOR DEPÓSITO:',
      ...[...porDep.entries()].sort().map(([dep, x]) =>
        '- Depósito ' + dep + ': entradas ' + n(x.ent) + ' u, salidas ' + n(x.sal) + ' u, saldo ' + n(x.saldo) + ' u')
    ];
    const topSal = [...porProd.values()].sort((a, b) => b.sal - a.sal).slice(0, 6);
    lineas.push('PRODUCTOS CON MÁS SALIDAS (rotación):');
    topSal.forEach(p => lineas.push('- ' + truncar(p.desc, 28) + ': ' + n(p.sal) + ' u salidas'));

    return lineas.join('\n').slice(0, 4000);
  }

  // Selector de contexto según página activa
  window.obtenerContextoDatos = function () {
    const intentos = [contextoDashboard, contextoVentas, contextoCostos, contextoStock];
    for (const fn of intentos) {
      try {
        const ctx = fn();
        if (ctx) return ctx;
      } catch (e) {
        console.warn('chat-contextos: fallo generando contexto', e);
      }
    }
    return null;
  };

})();
