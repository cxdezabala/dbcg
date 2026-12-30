import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const dirce = JSON.parse(readFileSync(new URL('../data/dirce.json', import.meta.url)));
const geo = JSON.parse(readFileSync(new URL('../data/provinces.json', import.meta.url)));

test('DIRCE: una fila por cada provincia del mapa, con todos los tramos', () => {
  assert.equal(Object.keys(dirce.provincias).length, geo.provinces.length);
  for (const p of geo.provinces) {
    const d = dirce.provincias[p.id];
    assert.ok(d, 'falta ' + p.name);
    for (const k of ['total', 'e10_19', 'e20_49', 'e50_99']) assert.ok(Number.isInteger(d[k]) && d[k] >= 0, p.name + ' ' + k);
    assert.ok(d.e10_19 + d.e20_49 < d.total);
  }
});

test('DIRCE: la suma provincial cuadra con el dato nacional por antigüedad', () => {
  const sum = k => Object.values(dirce.provincias).reduce((n, p) => n + p[k], 0);
  assert.equal(sum('e10_19'), dirce.edadNacional.e10_19.total);
  assert.ok(dirce.edadNacional.e10_19.mas20 < dirce.edadNacional.e10_19.total);
  assert.match(dirce.fecha, /^1 de enero de \d{4}$/);
});
