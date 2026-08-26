// =====================================================================
// EXPORTAR EXCEL NATIVO — Gráficos de Excel reales + Tablas Dinámicas
// ---------------------------------------------------------------------
// ExcelJS no soporta gráficos ni tablas dinámicas: este módulo toma el
// buffer del workbook, abre el .xlsx (zip) e inyecta las partes OOXML
// estándar (charts, drawings, pivotCache, pivotTables) para que el
// archivo resultante tenga objetos nativos editables en Excel.
//
// Uso:
//   const blob = await ExcelNativo.generar(workbook, {
//     graficos: [{ hoja, celda, tipo:'bar'|'line'|'pie', titulo,
//                  categorias:[], series:[{nombre,datos,color}] }],
//     pivotes:  [{ celda, nombre, hojaDatos, encabezados:[], claves:[],
//                  registros:[], campoFila, valores:[{header,func}] }]
//   });
// Requiere JSZip global (CDN).
// =====================================================================
(function () {
  'use strict';

  const NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const NS_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const REL_BASE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  // Paleta de marca Marzialetty (amarillo, carbón, dorado + acentos complementarios)
  const PALETA = ['F1C40F', '2D3436', 'E6B800', '636E72', '00B894', 'E17055', '0984E3', 'B2BEC3'];

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }
  function num(v) {
    const n = Number(v);
    return isFinite(n) ? String(Math.round(n * 1e6) / 1e6) : '0';
  }
  function colLetra(i) {
    let s = '';
    i++;
    while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); }
    return s;
  }
  function parseCelda(c) {
    const m = /^([A-Z]+)(\d+)$/.exec(String(c || 'A1').toUpperCase().trim());
    if (!m) return { col: 1, row: 1 };
    let cIdx = 0;
    for (const ch of m[1]) cIdx = cIdx * 26 + (ch.charCodeAt(0) - 64);
    return { col: cIdx, row: parseInt(m[2], 10) };
  }
  function idAx() { return Math.floor(100000000 + Math.random() * 800000000); }

  // ---------- plantillas XML ----------
  function xmlHoja(filasXml) {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<worksheet xmlns="' + NS_MAIN + '" xmlns:r="' + NS_R + '">' +
      '<sheetData>' + filasXml + '</sheetData></worksheet>';
  }

  function celdaTexto(ref, txt) {
    return '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + esc(txt) + '</t></is></c>';
  }
  function celdaNum(ref, v) {
    return '<c r="' + ref + '"><v>' + num(v) + '</v></c>';
  }

  function xmlChart(g) {
    const tipo = g.tipo || 'bar';
    const axC = idAx(), axV = idAx();
    let cuerpo = '';
    const series = g.series || [];

    const catBlock = function () {
      return '<c:cat><c:strRef><c:f>' + esc(g._refCat) + '</c:f><c:strCache><c:ptCount val="' +
        g.categorias.length + '"/>' +
        g.categorias.map((v, i) => '<c:pt idx="' + i + '"><c:v>' + esc(v) + '</c:v></c:pt>').join('') +
        '</c:strCache></c:strRef></c:cat>';
    };

    const sers = series.map((s, si) => {
      const colorHex = String(s.color || PALETA[si % PALETA.length]).replace('#', '');
      const relleno = '<a:solidFill><a:srgbClr val="' + colorHex + '"/></a:solidFill>';
      const valBlock = '<c:val><c:numRef><c:f>' + esc(g._refsVal[si]) + '</c:f><c:numCache>' +
        '<c:formatCode>General</c:formatCode><c:ptCount val="' + s.datos.length + '"/>' +
        s.datos.map((v, i) => '<c:pt idx="' + i + '"><c:v>' + num(v) + '</c:v></c:pt>').join('') +
        '</c:numCache></c:numRef></c:val>';
      const tx = '<c:tx><c:strRef><c:f>' + esc(g._refsNombre[si]) + '</c:f><c:strCache><c:ptCount val="1"/>' +
        '<c:pt idx="0"><c:v>' + esc(s.nombre || 'Serie ' + (si + 1)) + '</c:v></c:pt></c:strCache></c:strRef></c:tx>';

      // Etiquetas con el valor sobre cada marca (estética del archivo de
      // la contadora: los números siempre a la vista)
      const dLbls = function(pos, fmt, porcentaje) {
        return '<c:dLbls>' +
          '<c:numFmt formatCode="' + fmt + '" sourceLinked="0"/>' +
          '<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>' +
          '<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="700" b="1"/></a:pPr>' +
          '<a:endParaRPr lang="es-AR"/></a:p></c:txPr>' +
          '<c:dLblPos val="' + pos + '"/>' +
          '<c:showLegendKey val="0"/>' +
          '<c:showVal val="' + (porcentaje ? '0' : '1') + '"/>' +
          '<c:showCatName val="0"/><c:showSerName val="0"/>' +
          '<c:showPercent val="' + (porcentaje ? '1' : '0') + '"/>' +
          '<c:showBubbleSize val="0"/></c:dLbls>';
      };

      if (tipo === 'pie') {
        const puntos = g.categorias.map((_, di) => {
          const cSector = PALETA[di % PALETA.length];
          return '<c:dPt><c:idx val="' + di + '"/><c:bubble3D val="0"/><c:spPr>' +
            '<a:solidFill><a:srgbClr val="' + cSector + '"/></a:solidFill>' +
            '<a:ln w="19050"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr></c:dPt>';
        }).join('');
        return '<c:ser><c:idx val="' + si + '"/><c:order val="' + si + '"/>' + tx + puntos +
          dLbls('bestFit', '0%', true) +
          catBlock() + valBlock + '</c:ser>';
      }
      if (tipo === 'line') {
        const etiquetas = g.categorias && g.categorias.length <= 16 ? dLbls('t', '#,##0', false) : '';
        return '<c:ser><c:idx val="' + si + '"/><c:order val="' + si + '"/>' + tx +
          '<c:spPr><a:ln w="28575">' + relleno + '</a:ln></c:spPr>' +
          '<c:marker><c:symbol val="circle"/><c:size val="5"/><c:spPr>' + relleno + '</c:spPr></c:marker>' +
          etiquetas + catBlock() + valBlock + '<c:smooth val="0"/></c:ser>';
      }
      return '<c:ser><c:idx val="' + si + '"/><c:order val="' + si + '"/>' + tx +
        '<c:spPr>' + relleno + '<a:ln><a:noFill/></a:ln></c:spPr>' +
        '<c:invertIfNegative val="0"/>' + dLbls('outEnd', '#,##0', false) +
        catBlock() + valBlock + '</c:ser>';
    }).join('');

    const titulo = g.titulo ? ('<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr>' +
      '<a:defRPr sz="1100" b="1"/></a:pPr><a:r><a:rPr lang="es-AR" sz="1100" b="1"/>' +
      '<a:t>' + esc(g.titulo) + '</a:t></a:r></a:p></c:rich></c:tx></c:title>') : '';

    if (tipo === 'pie') {
      cuerpo = '<c:pieChart><c:varyColors val="1"/>' + sers + '<c:firstSliceAng val="0"/></c:pieChart>';
    } else if (tipo === 'line') {
      cuerpo = '<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>' + sers +
        '<c:marker val="1"/><c:axId val="' + axC + '"/><c:axId val="' + axV + '"/></c:lineChart>' +
        ejes(axC, axV);
    } else {
      cuerpo = '<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>' +
        sers + '<c:gapWidth val="60"/><c:axId val="' + axC + '"/><c:axId val="' + axV + '"/></c:barChart>' +
        ejes(axC, axV);
    }

    // Leyenda: arriba para multi-serie (estilo contadora); en tortas
    // siempre (nombran los sectores); fuera en single-serie de barras/líneas
    const conLeyenda = tipo === 'pie' || series.length > 1;
    const bloqueLeyenda = conLeyenda
      ? '<c:legend><c:legendPos val="' + (tipo === 'pie' ? 'b' : 't') + '"/><c:overlay val="0"/></c:legend>'
      : '';

    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" ' +
      'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
      'xmlns:r="' + NS_R + '"><c:roundedCorners val="0"/><c:chart>' + titulo +
      '<c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>' + cuerpo + '<c:spPr>' +
      '<a:noFill/><a:ln><a:noFill/></a:ln></c:spPr></c:plotArea>' +
      bloqueLeyenda +
      '<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>' +
      '<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>' +
      '<a:ln w="9525"><a:solidFill><a:srgbClr val="DFE6E9"/></a:solidFill></a:ln></c:spPr>' +
      '</c:chartSpace>';

    function ejes(a1, a2) {
      return '<c:catAx><c:axId val="' + a1 + '"/><c:scaling><c:orientation val="minMax"/></c:scaling>' +
        '<c:delete val="0"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="1"/>' +
        '<c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>' +
        '<c:crossAx val="' + a2 + '"/><c:crosses val="autoZero"/><c:auto val="1"/>' +
        '<c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>' +
        '<c:valAx><c:axId val="' + a2 + '"/><c:scaling><c:orientation val="minMax"/></c:scaling>' +
        '<c:delete val="0"/><c:axPos val="l"/><c:majorGridlines/><c:numFmt formatCode="#,##0" sourceLinked="0"/>' +
        '<c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>' +
        '<c:crossAx val="' + a1 + '"/><c:crosses val="autoZero"/></c:valAx>';
    }
  }

  function xmlDrawing(anclas) {
    const anclajes = anclas.map(a => {
      const desde = parseCelda(a.celda);
      const hastaCol = desde.col + 10, hastaRow = desde.row + 18;
      return '<xdr:twoCellAnchor editAs="oneCell">' +
        '<xdr:from><xdr:col>' + (desde.col - 1) + '</xdr:col><xdr:colOff>0</xdr:colOff>' +
        '<xdr:row>' + (desde.row - 1) + '</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>' +
        '<xdr:to><xdr:col>' + hastaCol + '</xdr:col><xdr:colOff>0</xdr:colOff>' +
        '<xdr:row>' + hastaRow + '</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>' +
        '<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr>' +
        '<xdr:cNvPr id="' + a.idInterno + '" name="' + esc(a.nombre) + '"/>' +
        '<xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>' +
        '<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>' +
        '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">' +
        '<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId' + a.rId + '"/>' +
        '</a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>';
    }).join('');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" ' +
      'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="' + NS_R + '">' +
      anclajes + '</xdr:wsDr>';
  }

  // ---------- tablas dinámicas ----------
  function construirPivote(p, cacheId) {
    const claves = p.claves, encab = p.encabezados, regs = p.registros || [];

    // campoFila puede llegar como clave interna ('cliente') o nombre
    // visible ('Cliente'): resolverlo siempre o el pivot sale con
    // field x="-1", que Excel considera contenido inválido y repara.
    const sinAcentos = v => String(v == null ? '' : v).trim().toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    let iFila = claves.indexOf(p.campoFila);
    if (iFila === -1) iFila = encab.indexOf(p.campoFila);
    if (iFila === -1) {
      const objetivo = sinAcentos(p.campoFila);
      iFila = claves.findIndex(c => sinAcentos(c) === objetivo);
      if (iFila === -1) iFila = encab.findIndex(c => sinAcentos(c) === objetivo);
    }
    if (iFila === -1 || !claves[iFila]) {
      throw new Error('Tabla dinámica "' + p.nombre + '": no se encontró el campo "' + p.campoFila + '"');
    }

    // Cualquier valor llega al caché como texto seguro y nunca vacío
    // (un <s v=""/> con el campo sin containsBlank invalida la parte)
    function textoCelda(v) {
      if (v == null || String(v).trim() === '') return '(vacío)';
      if (v instanceof Date) return isNaN(v.getTime()) ? '(vacío)' : v.toISOString().slice(0, 10);
      return String(v);
    }

    const unicos = [];
    const idxUnico = {};
    const claveFila = claves[iFila];
    regs.forEach(r => {
      const v = textoCelda(r[claveFila]);
      if (!(v in idxUnico)) { idxUnico[v] = unicos.length; unicos.push(v); }
    });

    // Numericidad por campo calculada UNA vez (dentro del bucle de celdas
    // era O(campos x registros²): con 30 mil filas congelaba el export)
    const numericoPorClave = {};
    encab.forEach((h, i) => {
      if (i !== iFila) numericoPorClave[claves[i]] = regs.some(r => typeof r[claves[i]] === 'number');
    });

    const cacheFields = encab.map((h, i) => {
      if (i === iFila) {
        return '<cacheField name="' + esc(h) + '" numFmtId="0"><sharedItems count="' + unicos.length + '">' +
          unicos.map(u => '<s v="' + esc(u) + '"/>').join('') + '</sharedItems></cacheField>';
      }
      const clave = claves[i];
      const numerico = numericoPorClave[clave];
      let minMax = '';
      if (numerico && regs.length) {
        const vals = regs.map(r => Number(r[clave]) || 0);
        minMax = ' minValue="' + num(Math.min.apply(null, vals)) + '" maxValue="' + num(Math.max.apply(null, vals)) + '"';
      }
      return '<cacheField name="' + esc(h) + '" numFmtId="0"><sharedItems' +
        (numerico ? ' containsSemiMixedTypes="0" containsString="0" containsNumber="1"' + minMax : '') +
        '/></cacheField>';
    }).join('');

    const filasRegistros = regs.map(r => {
      let celdas = '';
      encab.forEach((h, i) => {
        const clave = claves[i];
        if (i === iFila) {
          celdas += '<x v="' + idxUnico[textoCelda(r[clave])] + '"/>';
        } else if (numericoPorClave[clave]) {
          // El caché declara el campo 100% numérico: TODOS los registros
          // deben ser <n>; cualquier nulo/vacío se coerza a 0 para no
          // invalidar la parte (motivo típico de "reparación" de Excel).
          const nv = Number(r[clave]);
          celdas += '<n v="' + (isFinite(nv) ? num(nv) : '0') + '"/>';
        } else {
          celdas += '<s v="' + esc(textoCelda(r[clave])) + '"/>';
        }
      });
      return '<r>' + celdas + '</r>';
    }).join('');

    const cacheDef = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<pivotCacheDefinition xmlns="' + NS_MAIN + '" xmlns:r="' + NS_R + '" r:id="rId1" ' +
      'refreshOnLoad="1" refreshedBy="Marzialetty Analitic" createdVersion="6" refreshedVersion="6" ' +
      'minRefreshableVersion="3" recordCount="' + regs.length + '">' +
      '<cacheSource type="worksheet"><worksheetSource ref="' + p._rangoOrigen + '" sheet="' + esc(p.hojaDatos) + '"/></cacheSource>' +
      '<cacheFields count="' + encab.length + '">' + cacheFields + '</cacheFields></pivotCacheDefinition>';

    const cacheRec = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<pivotCacheRecords xmlns="' + NS_MAIN + '" xmlns:r="' + NS_R + '" count="' + regs.length + '">' +
      filasRegistros + '</pivotCacheRecords>';

    const nVal = p.valores.length;
    let colItemsParte, colCamposParte = '';
    if (nVal > 1) {
      colCamposParte = '<colFields count="1"><field x="-2"/></colFields>';
      colItemsParte = '<colItems count="' + nVal + '">' +
        Array.from({ length: nVal }, (_, k) => '<i' + (k ? ' i="' + k + '"' : '') + '><x v="' + k + '"/></i>').join('') +
        '</colItems>';
    } else {
      colItemsParte = '<colItems count="1"><i/></colItems>';
    }

    const pivotFields = encab.map((h, i) => {
      if (i === iFila) {
        return '<pivotField axis="axisRow" showAll="0"><items count="' + (unicos.length + 1) + '">' +
          unicos.map((_, k) => '<item x="' + k + '"/>').join('') + '<item t="default"/></items></pivotField>';
      }
      const esValor = p.valores.some(v => v.header === h);
      return '<pivotField' + (esValor ? ' dataField="1"' : '') + ' showAll="0"/>';
    }).join('');

    const dataFields = p.valores.map((v, k) => {
      const sub = v.func === 'count' ? ' subtotal="count"' : (v.func === 'average' ? ' subtotal="average"' : '');
      return '<dataField name="' + esc((v.func === 'count' ? 'Cuenta de ' : v.func === 'average' ? 'Promedio de ' : 'Suma de ') + v.header) +
        '" fld="' + claves.indexOf(v.clave) + '"' + sub + ' baseField="0" baseItem="0"/>';
    }).join('');

    const desde = parseCelda(p.celda);
    // Layout compacto: fila de encabezados + unicos filas de datos + total general
    const refUbicacion = colLetra(desde.col - 1) + desde.row + ':' +
      colLetra(desde.col - 1 + nVal) + (desde.row + unicos.length + 1);

    const pivotTabla = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<pivotTableDefinition xmlns="' + NS_MAIN + '" name="' + esc(p.nombre) + '" cacheId="' + cacheId + '" ' +
      'applyNumberFormats="0" applyBorderFormats="0" applyFontFormats="0" applyPatternFormats="0" ' +
      'applyAlignmentFormats="0" applyWidthHeightFormats="1" dataCaption="Valores" ' +
      'updatedVersion="6" createdVersion="6" minRefreshableVersion="3" useAutoFormatting="1" ' +
      'itemPrintTitles="1" indent="0" outline="1" outlineData="1" multipleFieldFilters="0">' +
      '<location ref="' + refUbicacion + '" firstHeaderRow="1" firstDataRow="1" firstDataCol="1"/>' +
      '<pivotFields count="' + encab.length + '">' + pivotFields + '</pivotFields>' +
      '<rowFields count="1"><field x="' + iFila + '"/></rowFields>' +
      '<rowItems count="' + (unicos.length + 1) + '">' +
      unicos.map((_, k) => '<i><x' + (k ? ' v="' + k + '"' : '') + '/></i>').join('') +
      '<i t="grand"><x/></i></rowItems>' +
      colCamposParte + colItemsParte +
      '<dataFields count="' + nVal + '">' + dataFields + '</dataFields>' +
      '<pivotTableStyleInfo name="PivotStyleLight16" showRowHeaders="1" showColHeaders="1" ' +
      'showRowStripes="0" showColStripes="0" showLastColumn="1"/></pivotTableDefinition>';

    return { cacheDef, cacheRec, pivotTabla, unicos };
  }

  // ---------- motor principal ----------
  async function generar(workbook, plan) {
    plan = plan || {};
    if (typeof JSZip === 'undefined') {
      throw new Error('JSZip no disponible (revisá tu conexión a internet).');
    }
    // Interruptores de Configuración (B6): hoja Indicadores y gráficos
    // se pueden apagar. Con los defaults el comportamiento es el histórico.
    try {
      if (window.MA_Prefs) {
        if (MA_Prefs.get('excelGraficos') === false) plan.graficos = [];
        if (MA_Prefs.get('excelIndicadores') === false) plan.indicadores = [];
      }
    } catch (e) { /* sin preferencias: todo como siempre */ }

    const graficos = plan.graficos || [];
    const pivotes = plan.pivotes || [];
    const hayIndicadores = Array.isArray(plan.indicadores) && plan.indicadores.length;
    const hayHojasExtra = Array.isArray(plan.hojasExtra) && plan.hojasExtra.length;
    if (!graficos.length && !pivotes.length && !hayIndicadores && !hayHojasExtra) {
      throw new Error('Sin gráficos ni pivotes');
    }

    const buf = await workbook.xlsx.writeBuffer();
    const zip = await JSZip.loadAsync(buf);

    // --- índice hojas existentes ---
    const wbXml = await zip.file('xl/workbook.xml').async('string');
    const wbRelsXml = await zip.file('xl/_rels/workbook.xml.rels').async('string');
    const ctXml = await zip.file('[Content_Types].xml').async('string');

    const mapaHojas = {}; // nombre -> {path, xmlPathRel, rid}
    const reSheet = /<sheet\b[^>]*>/g;
    let mm;
    while ((mm = reSheet.exec(wbXml)) !== null) {
      const nm = /name="([^"]*)"/.exec(mm[0]);
      const rid = /r:id="(rId\d+)"/.exec(mm[0]);
      if (nm && rid && mapaHojas[nm[1]] === undefined) mapaHojas[nm[1]] = { rid: rid[1], nombre: nm[1] };
    }
    const reRel = /<Relationship\b[^>]*>/g;
    while ((mm = reRel.exec(wbRelsXml)) !== null) {
      const id = /Id="(rId\d+)"/.exec(mm[0]);
      const tg = /Target="([^"]*)"/.exec(mm[0]);
      if (!id || !tg) continue;
      Object.keys(mapaHojas).forEach(k => { if (mapaHojas[k].rid === id[1]) mapaHojas[k].path = 'xl/' + tg[1]; });
    }

    let maxRidWb = 0;
    wbRelsXml.replace(/Id="rId(\d+)"/g, (_, n) => { maxRidWb = Math.max(maxRidWb, +n); return _; });
    let nuevoRidWb = maxRidWb;

    async function xmlDe(hoja) {
      const info = mapaHojas[hoja];
      if (!info || !zip.file(info.path)) throw new Error('Hoja no encontrada: ' + hoja);
      return { info, texto: await zip.file(info.path).async('string'), path: info.path };
    }
    async function relsDe(pathHoja) {
      const pathRels = pathHoja.replace('xl/worksheets/', 'xl/worksheets/_rels/') + '.rels';
      const existente = zip.file(pathRels);
      const texto = existente ? await existente.async('string')
        : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="' + NS_REL + '"></Relationships>';
      return { pathRels, texto };
    }
    function agregarOverride(ct, parte, tipo) {
      if (ct.indexOf('PartName="/' + parte + '"') !== -1) return ct;
      return ct.replace('</Types>',
        '<Override PartName="/' + parte + '" ContentType="' + tipo + '"/></Types>');
    }

    const overrides = [];
    let contenidoCT = ctXml;

    // --- crear hojas nuevas (Datos Gráficos / Tablas Dinámicas) ---
    // Siempre releer workbook.xml y sus rels desde el zip para no pisar
    // entradas agregadas por llamadas anteriores.
    async function crearHoja(nombre) {
      const wbActual = await zip.file('xl/workbook.xml').async('string');
      let relsActuales = await zip.file('xl/_rels/workbook.xml.rels').async('string');
      let maxSid = 0;
      wbActual.replace(/sheetId="(\d+)"/g, (_, n) => { maxSid = Math.max(maxSid, +n); return _; });
      const rid = 'rId' + (++nuevoRidWb);
      let n = 1;
      while (zip.file('xl/worksheets/sheetX' + n + '.xml')) n++;
      const path = 'xl/worksheets/sheetX' + n + '.xml';
      zip.file(path, xmlHoja(''));
      zip.file('xl/_rels/workbook.xml.rels',
        relsActuales.replace('</Relationships>',
          '<Relationship Id="' + rid + '" Type="' + REL_BASE + '/worksheet" Target="worksheets/sheetX' + n + '.xml"/></Relationships>'));
      zip.file('xl/workbook.xml', wbActual.replace('</sheets>',
        '<sheet name="' + esc(nombre) + '" sheetId="' + (maxSid + 1) + '" r:id="' + rid + '"/></sheets>'));
      mapaHojas[nombre] = { rid, nombre, path, nueva: true };
      overrides.push(['xl/worksheets/sheetX' + n + '.xml',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml']);
      return path;
    }

    // --- HOJA DE INDICADORES (resumen legible en cualquier equipo) ---
    if (plan.indicadores && plan.indicadores.length) {
      const pathInd = await crearHoja('Indicadores');
      const filasInd = ['<row r="1">' + celdaTexto('A1', 'INDICADORES') + '</row>'];
      // Sello de build: siempre al pie de la hoja
      const inds = plan.indicadores.concat([
        { k: 'Generado', v: new Date().toLocaleString('es-AR') },
        { k: 'Versión', v: (window.maNombreNegocio ? window.maNombreNegocio() : 'Marzialetty') +
          ' Analitic · portal v' + (window.MA_VERSION || '?') +
          ((window.MA_BUILD) ? ' (' + window.MA_BUILD + ')' : '') }
      ]);
      inds.forEach((ind, i) => {
        const r = i + 3;
        const celdaValor = typeof ind.v === 'number' && isFinite(ind.v)
          ? celdaNum('B' + r, ind.v)
          : celdaTexto('B' + r, String(ind.v == null ? '' : ind.v));
        filasInd.push('<row r="' + r + '">' + celdaTexto('A' + r, ind.k) + celdaValor + '</row>');
      });
      zip.file(pathInd, xmlHoja(filasInd.join('')));
    }

    // --- HOJAS EXTRA (export consolidado: datos crudos por sección) ---
    if (Array.isArray(plan.hojasExtra)) {
      for (const hx of plan.hojasExtra) {
        if (!hx || !hx.nombre || !hx.filas || !hx.filas.length) continue;
        const pathX = await crearHoja(hx.nombre);
        const cols = hx.columnas || [];
        let filaC = 1;
        let cab = '';
        cols.forEach((c, i) => { cab += celdaTexto(colLetra(i) + filaC, c.header); });
        const filasX = ['<row r="' + filaC + '">' + cab + '</row>'];
        filaC++;
        for (const d of hx.filas.slice(0, 100000)) {
          let cs = '';
          cols.forEach((c, i) => {
            const v = typeof c.texto === 'function' ? c.texto(d) : d[c.key];
            if (v == null || v === '') return;
            if (typeof v === 'number' && isFinite(v)) cs += celdaNum(colLetra(i) + filaC, v);
            else cs += celdaTexto(colLetra(i) + filaC, String(v));
          });
          filasX.push('<row r="' + filaC + '">' + cs + '</row>');
          filaC++;
          if (filaC > 1048570) break;
        }
        zip.file(pathX, xmlHoja(filasX.join('')));
      }
    }

    // --- HOJA DE DATOS DE GRÁFICOS ---
    if (graficos.length) {
      const pathDatos = await crearHoja(plan.hojaDatosGraficos || 'Datos Gráficos');
      const filas = [];
      let filaCursor = 1;
      graficos.forEach(g => {
        const series = g.series || [];
        // Fila de encabezados: "Categoría" en A, nombres de serie en B, C, etc.
        let celdasCab = celdaTexto('A' + filaCursor, 'Categoría');
        series.forEach((s, si) => { celdasCab += celdaTexto(colLetra(1 + si) + filaCursor, s.nombre || 'Serie'); });
        filas.push('<row r="' + filaCursor + '">' + celdasCab + '</row>');
        const nFilas = Math.max(g.categorias.length, ...series.map(s => s.datos.length));
        for (let r = 0; r < nFilas; r++) {
          let cs = '';
          if (g.categorias[r] != null) cs += celdaTexto('A' + (filaCursor + 1 + r), g.categorias[r]);
          series.forEach((s, si) => {
            const v = s.datos[r];
            if (v != null) cs += celdaNum(colLetra(2 + si) + (filaCursor + 1 + r), v);
          });
          filas.push('<row r="' + (filaCursor + 1 + r) + '">' + cs + '</row>');
        }
        const nomHoja = "'" + (plan.hojaDatosGraficos || 'Datos Gráficos') + "'";
        g._refCat = nomHoja + '!$A$' + (filaCursor + 1) + ':$A$' + (filaCursor + nFilas);
        g._refsVal = series.map((_, si) =>
          nomHoja + '!$' + colLetra(2 + si - 1) + '$' + (filaCursor + 1) + ':$' + colLetra(2 + si - 1) + '$' + (filaCursor + nFilas));
        g._refsNombre = series.map((_, si) => nomHoja + '!$' + colLetra(2 + si - 1) + '$' + filaCursor);
        filaCursor += nFilas + 3;
      });
      zip.file(pathDatos, xmlHoja(filas.join('')));
    }

    // --- GRÁFICOS NATIVOS ---
    let nChart = 0;
    while (zip.file('xl/charts/chart' + (nChart + 1) + '.xml')) nChart++;
    let nDraw = 0;
    while (zip.file('xl/drawings/drawing' + (nDraw + 1) + '.xml')) nDraw++;

    const dibujosPorHoja = {}; // hoja -> {anclas:[], relsPath}
    for (const g of graficos) {
      nChart++;
      const pathChart = 'xl/charts/chart' + nChart + '.xml';
      zip.file(pathChart, xmlChart(g));
      overrides.push([pathChart, 'application/vnd.openxmlformats-officedocument.drawingml.chart+xml']);
      if (!dibujosPorHoja[g.hoja]) dibujosPorHoja[g.hoja] = [];
      dibujosPorHoja[g.hoja].push({ celda: g.celda, chartPath: pathChart, titulo: g.titulo });
    }
    for (const hoja of Object.keys(dibujosPorHoja)) {
      // si la hoja ancla no existe en el workbook, se crea
      if (!mapaHojas[hoja] || !zip.file(mapaHojas[hoja].path)) await crearHoja(hoja);
      nDraw++;
      const { info, texto: sheetXml, path } = await xmlDe(hoja);
      const anclas = dibujosPorHoja[hoja];
      let relsDibujo = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
        '<Relationships xmlns="' + NS_REL + '">';
      const listaAnclas = anclas.map((a, i) => ({
        celda: a.celda, chartPath: a.chartPath, idInterno: i + 2, rId: i + 1,
        nombre: a.titulo || ('Gráfico ' + (i + 1))
      }));
      listaAnclas.forEach((a, i) => {
        relsDibujo += '<Relationship Id="rId' + a.rId + '" Type="' + REL_BASE + '/chart" Target="../charts/' +
          a.chartPath.split('/').pop() + '"/>';
      });
      relsDibujo += '</Relationships>';
      const pathDrawing = 'xl/drawings/drawing' + nDraw + '.xml';
      zip.file(pathDrawing, xmlDrawing(listaAnclas));
      zip.file('xl/drawings/_rels/drawing' + nDraw + '.xml.rels', relsDibujo);
      overrides.push([pathDrawing, 'application/vnd.openxmlformats-officedocument.drawing+xml']);

      // rel de la hoja hacia el drawing
      const { pathRels, texto: relsTxt } = await relsDe(path);
      let maxRid = 0;
      relsTxt.replace(/Id="rId(\d+)"/g, (_, n2) => { maxRid = Math.max(maxRid, +n2); return _; });
      const ridDrawing = 'rId' + (maxRid + 1);
      zip.file(pathRels, relsTxt.replace('</Relationships>',
        '<Relationship Id="' + ridDrawing + '" Type="' + REL_BASE + '/drawing" Target="../drawings/drawing' +
        nDraw + '.xml"/></Relationships>'));

      // elemento <drawing> dentro del sheet
      let nuevaHoja = sheetXml;
      if (nuevaHoja.indexOf('xmlns:r=') === -1) {
        nuevaHoja = nuevaHoja.replace(/<worksheet([^>]*)>/, '<worksheet$1 xmlns:r="' + NS_R + '">');
      }
      const etiqueta = '<drawing r:id="' + ridDrawing + '"/>';
      if (nuevaHoja.indexOf('<tableParts') !== -1) {
        nuevaHoja = nuevaHoja.replace('<tableParts', etiqueta + '<tableParts');
      } else {
        nuevaHoja = nuevaHoja.replace('</worksheet>', etiqueta + '</worksheet>');
      }
      zip.file(path, nuevaHoja);
    }

    // --- TABLAS DINÁMICAS ---
    if (pivotes.length) {
      const pathAnclaje = await crearHoja(plan.hojaPivotes || 'Tablas Dinámicas');
      const nota = xmlHoja('<row r="1">' + celdaTexto('A1',
        'Tablas dinámicas: hacé clic dentro de cada tabla para filtrar y arrastrar campos (Analizar > Actualizar tras cargar nuevos datos).') + '</row>');
      // conservar la nota Y permitir rels luego: reemplazo manteniendo estructura
      zip.file(pathAnclaje, nota);

      let nCache = 0;
      const cachesPorFuente = {}; // hojaDatos -> cacheId
      let nPT = 0;

      for (const p of pivotes) {
        const claveFuente = p.hojaDatos;
        if (!(claveFuente in cachesPorFuente)) {
          nCache++;
          cachesPorFuente[claveFuente] = nCache;
          const infoDatos = mapaHojas[p.hojaDatos];
          if (!infoDatos) throw new Error('Hoja de datos no encontrada: ' + p.hojaDatos);
          // rango origen según encabezados y registros
          const ultimaCol = colLetra(p.encabezados.length - 1);
          p._rangoOrigen = 'A1:' + ultimaCol + ((p.registros || []).length + 1);
          const res = construirPivote(p, nCache);
          const pathCD = 'xl/pivotCache/pivotCacheDefinition' + nCache + '.xml';
          const pathCR = 'xl/pivotCache/pivotCacheRecords' + nCache + '.xml';
          zip.file(pathCD, res.cacheDef);
          zip.file(pathCR, res.cacheRec);
          zip.file('xl/pivotCache/_rels/pivotCacheDefinition' + nCache + '.xml.rels',
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="' + NS_REL + '">' +
            '<Relationship Id="rId1" Type="' + REL_BASE + '/pivotCacheRecords" Target="pivotCacheRecords' + nCache + '.xml"/></Relationships>');
          overrides.push([pathCD, 'application/vnd.openxmlformats-officedocument.spreadsheetml.pivotCacheDefinition+xml']);
          overrides.push([pathCR, 'application/vnd.openxmlformats-officedocument.spreadsheetml.pivotCacheRecords+xml']);

          // registrar cache en workbook.xml + rels
          const ridPC = 'rId' + (++nuevoRidWb);
          let relsActuales = await zip.file('xl/_rels/workbook.xml.rels').async('string');
          relsActuales = relsActuales.replace('</Relationships>',
            '<Relationship Id="' + ridPC + '" Type="' + REL_BASE + '/pivotCacheDefinition" Target="pivotCache/pivotCacheDefinition' + nCache + '.xml"/></Relationships>');
          zip.file('xl/_rels/workbook.xml.rels', relsActuales);
          let wbActual = await zip.file('xl/workbook.xml').async('string');
          const bloque = '<pivotCaches><pivotCache cacheId="' + nCache + '" r:id="' + ridPC + '"/></pivotCaches>';
          if (wbActual.indexOf('</extLst>') !== -1) wbActual = wbActual.replace('</extLst>', bloque + '</extLst>');
          else wbActual = wbActual.replace('</workbook>', bloque + '</workbook>');
          zip.file('xl/workbook.xml', wbActual);
        }

        nPT++;
        p.cacheIdFinal = cachesPorFuente[claveFuente];
        const res2 = construirPivote(p, p.cacheIdFinal);
        const pathPT = 'xl/pivotTables/pivotTable' + nPT + '.xml';
        zip.file(pathPT, res2.pivotTabla);
        zip.file('xl/pivotTables/_rels/pivotTable' + nPT + '.xml.rels',
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="' + NS_REL + '">' +
          '<Relationship Id="rId1" Type="' + REL_BASE + '/pivotCacheDefinition" Target="../../pivotCache/pivotCacheDefinition' +
          p.cacheIdFinal + '.xml"/></Relationships>');
        overrides.push([pathPT, 'application/vnd.openxmlformats-officedocument.spreadsheetml.pivotTable+xml']);

        // la tabla pertenece a la hoja ancla
        const { pathRels, texto: relsTxt } = await relsDe(pathAnclaje);
        let maxRid = 0;
        relsTxt.replace(/Id="rId(\d+)"/g, (_, n2) => { maxRid = Math.max(maxRid, +n2); return _; });
        zip.file(pathRels, relsTxt.replace('</Relationships>',
          '<Relationship Id="rId' + (maxRid + 1) + '" Type="' + REL_BASE + '/pivotTable" Target="../pivotTables/pivotTable' + nPT + '.xml"/></Relationships>'));
      }
    }

    // --- content types ---
    overrides.forEach(([parte, tipo]) => { contenidoCT = agregarOverride(contenidoCT, parte, tipo); });
    zip.file('[Content_Types].xml', contenidoCT);

    const salida = await zip.generateAsync({
      type: (typeof Blob !== 'undefined' && plan.tipoSalida !== 'buffer') ? 'blob' : (plan.tipoSalida === 'arraybuffer' ? 'arraybuffer' : 'uint8array'),
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      compression: 'DEFLATE'
    });
    return salida;
  }

  window.ExcelNativo = { generar };
})();
