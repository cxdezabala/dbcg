import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../scoring.js');

const Y = 2026;
const co = (ventas, empleados, anios, extra = {}) => ({ ventas, empleados, fundacion: Y - anios, ...extra });
const score = (c, cfg) => S.scoreCompany(c, cfg || S.DEFAULT_CONFIG, { year: Y });

test('selección por defecto: 20-49 empleados, 7,5-20 M€ (excluyentes), 20+ años', () => {
  assert.equal(score(co(10e6, 30, 25)).eligible, true);
  assert.equal(score(co(7.5e6, 30, 25)).eligible, false, '7,5 M€ exactos no supera el mínimo');
  assert.equal(score(co(20e6, 30, 25)).eligible, false, '20 M€ exactos no queda por debajo del máximo');
  assert.equal(score(co(10e6, 19, 25)).eligible, false, 'de 10 a 19 empleados queda fuera');
  assert.equal(score(co(10e6, 20, 25)).eligible, true);
  assert.equal(score(co(10e6, 49, 25)).eligible, true);
  assert.equal(score(co(10e6, 50, 25)).eligible, false);
  assert.equal(score(co(10e6, 30, 19)).eligible, false);
  assert.equal(score(co(10e6, 30, 20)).eligible, true);
});

test('antigüedad desconocida: entra «por verificar» y no puntúa', () => {
  const r = score({ ventas: 10e6, empleados: 30 });
  assert.equal(r.eligible, true);
  assert.deepEqual(r.pendientes, ['antiguedad']);
  const cfg = S.mergeConfig({ version: 2, criteria: { antiguedad: { permitirDesconocido: false } } });
  assert.equal(score({ ventas: 10e6, empleados: 30 }, cfg).eligible, false);
});

test('ventas: 15 puntos en el mínimo y 35 en el tope', () => {
  const c = S.DEFAULT_CONFIG.criteria.ventas;
  assert.equal(S.criterionPoints(7.5e6, c), 15);
  assert.equal(S.criterionPoints(20e6, c), 35);
  assert.equal(S.criterionPoints(13.75e6, c), 25);
});

test('pesos 25/35/40: sin información pública el máximo es 60; con toda, 100', () => {
  const sin = score(co(19.99e6, 49, 60));
  assert.ok(sin.score > 59.9 && sin.score <= 60, String(sin.score));
  assert.equal(sin.tier, 'B');
  const full = { signals: { senalVenta: true, edadPropietario: 68, anioNombramiento: 1990, organo: 'administrador_unico', segundaGeneracion: false, directivoExterno: false, debilidades: ['digitalización'], noticias: [{ titulo: 'x' }] } };
  const con = score(co(19.99e6, 49, 60, full));
  assert.ok(con.score > 99.9 && con.score <= 100, String(con.score));
  assert.equal(con.tier, 'A');
  const lo = score(co(7.51e6, 20, 20));
  assert.ok(Math.abs(lo.score - 15) < 0.1, 'sólo los 15 puntos base de ventas: ' + lo.score);
});

test('cambiar pesos renormaliza a 100', () => {
  const cfg = S.mergeConfig({ version: 2, criteria: { ventas: { peso: 70 } }, signals: { peso: 0 } });
  const r = score(co(19.99e6, 49, 60), cfg);
  assert.ok(r.score <= 100 && r.score > 99.9);
});

test('configuración del modelo anterior se sustituye por la nueva', () => {
  const cfg = S.mergeConfig({ criteria: { empleados: { min: 12, max: 50, peso: 45 } } });
  assert.equal(cfg.criteria.empleados.min, 20);
  assert.equal(cfg.signals.peso, 40);
});

test('información pública: sucesión, venta, transformación y cambios', () => {
  const c = co(10e6, 30, 30, { signals: { debilidades: ['ERP antiguo'] } });
  const r = score(c);
  assert.deepEqual(r.signals, ['Retos de transformación (procesos, digitalización, modelo)']);
  const sinPeso = score(c, S.mergeConfig({ version: 2, signals: { peso: 0 } }));
  assert.notEqual(sinPeso.score, r.score);
});

test('plan de contacto: email verificado > LinkedIn > teléfono', () => {
  assert.equal(S.contactPlan({ decisionMakers: [{ email: 'a@b.es', emailStatus: 'verificado' }] }).canal, 'email');
  assert.equal(S.contactPlan({ decisionMakers: [{ linkedin: 'x' }, { email: 'a@b.es', emailStatus: 'probable' }] }).canal, 'linkedin');
  assert.equal(S.contactPlan({ decisionMakers: [], telefono: '900' }).canal, 'telefono');
  assert.equal(S.contactPlan({}).canal, 'investigar');
});

test('plantillas: variables desconocidas quedan visibles', () => {
  assert.equal(S.renderTemplate('Hola {{nombre}} de {{empresa}}', { nombre: 'Ana' }), 'Hola Ana de [empresa]');
});

test('sucesión: riesgo alto con hechos verificados', () => {
  const r = S.assessSuccession({ edadPropietario: 67, anioNombramiento: 1992, organo: 'administrador_unico', segundaGeneracion: false, directivoExterno: false, nombramientosUltimos5: 0 }, Y);
  assert.equal(r.estado, 'sin_sucesor');
  assert.equal(r.confianza, 'alta');
  assert.ok(r.riesgo >= 50);
});

test('sucesión: segunda generación en la dirección = relevo en curso', () => {
  const r = S.assessSuccession({ edadPropietario: 67, anioNombramiento: 1992, organo: 'administrador_unico', segundaGeneracion: true }, Y);
  assert.equal(r.estado, 'en_curso');
});

test('sucesión: sin hechos no se afirma nada', () => {
  assert.equal(S.assessSuccession({}, Y).estado, 'desconocido');
  assert.equal(S.assessSuccession({ edadPropietario: 70 }, Y).estado, 'desconocido', 'un solo hecho no basta');
});

test('sucesión: un hecho no verificado no cuenta como riesgo', () => {
  const r = S.assessSuccession({ edadPropietario: 50, anioNombramiento: 2015, segundaGeneracion: null, directivoExterno: null }, Y);
  assert.ok(!r.evidencias.some(e => /Ni segunda generación/.test(e.texto)));
  assert.equal(r.estado, 'riesgo_bajo');
});

test('sucesión: lo confirmado por la empresa manda', () => {
  assert.equal(S.assessSuccession({ edadPropietario: 70, anioNombramiento: 1980, sucesionConfirmada: 'resuelta' }, Y).estado, 'resuelta');
});

test('señales de scoring usan la evaluación de sucesión', () => {
  const cfg = S.DEFAULT_CONFIG;
  const facts = { edadPropietario: 67, anioNombramiento: 1992, organo: 'administrador_unico', segundaGeneracion: false, directivoExterno: false, nombramientosUltimos5: 0 };
  const r = score(co(10e6, 30, 30, { signals: facts }), cfg);
  assert.ok(r.signals.includes('Sucesión sin resolver'));
});
