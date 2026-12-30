import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const SRC = require('../sources.js');
const S = require('../scoring.js');

test('normName ignora forma jurídica, tildes y puntuación', () => {
  assert.equal(SRC.normName('Talleres Pérez, S.L.'), SRC.normName('TALLERES PEREZ SL'));
  assert.equal(SRC.normName('Conservas Ríos S.A.U.'), 'conservas rios');
  assert.equal(SRC.normName('Hijos de García Sociedad Limitada'), 'hijos de garcia');
});

test('deduplicación por CIF y por nombre', () => {
  const idx = SRC.buildIndex([[{ id: 'a', name: 'Metalúrgica Norte S.L.', cif: 'B12345674' }]]);
  assert.equal(SRC.isKnown(idx, { name: 'Otra razón', cif: 'b-12345674' }), true, 'mismo CIF');
  assert.equal(SRC.isKnown(idx, { name: 'METALURGICA NORTE SL' }), true, 'mismo nombre normalizado');
  assert.equal(SRC.isKnown(idx, { name: 'Metalúrgica Sur S.L.' }), false);
});

test('clasificación de candidatas con los criterios vigentes', () => {
  const cfg = S.DEFAULT_CONFIG;
  assert.equal(SRC.classify({ ventas: 12e6, empleados: 30, fundacion: 1990 }, cfg, 2026).estado, 'apta');
  assert.equal(SRC.classify({ ventas: 12e6, empleados: null, fundacion: 1990 }, cfg, 2026).estado, 'incompleta');
  assert.equal(SRC.classify({ ventas: 25e6, empleados: null, fundacion: 1990 }, cfg, 2026).estado, 'fuera', 'un criterio fuera basta');
  assert.equal(SRC.classify({ ventas: 12e6, empleados: 30, fundacion: 2010 }, cfg, 2026).estado, 'fuera');
  const r = SRC.classify({ ventas: 7.5e6, empleados: 12, fundacion: 2006 }, cfg, 2026);
  assert.deepEqual(r.criterios, { ventas: 'fuera', empleados: 'ok', antiguedad: 'ok' }, '7,5 M€ exactos no supera el mínimo; 20 años sí');
});

