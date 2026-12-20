import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../scoring.js');

const Y = 2026;
const co = (ventas, empleados, anios, extra = {}) => ({ ventas, empleados, fundacion: Y - anios, ...extra });
const score = (c, cfg) => S.scoreCompany(c, cfg || S.DEFAULT_CONFIG, { year: Y });

test('selección por defecto: >20 años, 7,5-20 M€ (excluyentes), 12-50 empleados', () => {
  assert.equal(score(co(10e6, 30, 25)).eligible, true);
  assert.equal(score(co(7.5e6, 30, 25)).eligible, false, '7,5 M€ exactos no supera el mínimo');
  assert.equal(score(co(20e6, 30, 25)).eligible, false, '20 M€ exactos no queda por debajo del máximo');
  assert.equal(score(co(10e6, 11, 25)).eligible, false);
  assert.equal(score(co(10e6, 51, 25)).eligible, false);
  assert.equal(score(co(10e6, 30, 19)).eligible, false);
  assert.equal(score(co(10e6, 30, 20)).eligible, true);
});

test('ventas: 15 puntos en el mínimo y 35 en el tope', () => {
  const c = S.DEFAULT_CONFIG.criteria.ventas;
  assert.equal(S.criterionPoints(7.5e6, c), 15);
  assert.equal(S.criterionPoints(20e6, c), 35);
  assert.equal(S.criterionPoints(13.75e6, c), 25);
});

test('pesos 35/20/45 suman 100 y el máximo es 100', () => {
  const r = score(co(19.99e6, 50, 60));
  assert.ok(r.score > 99.9 && r.score <= 100);
  assert.equal(r.tier, 'A');
  const lo = score(co(7.51e6, 12, 20));
  assert.ok(Math.abs(lo.score - 15) < 0.1, 'sólo los 15 puntos base de ventas: ' + lo.score);
});

test('cambiar pesos renormaliza a 100', () => {
  const cfg = S.mergeConfig({ criteria: { ventas: { peso: 70 } } });
  const r = score(co(19.99e6, 50, 60), cfg);
  assert.ok(r.score <= 100 && r.score > 99.9);
});

test('señales suman sólo si tienen peso', () => {
  const c = co(10e6, 30, 30, { signals: { edadPropietario: 66, familiar: true } });
  const base = score(c).score;
  const cfg = S.mergeConfig({ signals: { peso: 20 } });
  assert.notEqual(score(c, cfg).score, base);
  assert.equal(score(c).signals.length, 2);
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
  const cfg = S.mergeConfig({ signals: { peso: 20 } });
  const facts = { edadPropietario: 67, anioNombramiento: 1992, organo: 'administrador_unico', segundaGeneracion: false, directivoExterno: false, nombramientosUltimos5: 0 };
  const r = score(co(10e6, 30, 30, { signals: facts }), cfg);
  assert.ok(r.signals.includes('Sin sucesión identificada'));
});
