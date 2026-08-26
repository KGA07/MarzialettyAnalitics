'use strict';

// ============================================
// TESTS CFG-G3 - Marzialetty Analitic v3.5
// Verifica el centro de preferencias (js/preferencias.js)
// y la validacion de backups (Persistencia.validarBackup).
// Uso: node tests/test-preferencias.js
// ============================================

const assert = require('assert');
const path = require('path');

let pasadas = 0;
let falladas = 0;

function test(nombre, fn) {
  try {
    fn();
    pasadas++;
    console.log('  OK  - ' + nombre);
  } catch (err) {
    falladas++;
    console.log('FALLO - ' + nombre);
    console.log('        ' + err.message);
  }
}

// Shim minimo de localStorage para Node
function crearStorage(semilla) {
  const datos = Object.assign({}, semilla);
  return {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(datos, k) ? datos[k] : null),
    setItem: (k, v) => { datos[k] = String(v); },
    removeItem: (k) => { delete datos[k]; },
    _datos: datos
  };
}

function cargarModulo(storageSemilla) {
  const ruta = path.join(__dirname, '..', 'js', 'preferencias.js');
  delete require.cache[ruta];
  globalThis.localStorage = crearStorage(storageSemilla || {});
  return require(ruta);
}

function backupValido(tipo) {
  return {
    app: 'marzialetty-analitic',
    tipo,
    versionFormato: 1,
    creado: new Date().toISOString(),
    versionApp: '3.5',
    datos: {
      ventas: [{ fecha: '2026-08-01', producto: 'Pintura x1L' }],
      stock: [],
      costos: []
    },
    chats: [{ clave: 'chat_inicio', v: 2, fecha: new Date().toISOString() }],
    dashboard: {},
    prefs: { tema: 'light' }
  };
}

console.log('\n== Preferencias: valores por defecto ==');
{
  const P = cargarModulo();
  test('tema por defecto es "sistema"', () => assert.strictEqual(P.get('tema'), 'sistema'));
  test('moneda por defecto es $', () => assert.strictEqual(P.get('moneda'), '$'));
  test('decimales por defecto es 2', () => assert.strictEqual(P.get('decimales'), 2));
  test('filasPorPagina por defecto es 100', () => assert.strictEqual(P.get('filasPorPagina'), 100));
  test('restauracion por defecto es preguntar', () => assert.strictEqual(P.get('restauracion'), 'preguntar'));
}

console.log('\n== Preferencias: set / persistencia ==');
{
  const P = cargarModulo();
  P.set('tema', 'dark');
  const crudo = JSON.parse(globalThis.localStorage.getItem(P.CLAVE));
  test('set persiste en localStorage bajo su CLAVE', () => assert.strictEqual(crudo.tema, 'dark'));
  test('get refleja el valor guardado', () => assert.strictEqual(P.get('tema'), 'dark'));

  const antes = P.get('tema');
  P.set('tema', 'rojo');
  test('valor invalido rechazado (mantiene anterior)', () => assert.strictEqual(P.get('tema'), antes));

  P.set('decimales', 5);
  test('decimales fuera de [0..3] rechazado', () => assert.strictEqual(P.get('decimales'), 2));

  P.set('filasPorPagina', 50);
  test('filasPorPagina acepta valores permitidos', () => assert.strictEqual(P.get('filasPorPagina'), 50));

  P.set('negocio', 'Corralon San Martin');
  test('negocio acepta texto libre recortado', () => assert.strictEqual(P.get('negocio'), 'Corralon San Martin'));

  P.set('negocio', '');
  test('negocio vacio vuelve al valor por defecto', () => assert.strictEqual(P.get('negocio'), 'Marzialetty'));
}

