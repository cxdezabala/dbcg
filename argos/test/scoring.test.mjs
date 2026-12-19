import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../scoring.js');
const C = require('../catalog.js');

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
  const c = co(10e6, 30, 30, { signals: { sucesion: 'sin_sucesor', edadPropietario: 66 } });
  const base = score(c).score;
  const cfg = S.mergeConfig({ signals: { peso: 20 } });
  assert.notEqual(score(c, cfg).score, base);
  assert.deepEqual(score(c).signals.length, 2);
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

test('demo determinista y marcado como demo', () => {
  const a = C.generateDemo(['28', '08'], 50), b = C.generateDemo(['28', '08'], 50);
  assert.deepEqual(a.map(x => x.name), b.map(x => x.name));
  assert.ok(a.every(x => x.demo && x.web.endsWith('.example')));
});
