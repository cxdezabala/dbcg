import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const SRC = require('../sources.js');
const X = require('../xlsx.js');
const S = require('../scoring.js');

const HEAD = ['cepyme500_url', 'empresa', 'pagina_web', 'descripcion_limpia', 'actualizacion_anio', 'empleados', 'ventas_eur', 'sector', 'ubicacion', 'cif'];
const prov = n => ({ madrid: '28', vizcaya: '48' })[String(n).toLowerCase()] || '';

test('importación: columnas CEPYME, sector con provincia pegada, web y fundación', () => {
  const rows = [HEAD,
    ['https://www.cepyme500.com/empresa/x', 'TALLERES X', 'talleresx.com', 'Empresa familiar fundada en 1972, fabrica piezas.', 2023, 35, 12500000, 'INDUSTRIA MANUFACTURERA', 'Madrid', 'B12345678'],
    ['https://www.cepyme500.com/empresa/y', 'Y SL', 'Texto que no es una web B98', 'Más de 45 años de experiencia en logística.', 2022, 25, 9000000, 'INDUSTRIA MANUFACTURERAVizcaya', null, 'B87654321'],
    ['https://www.cepyme500.com/empresa/x2', 'TALLERES X', '', '', 2023, 35, 12500000, 'INDUSTRIA MANUFACTURERA', 'Madrid', 'B12345678'],
    ['', null, '', '', null, null, null, null, null, null]];
  const r = SRC.importRows(rows, { provinceIdOf: prov, fuente: 'CEPYME 500' });
  assert.equal(r.stats.importables, 2);
  assert.equal(r.stats.duplicadas, 1);
  const [a, b] = r.companies;
  assert.equal(a.id, 'imp-B12345678');
  assert.equal(a.sector, 'industria');
  assert.equal(a.provincia, '28');
  assert.equal(a.fundacion, 1972);
  assert.equal(a.web, 'talleresx.com');
  assert.equal(a.fuentes[0].url, 'https://www.cepyme500.com/empresa/x');
  assert.equal(b.provincia, '48', 'provincia recuperada del campo sector');
  assert.equal(b.web, '', 'texto que no es un dominio se descarta');
  assert.equal(b.fundacion, 1977, '«más de 45 años» en 2022');
  assert.equal(S.scoreCompany(a, S.DEFAULT_CONFIG, { year: 2026 }).eligible, true);
});

test('importación: cifras en formato español y sin columna de nombre', () => {
  const r = SRC.importRows([['Razón social', 'Ventas', 'Nº empleados'], ['Acme', '12.345.678,50 €', '30']]);
  assert.equal(r.companies[0].ventas, 12345678.5);
  assert.equal(r.companies[0].empleados, 30);
  assert.throws(() => SRC.importRows([['foo', 'bar'], ['1', '2']]), /nombre de la empresa/);
});

test('CSV con punto y coma y comillas', () => {
  const rows = X.readCsv('empresa;ventas\n"Acme; S.L.";"1.000"\r\nBeta;2\n');
  assert.deepEqual(rows, [['empresa', 'ventas'], ['Acme; S.L.', '1.000'], ['Beta', '2']]);
});

test('la investigación actualiza los datos, guarda el origen y descarta si ya no cumple', async () => {
  const { createRequire } = await import('node:module');
  const req = createRequire(import.meta.url);
  const SRC = req('../sources.js'), S = req('../scoring.js');
  const c = { id: 'imp-B99117996', name: 'BORMAN', cif: 'B99117996', ventas: 19584649, ventasAnio: 2020, empleados: 46, fundacion: 2006, fuentes: [{ tipo: 'CEPYME 500' }], pipeline: { stage: 'identificada' } };
  const r = { datos: { ventas: 37630000, ventasAnio: 2024, empleados: 60, cif: 'B-99117996 / B99117996' }, sucesion: {}, decisores: [], fuentes: [] };
  const p = SRC.applyResearch(c, r, { scoring: S, config: S.DEFAULT_CONFIG });
  assert.equal(p.ventas, 37630000); assert.equal(p.ventasAnio, 2024); assert.equal(p.cif, undefined);
  assert.deepEqual(p.datosOrigen, { ventas: 19584649, ventasAnio: 2020, empleados: 46, fundacion: 2006, fuente: 'CEPYME 500' });
  assert.equal(p.pipeline.stage, 'descartada'); assert.match(p.motivoDescarte, /Empleados|Ventas/);
  assert.equal(p.cambiosInvestigacion.length, 2);
  // Un dato más antiguo que el que ya hay no lo sustituye.
  const q = SRC.applyResearch({ ...c, ventasAnio: 2023 }, { datos: { ventas: 5e6, ventasAnio: 2019 } }, { scoring: S, config: S.DEFAULT_CONFIG });
  assert.equal(q.ventas, undefined); assert.equal(q.pipeline.stage, 'investigada'); assert.equal(q.motivoDescarte, null);
});