test('plan de cosecha: sólo familias activas y consultas con el segmento', () => {
  const motor = SRC.mergeMotor({ fuentes: { contratacion: false, prensa: false } });
  const seg = { id: 's1', sectorNombre: 'Agroalimentario', provinciaNombre: 'Navarra', ccaa: 'Navarra' };
  const plan = SRC.harvestPlan(seg, motor, [{ nombre: 'Directorio socios X', url: 'https://x.es/socios', tipo: 'asociaciones', segmento: 's1' }, { nombre: 'Otra', url: 'https://y.es', segmento: 's2' }], 2026);
  const ids = plan.familias.map(f => f.id);
  assert.ok(ids.includes('asociaciones') && ids.includes('camaras') && ids.includes('transmision'));
  assert.ok(!ids.includes('prensa') && !ids.includes('contratacion') && !ids.includes('registro'));
  assert.ok(plan.familias[0].consultas.every(q => !/\{/.test(q)), 'sin variables sin sustituir');
  assert.ok(plan.familias[0].consultas.some(q => q.includes('Agroalimentario') && q.includes('Navarra')));
  assert.deepEqual(plan.fuentesConocidas.map(f => f.url), ['https://x.es/socios'], 'sólo fuentes del segmento');
});

test('calendario: segmentos vencidos y empresas a vigilar', () => {
  const now = Date.parse('2026-12-20T09:00:00Z');
  const motor = SRC.mergeMotor({ segmentos: [{ id: 'a', frecuenciaDias: 30 }, { id: 'b', frecuenciaDias: 30 }, { id: 'c', activo: false }], vigilanciaDias: 30 });
  const due = SRC.dueSegments(motor, { segmentos: { a: { ultima: '2026-12-10T00:00:00Z' }, b: { ultima: '2026-10-01T00:00:00Z' } } }, now);
  assert.deepEqual(due.map(s => s.id), ['b']);
  const w = SRC.dueForWatch([
    { id: '1', vigiladoEn: '2026-12-01T00:00:00Z' },
    { id: '2' },
    { id: '3', research: { investigadoEn: '2026-06-01T00:00:00Z' } },
    { id: '4', pipeline: { stage: 'descartada' } }
  ], motor, now);
  assert.deepEqual(w.map(c => c.id), ['2', '3'], 'nunca revisadas primero; descartadas fuera');
});

test('fusión servidor/cliente: no se pierden eventos ni hechos más recientes', () => {
  const stored = { id: 'x', eventos: [{ id: 'e1', fecha: '2026-11-02', titulo: 'Cese' }], vigiladoEn: '2026-12-01', signals: { anioNombramiento: 2026 }, signalsAt: '2026-12-01' };
  const incoming = { id: 'x', name: 'X', eventos: [], signals: { anioNombramiento: 1995 }, signalsAt: '2026-11-01', notas: 'nueva nota' };
  const m = SRC.mergeCompany(stored, incoming);
  assert.equal(m.eventos.length, 1);
  assert.equal(m.vigiladoEn, '2026-12-01');
  assert.equal(m.notas, 'nueva nota');
  assert.equal(m.signals.anioNombramiento, 2026, 'hechos del servidor más recientes');
  const m2 = SRC.mergeCompany(stored, { ...incoming, signals: { anioNombramiento: 2020 }, signalsAt: '2026-12-15' });
  assert.equal(m2.signals.anioNombramiento, 2020, 'edición del usuario posterior');
});

test('candidata aceptada conserva procedencia y verificación como fuentes', () => {
  const c = SRC.candidateToCompany({ id: 'mt-b1', nombre: 'Y S.L.', ventas: 9e6, empleados: 20, fundacion: 1988, provincia: 'Navarra',
    origenes: [{ tipo: 'asociaciones', fuente: 'Asociación X', url: 'https://x.es/socios', contexto: 'Socio' }],
    verificacion: { ventas: { valor: 9e6, anio: 2024, url: 'https://r.es/y' } } }, 'agro', '31');
  assert.equal(c.provincia, '31'); assert.equal(c.sector, 'agro');
  assert.equal(c.fuentes.length, 2);
  assert.ok(c.fuentes.some(f => f.url === 'https://r.es/y'));
});

test('plan automático: todas las provincias por tamaño de mercado y, en las mayores, por sector', async () => {
  const { readFileSync } = await import('node:fs');
  const dirce = JSON.parse(readFileSync(new URL('../data/dirce.json', import.meta.url)));
  const geo = JSON.parse(readFileSync(new URL('../data/provinces.json', import.meta.url)));
  const C = require('../catalog.js');
  const plan = SRC.autoPlan(dirce, geo.provinces, C.SECTORS, SRC.mergeMotor(null));
  const fase1 = plan.filter(u => u.fase === 1);
  assert.equal(fase1.length, geo.provinces.length, 'una búsqueda por provincia');
  assert.equal(fase1[0].provinciaNombre, 'Madrid', 'empieza por el mayor universo');
  for (let i = 1; i < fase1.length; i++) assert.ok(fase1[i - 1].universo >= fase1[i].universo);
  const fase2 = plan.filter(u => u.fase === 2);
  assert.ok(fase2.length > 0 && fase2.every(u => u.universo >= 1000 && u.sectorId));
  for (let i = 1; i < fase2.length; i++) assert.ok(fase2[i - 1].universoSector >= fase2[i].universoSector, 'fase 2 ordenada por tamaño del sector');
  assert.ok(fase2.every(u => u.universoSector > 0));
  assert.equal(new Set(plan.map(u => u.id)).size, plan.length, 'ids únicos');
  const due = SRC.dueSegments(plan, { segmentos: { [plan[0].id]: { ultima: new Date().toISOString() } } });
  assert.equal(due[0].id, plan[1].id, 'lo hecho recientemente no se repite; sigue el orden del plan');
  const pr = SRC.planProgress(plan, { segmentos: { [plan[0].id]: { ultima: '2026-12-01', nuevas: 4 } } });
  assert.equal(pr.hechas, 1); assert.equal(pr.porProvincia['28'].nuevas, 4);
});
