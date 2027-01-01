// Pruebas de integración sobre Postgres real, llamando a la función de Vercel.
// La IA y Vercel KV se SIMULAN aquí: esto no valida la calidad de la IA real.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), url = process.env.DATABASE_URL || '';
const local = /@?(localhost|127\.0\.0\.1)[:/]/.test(url) && /test/.test(url);
const skip = local ? false : 'Necesita DATABASE_URL de una base local cuyo nombre contenga «test» (la prueba la borra)';
Object.assign(process.env, { TELOS_SESSION_SECRET: 'secreto-de-prueba', ARGOS2_USERS: 'yo@prueba.es' });
delete process.env.OPENAI_API_KEY; delete process.env.KV_REST_API_URL; delete process.env.KV_URL;
const { sign } = require('../../api/_lib/session.js'), db = require('../../api/_lib/argos2/db.js'), ai = require('../../api/_lib/argos2/ai.js'), v1 = require('../../api/_lib/argos2/v1-import.js'), fn = require('../../api/argos.js');
const cookie = email => 'telos_session=' + sign({ email, exp: Date.now() + 1e6 });

async function call(method, action, data = {}, { email = 'yo@prueba.es', origin = 'https://argos.test' } = {}) {
  const out = { status: 200 };
  const res = { setHeader() {}, status(c) { out.status = c; return res; }, json(b) { out.body = JSON.parse(JSON.stringify(b)); return res; } };
  const headers = { host: 'argos.test', 'content-type': 'application/json', ...(origin ? { origin } : {}), ...(email ? { cookie: cookie(email) } : {}) };
  await fn({ method, headers, query: { v: '2', ...(method === 'GET' ? { action, ...data } : {}) }, body: method === 'POST' ? { action, ...data } : undefined }, res);
  return out;
}
const get = async (a, d) => { const r = await call('GET', a, d); assert.equal(r.status, 200, a + ': ' + JSON.stringify(r.body)); return r.body; };
const post = async (a, d) => { const r = await call('POST', a, d); assert.equal(r.status, 200, a + ': ' + JSON.stringify(r.body)); return r.body; };
const brief = { nombre: 'Prueba A', producto: 'Producto', propuestaValor: 'Valor', problemas: 'Problema', clienteIdeal: 'Fabricantes', mercados: 'Portugal', senales: 'Nueva planta', stakeholders: 'CEO' };
let A, B;

before(async () => { if (skip) return; await db.migrate().catch(() => {}); while (await db.rollback().catch(() => null)); });
after(() => db.close());