console.log('\n== Preferencias: reemplazar / restablecer ==');
{
  const P = cargarModulo();
  P.set('tema', 'dark');
  P.reemplazar({ moneda: 'US$', decimales: 0 });
  test('reemplazar fusiona parcial', () => {
    assert.strictEqual(P.get('moneda'), 'US$');
    assert.strictEqual(P.get('decimales'), 0);
    assert.strictEqual(P.get('tema'), 'dark'); // lo demas intacto
  });

  P.restablecer();
  test('restablecer vuelve a defaults', () => {
    assert.strictEqual(P.get('moneda'), '$');
    assert.strictEqual(P.get('decimales'), 2);
    assert.strictEqual(P.get('tema'), 'sistema');
  });
}

console.log('\n== Preferencias: migracion desde claves legacy ==');
{
  const P = cargarModulo({ ma_tema: 'dark' });
  test('ma_tema legacy migra al nuevo almacen', () => assert.strictEqual(P.get('tema'), 'dark'));

  const P2 = cargarModulo({
    ma_prefs_v1: JSON.stringify({ restauracion: 'auto' })
  });
  test('prefs previas se conservan tras la carga', () => assert.strictEqual(P2.get('restauracion'), 'auto'));
}

console.log('\n== MA_Prefs.validarBackup ==');
// Contrato: valido -> null; invalido -> mensaje de error (string)
{
  const P = cargarModulo();

  test('backup-completo valido -> null', () => {
    assert.strictEqual(P.validarBackup(backupValido('backup-completo'), ['backup-completo', 'preferencias']), null);
  });

  test('solo-preferencias valido -> null', () => {
    assert.strictEqual(P.validarBackup(backupValido('preferencias'), ['backup-completo', 'preferencias']), null);
  });

  test('objeto nulo -> mensaje', () => {
    assert.strictEqual(typeof P.validarBackup(null, ['backup-completo']), 'string');
    assert.strictEqual(typeof P.validarBackup(undefined, ['backup-completo']), 'string');
    assert.strictEqual(typeof P.validarBackup([1, 2], ['backup-completo']), 'string');
  });

  test('app incorrecta -> mensaje', () => {
    const b = backupValido('backup-completo');
    b.app = 'otra-app';
    assert.ok(P.validarBackup(b, ['backup-completo']).indexOf('copia') !== -1);
  });

  test('versionFormato incorrecto -> mensaje', () => {
    const b = backupValido('backup-completo');
    b.versionFormato = 99;
    assert.ok(P.validarBackup(b, ['backup-completo']).indexOf('versión') !== -1);
  });

  test('tipo no solicitado -> mensaje con el tipo esperado', () => {
    const b = backupValido('preferencias');
    const msg = P.validarBackup(b, ['backup-completo']);
    assert.ok(msg.indexOf('backup-completo') !== -1);
  });

  test('tipo dentro de los solicitados -> null', () => {
    const b = backupValido('preferencias');
    assert.strictEqual(P.validarBackup(b, ['backup-completo', 'preferencias']), null);
  });
}

console.log('\n== Persistencia: carga en Node (smoke) ==');
{
  const ruta = path.join(__dirname, '..', 'js', 'persistencia.js');
  delete require.cache[ruta];
  let Persistencia;
  test('el modulo carga sin errores en Node', () => { Persistencia = require(ruta); });

  test('expone la API publica', () => {
    assert.strictEqual(typeof Persistencia.guardar, 'function');
    assert.strictEqual(typeof Persistencia.leer, 'function');
    assert.strictEqual(typeof Persistencia.registrarLog, 'function');
    assert.strictEqual(Persistencia.STORES.datos, 'datos');
    assert.strictEqual(Persistencia.STORES.snapshots, 'snapshots');
    assert.strictEqual(Persistencia.STORES.log, 'log');
  });

  test('disponible() es false sin navegador', () => {
    assert.strictEqual(Persistencia.disponible(), false);
  });
}

console.log(
  '\nResultado: ' + pasadas + ' OK, ' + falladas + ' fallos\n'
);
process.exit(falladas ? 1 : 0);