test('sin base preparada se explica, y prepararla dos veces es inocuo', { skip }, async () => {
  assert.equal((await call('GET', 'home')).status, 503);
  const todas = (await get('status')).pendientes; assert.equal(todas[0], '001_inicial');
  assert.equal((await post('db-migrate')).aplicadas.length, todas.length); assert.equal((await post('db-migrate')).aplicadas.length, 0);
});
test('acceso: sin sesión 401, usuario ajeno 403, otro origen 403; sin lista, cualquier usuario del Advisor', { skip }, async () => {
  for (const a of ['home', 'pipeline', 'export', 'v1-backup']) assert.equal((await call('GET', a, {}, { email: null })).status, 401);
  assert.equal((await call('POST', 'pipeline-create', { name: 'X' }, { email: null })).status, 401);
  assert.equal((await call('GET', 'home', {}, { email: 'otro@prueba.es' })).status, 403);
  assert.equal((await call('POST', 'pipeline-create', { name: 'X' }, { origin: 'https://malo.test' })).status, 403);
  assert.equal((await call('POST', 'pipeline-create', { name: 'X' }, { origin: null })).status, 403);
  assert.deepEqual((await call('GET', 'status', {}, { email: null })).body.authed, false);
  process.env.ARGOS2_USERS = ''; assert.equal((await call('GET', 'home', {}, { email: 'otro@prueba.es' })).status, 200); assert.equal((await call('GET', 'home', {}, { email: null })).status, 401); assert.equal((await call('POST', 'pipeline-create', { name: 'X' }, { origin: 'https://malo.test' })).status, 403); process.env.ARGOS2_USERS = 'yo@prueba.es';
  assert.equal((await call('GET', '__proto__')).status, 404); assert.equal((await call('POST', 'constructor')).status, 404);
});
test('crear, editar, pausar y archivar pipelines', { skip }, async () => {
  A = (await post('pipeline-create', { name: 'Prueba A' })).id; B = (await post('pipeline-create', { name: 'Prueba B' })).id;
  assert.equal((await call('POST', 'pipeline-create', { name: 'prueba a' })).status, 409);
  assert.equal((await call('POST', 'pipeline-create', { name: '  ' })).status, 400);
  assert.equal((await call('POST', 'pipeline-update', { pipelineId: A, status: 'activo' })).status, 409, 'no se activa sin misión aprobada');
  await post('pipeline-update', { pipelineId: B, description: 'Otra', color: '#112233', stages: [{ id: 'contacto', label: 'Conectados', visible: false }, { id: 'inventada', label: 'x' }] });
  const b = (await get('pipeline', { id: B })).pipeline; assert.equal(b.color, '#112233'); assert.equal(b.stages.length, 13); assert.equal(b.stages.find(s => s.id === 'contacto').label, 'Conectados');
  assert.equal((await call('POST', 'pipeline-update', { pipelineId: B, color: 'red;}' })).status, 400);
  assert.equal((await call('GET', 'pipeline', { id: "x' or 1=1" })).status, 400);
});
test('el borrador detecta ediciones simultáneas', { skip }, async () => {
  const { rev } = await get('pipeline', { id: A });
  await post('brief-save', { pipelineId: A, rev, brief });
  assert.equal((await call('POST', 'brief-save', { pipelineId: A, rev, brief: { ...brief, producto: 'pisado' } })).status, 409);
  assert.equal((await get('pipeline', { id: A })).brief.producto, 'Producto');
});
test('misión: se genera, se edita como versión nueva y solo el usuario la aprueba', { skip }, async () => {
  assert.equal((await call('POST', 'mission-generate', { pipelineId: B, sinIA: true })).status, 422);
  assert.equal((await call('POST', 'mission-generate', { pipelineId: A })).status, 503, 'sin clave no se simula la IA');
  const v = await post('mission-generate', { pipelineId: A, sinIA: true }); assert.equal(v.origin, 'reglas'); assert.equal(v.approved_at, null);
  const mala = await post('mission-save', { pipelineId: A, mission: { ...v.mission, scoring: { ...v.mission.scoring, encaje: 90 } } });
  assert.equal((await call('POST', 'mission-approve', { pipelineId: A, versionId: mala.id })).status, 422);
  assert.equal((await call('POST', 'mission-approve', { pipelineId: B, versionId: v.id })).status, 404, 'versión de otro pipeline');
  await post('mission-approve', { pipelineId: A, versionId: v.id });
  const p = await get('pipeline', { id: A }); assert.equal(p.active.version, 1); assert.equal(p.versions.length, 2); assert.equal(p.pipeline.status, 'activo');
  await assert.rejects(db.tx(q => q("update pipeline_mission_versions set mission='{}' where id=$1", [v.id])), /inmutable/);
});
test('IA (simulada): normaliza, anota consumo aunque falle y respeta el presupuesto', { skip }, async () => {
  let resp = { data: { ...(await get('pipeline', { id: A })).latest.mission, scoring: { encaje: 1 } }, usage: { input: 100, output: 50 }, model: 'simulado' };
  ai.use({ configured: () => true, structured: async () => resp });
  const v = await post('mission-generate', { pipelineId: A }); assert.equal(v.origin, 'ia'); assert.equal(v.mission.scoring.encaje, 25, 'pesos que no suman 100 se descartan');
  resp = { error: 'La IA no devolvió una respuesta válida', usage: { input: 10, output: 0 }, model: 'simulado' };
  assert.equal((await call('POST', 'assist-suggest', { pipelineId: A })).status, 502);
  const u = (await get('pipeline', { id: A })).usage[0]; assert.equal(u.calls, 2); assert.equal(u.input_tokens, 110);
  await db.tx(q => q('update usage_metrics set input_tokens=99999999 where pipeline_id=$1', [A]));
  assert.equal((await call('POST', 'assist-suggest', { pipelineId: A })).status, 429); ai.use(null);
});
test('aislamiento: la base rechaza cruces y ninguna lectura mezcla pipelines', { skip }, async () => {
  const [a] = await db.tx(q => q("insert into accounts (pipeline_id,name,name_key) values ($1,'Solo de A','solo de a') returning id", [A]));
  await assert.rejects(db.tx(q => q('insert into opportunities (pipeline_id, account_id) values ($1,$2)', [B, a.id])), e => e.code === '23503');
  await assert.rejects(db.tx(q => q("insert into stakeholders (pipeline_id, account_id, name) values ($1,$2,'x')", [B, a.id])), e => e.code === '23503');
  const [o] = await db.tx(q => q("insert into opportunities (pipeline_id, account_id, stage, priority, score) values ($1,$2,'cualificada','prioritaria',80) returning id", [A, a.id]));
  await assert.rejects(db.tx(q => q("insert into relationship_interactions (pipeline_id, opportunity_id, kind, created_by) values ($1,$2,'nota','x')", [B, o.id])), e => e.code === '23503');
  assert.equal((await get('opportunities', { id: A })).oportunidades.length, 1); assert.equal((await get('opportunities', { id: B })).oportunidades.length, 0);
  assert.equal((await get('accounts', { id: B })).total, 0);
  const h = await get('home'); assert.equal(h.pipelines.find(p => p.id === B).counts.total, 0); assert.equal(h.prioritarias[0].pipelineId, A);
  await db.tx(q => q("insert into accounts (pipeline_id,name,name_key) values ($1,'Solo de A','solo de a')", [B]));
});
test('un dato verificado exige fuente consultada, y el registro no admite undefined ni cambios', { skip }, async () => {
  const [a] = await db.tx(q => q('select id from accounts where pipeline_id=$1 limit 1', [A]));
  await assert.rejects(db.tx(q => q("insert into evidence_sources (pipeline_id, account_id, claim, kind, url, trace) values ($1,$2,'c','verificado','https://a.es','dominio')", [A, a.id])), e => e.code === '23514');
  await assert.rejects(db.tx(q => q("insert into audit_logs (actor, action, summary) values ('x','x','undefined empresas')")), e => e.code === '23514');
  await assert.rejects(db.tx(q => q('delete from audit_logs')), /inmutable/);
});
test('copiar una configuración no arrastra cuentas ni aprobaciones', { skip }, async () => {
  const { pipelines: [c] } = await post('pipeline-duplicate', { pipelineId: A, name: 'Copia de A' }), p = await get('pipeline', { id: c.id });
  assert.equal(p.cuentas.total, 0); assert.equal(p.active, null); assert.equal(p.latest.origin, 'importada'); assert.equal(p.pipeline.status, 'borrador');
  assert.equal((await call('POST', 'config-import', { config: { hola: 1 } })).status, 400);
  await post('pipeline-update', { pipelineId: c.id, status: 'archivado' });
});
test('bajas de contacto: formatos equivalentes, una sola vez', { skip }, async () => {
  await post('exclusion-add', { kind: 'email', value: 'Ana@Uno.es' }); await post('exclusion-add', { kind: 'email', value: 'ana@uno.es ' });
  await post('exclusion-add', { kind: 'perfil', value: 'https://es.linkedin.com/in/ana/?x=1' });
  assert.equal((await call('POST', 'exclusion-add', { kind: 'perfil', value: 'https://malo.es/in/ana' })).status, 400);
  assert.deepEqual((await get('exclusions')).exclusiones.map(e => e.value_key).sort(), ['ana@uno.es', 'linkedin.com/in/ana']);
});
test('migración v1 (KV simulado): copia, idempotencia, solo lectura y reversión', { skip }, async () => {
  const now = new Date().toISOString(), companies = {};
  for (let i = 0; i < 120; i++) companies['c' + i] = { id: 'c' + i, name: 'Empresa ' + i, web: i === 7 ? 'https://empresa6.es' : `empresa${i}.es`, ventas: 1e7, empleados: 30 };
  Object.assign(companies.c1, { pipeline: { stage: 'reunion' }, notas: [{ at: now, txt: 'Llamar\u0000 en enero' }], decisionMakers: [{ nombre: 'Ana', cargo: 'CEO', linkedin: 'javascript:alert(1)', fuente: 'IA · https://empresa1.es/equipo' }], research: { investigadoEn: now, resumen: 'r' } });
  Object.assign(companies.c2, { pipeline: { stage: 'descartada' } }); companies.c3.name = '';
  companies.c9.web = 'empresa8.es'; companies.c9.pipeline = { stage: 'propuesta' }; // duplicada, pero con relación
  const kv = { 'argos:companies': companies, 'argos:enrollments': { c4: { companyId: 'c4', steps: [{ canal: 'email', status: 'enviado', sentAt: now, asunto: 'Hola' }] } }, 'argos:suppressed': ['BAJA@v1.es'] };
  const before = JSON.stringify(kv); let falla = false;
  const read = async k => { if (falla) throw new Error('timeout'); return kv[k] ?? null; };
  v1.useKv({ hgetall: read, get: read });
  assert.deepEqual(await get('v1-preview'), { empresas: 120, conRelacion: 3, descartadas: 1, investigadas: 1, bajas: 1 });
  const p1 = await get('v1-backup', { part: 'empresas' }); assert.equal(p1.datos.length, 100); assert.equal((await get('v1-backup', { part: 'empresas', offset: p1.siguiente })).siguiente, null);
  falla = true; assert.equal((await call('GET', 'v1-preview')).status, 500, 'un fallo de lectura no parece «0 empresas»'); falla = false;
  const { batchId } = await post('v1-start', { pipelineId: B });
  await post('v1-step', { pipelineId: B, batchId, offset: 0 }); await post('v1-step', { pipelineId: B, batchId, offset: 0 });
  const fin = await post('v1-step', { pipelineId: B, batchId, offset: 100 }); assert.equal(fin.siguiente, null);
  assert.deepEqual([fin.stats.cuentas, fin.stats.oportunidades, fin.stats.duplicadas.length, fin.stats.sinNombre.length], [118, 3, 1, 1]);
  assert.equal(JSON.stringify(kv), before, 'KV intacto');
  const opps = (await get('opportunities', { id: B })).oportunidades, c1 = opps.find(o => o.nombre === 'Empresa 1'); assert.equal(c1.etapa, 'reunion'); assert.equal(c1.stakeholders[0].verificado, false);
  assert.equal((await db.tx(q => q("select profile_url from stakeholders where name='Ana'")))[0].profile_url, null);
  assert.equal((await get('home')).pipelines.find(p => p.id === B).counts.nuevas, 0, 'lo heredado no cuenta como nuevo');
  assert.equal((await get('opportunities', { id: A })).oportunidades.length, 1, 'el otro pipeline no cambia');
  assert.equal((await post('v1-revert', { pipelineId: B, batchId })).retiradas, 118); assert.equal((await get('accounts', { id: B })).total, 1);
  assert.ok((await get('exclusions')).exclusiones.some(e => e.value_key === 'baja@v1.es'), 'las bajas se conservan'); v1.useKv(null);
});
test('Argos original sigue respondiendo por su ruta', async () => {
  const out = {}; const res = { setHeader() {}, status(c) { out.c = c; return res; }, json(b) { out.b = b; return res; } };
  await fn({ method: 'GET', headers: {}, query: { action: 'status' } }, res); assert.deepEqual(out, { c: 200, b: { authed: false, email: null, connectors: null } });
  await fn({ method: 'GET', headers: {}, query: { action: 'data' } }, res); assert.equal(out.c, 401);
});
