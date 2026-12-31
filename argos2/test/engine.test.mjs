// Motor de investigación sobre Postgres real. La IA se SIMULA: esto prueba la cola,
// la veracidad y los límites, no la calidad de lo que encuentre la IA real.
import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
// Base propia (sufijo «b») para poder ejecutarse a la vez que api.test.mjs.
const url = (process.env.DATABASE_URL || '').replace(/(test\w*)$/, '$1b');
const skip = /@?(localhost|127\.0\.0\.1)[:/]/.test(url) && /testb$/.test(url) ? false : 'Necesita dos bases locales de prueba: «…test» y «…testb»';
if (!skip) process.env.DATABASE_URL = url;
const db = require('../../api/_lib/argos2/db.js'), ai = require('../../api/_lib/argos2/ai.js'), S = require('../../api/_lib/argos2/service.js'), E = require('../../api/_lib/argos2/engine.js'), prompts = require('../../api/_lib/argos2/prompts.js'), core = require('../core.js');
const q = (sql, p) => db.tx(x => x(sql, p)), me = 'yo@prueba.es';
const err = (status, message = 'x') => Object.assign(new Error(message), { status });

// --- IA simulada: responde según el tipo de trabajo y una página «consultada» ---
let W; // mundo simulado
const kindOf = a => Object.keys(prompts).find(k => prompts[k].schema === a.schema);
const SRC = 'https://prensa.es/planta';
const org = (n, x = {}) => ({ nombre: n, web: n.toLowerCase().replace(/\W/g, '') + '.es', pais: 'España', ubicacion: 'Bilbao', sector: 'Metal', encaje: 4, motivo: 'm', senal: { hecho: 'Abre planta', fecha: '2026-11', url: SRC }, ...x });
const lvl = n => ({ nivel: n, motivo: 'motivo' });
const study = (x = {}) => ({ identificada: true, organizacion: { web: '', pais: 'España', ubicacion: '', sector: '', empleados: { valor: 120, url: SRC }, ventasEur: { valor: 5e6, url: 'https://inventada.es/x' } },
  evidencias: ['encaje', 'necesidad', 'momento'].map((d, i) => ({ dato: 'Dato ' + d, tipo: 'verificado', dimension: d, url: i ? SRC : 'https://otro.es/a', titulo: 't', fecha: '2026-11' })),
  criterios: [{ id: 'req1', estado: 'cumple', motivo: 'ok', url: SRC }, { id: 'exc1', estado: 'cumple', motivo: 'no lo es', url: '' }], dimensiones: { encaje: lvl(5), necesidad: lvl(4), momento: lvl(4), potencial: lvl(null) }, hipotesisNecesidad: 'h', porQueAhora: 'Abre planta en noviembre', solucion: 's', dudas: ['d'], ...x });
const people = [{ nombre: 'Ana Ruiz', cargo: 'CEO', rol: 'comprador_economico', vigente: 'si', fuenteUrl: SRC, queDiceLaFuente: 'es CEO', perfilUrl: 'https://linkedin.com/in/inventado' }, { nombre: 'Luis Gil', cargo: 'COO', rol: 'decisor_funcional', vigente: 'si', fuenteUrl: 'https://nadie.es/y', queDiceLaFuente: '', perfilUrl: '' }, { nombre: 'Eva Sanz', cargo: 'CFO', rol: 'influenciador', vigente: 'no', fuenteUrl: SRC, queDiceLaFuente: '', perfilUrl: '' }];
const provider = {
  configured: () => true,
  async launch(a) { const kind = kindOf(a); const i = W.launched.push({ kind, input: a.input, maxCalls: a.maxCalls }), ref = 'r' + i; if (W.onLaunch) await W.onLaunch(kind, i); W.jobs[ref] = { kind, input: a.input }; return { ref }; },
  async collect(ref) {
    const j = W.jobs[ref]; if (W.onCollect) { const r = await W.onCollect(j, ref); if (r) return r; }
    const data = { discovery: { organizaciones: W.orgs }, research: W.study(j.input), stakeholders: { personas: people } }[j.kind];
    return { state: 'hecho', data, searches: 3, usage: { input: 100, output: 50 }, consulted: W.consulted, model: 'simulado' };
  },
  async cancel(ref) { W.cancelled.push(ref); }, async remove(ref) { W.removed.push(ref); }
};
beforeEach(() => { W = { launched: [], jobs: {}, cancelled: [], removed: [], orgs: ['Alfa', 'Beta', 'Gamma'].map(n => org(n)), study: () => study(), consulted: [SRC, 'https://otro.es/a'] }; });

const mission = (x = {}) => ({ ...core.missionFromBrief({ clienteIdeal: 'Fabricantes', mercados: 'España', senales: 'Planta', stakeholders: 'CEO', requisitos: 'Fabrica', exclusiones: 'Pública', oportunidadesPorCiclo: 2 }), ...x });
let n = 0;
async function pipe(m = mission()) { const { id } = await S.createPipeline(me, { name: 'Motor ' + ++n }); const v = await S.saveMission(me, { pipelineId: id, mission: m }); await S.approveMission(me, { pipelineId: id, versionId: v.id }); return id; }
const start = (pid, key = 'k' + ++n) => E.start(me, { pipelineId: pid, key });
const soon = () => q("update research_jobs set locked_until = case when provider_ref is not null then null else locked_until end, run_after = now() where status in ('lanzado','reintento','pendiente')");
async function drain(pid, max = 25) { for (let i = 0; i < max; i++) { await soon(); await E.tick(); const r = (await E.runs(pid)).ejecuciones[0]; if (r.status !== 'en_curso') return r; } throw new Error('no termina'); }

before(async () => { if (skip) return; await db.migrate().catch(() => {}); while (await db.rollback().catch(() => null)); await db.migrate(); ai.use(provider); });
after(() => db.close());

test('las migraciones se deshacen y se rehacen', { skip }, async () => { assert.equal(await db.rollback(), '002_motor'); assert.deepEqual(await db.migrate(), ['002_motor']); });

test('recorrido completo: descubre, investiga, puntúa y localiza decisores', { skip }, async () => {
  const pid = await pipe(), r = (await start(pid), await drain(pid));
  assert.equal(r.status, 'completada'); assert.equal(r.summary.investigadas, 3); assert.equal(r.summary.relevantes, 3);
  assert.deepEqual(W.launched.map(l => l.kind).sort(), ['discovery', 'research', 'research', 'research', 'stakeholders', 'stakeholders'], 'decisores limitados al objetivo (2)');
  assert.equal(W.removed.length, 6, 'no queda copia en OpenAI'); assert.equal(W.launched[0].maxCalls, core.JOB_COST.discovery.busquedas);
  const { oportunidades: o } = await S.listOpportunities(pid); assert.equal(o.length, 3); assert.ok(o.every(x => x.etapa === 'por_cualificar' && x.score % 5 === 0 && x.prioridad === 'prioritaria'));
  const f = await E.getOpportunity(pid, o.find(x => x.stakeholders.length).id);
  assert.equal(f.empleados, 120); assert.equal(f.ventas, null, 'cifra con fuente no consultada: no se guarda');
  assert.deepEqual(f.personas.map(p => [p.nombre, p.verificado, p.perfil]), [['Ana Ruiz', true, null], ['Luis Gil', false, null]], 'sin perfil inventado; quien dejó el cargo no entra');
  assert.equal(f.valoracion.version, 1); assert.equal(f.valoracion.items.elegibilidad.length, 2); assert.equal(f.evidencias.length, 3);
  assert.equal(r.busquedas, 18); assert.equal(r.tokens, 900); assert.equal((await db.tx(x => S.usageRow(x, pid))).busquedas, 18);
  const h = await S.home(); assert.equal(h.pipelines.find(p => p.id === pid).counts.nuevas, 3); assert.equal(h.enCurso.length, 0);
  // Una segunda pasada no repite organizaciones
  await start(pid); assert.equal((await drain(pid)).summary.investigadas, 0); assert.equal((await S.listOpportunities(pid)).oportunidades.length, 3);
});
test('sin fuentes consultadas nada queda como verificado', { skip }, async () => {
  W.consulted = []; const pid = await pipe(); await start(pid); await drain(pid);
  const f = await E.getOpportunity(pid, (await S.listOpportunities(pid)).oportunidades[0].id);
  assert.ok(f.evidencias.every(e => e.tipo !== 'verificado')); assert.ok(f.porQueAhora.startsWith('Por confirmar: ')); assert.equal(f.empleados, null); assert.equal(f.elegible, 'por_confirmar'); assert.notEqual(f.prioridad, 'prioritaria');
  assert.ok(f.personas.every(p => !p.verificado));
});
test('si la IA contesta sin buscar en internet, es un fallo y no un «completada»', { skip }, async () => {
  W.onCollect = () => ({ state: 'hecho', data: { organizaciones: [org('Falsa')] }, searches: 0, usage: { input: 1, output: 1 }, consulted: [] });
  const pid = await pipe(); await start(pid); const r = await drain(pid);
  assert.equal(r.status, 'fallida'); assert.match(r.error, /sin consultar internet/); assert.equal(W.launched.length, 3); assert.equal((await S.listOpportunities(pid)).oportunidades.length, 0);
});
test('clave rechazada: se detiene todo y se explica', { skip }, async () => {
  W.onLaunch = async () => { throw err(401); }; const pid = await pipe(mission({ estrategiaBusqueda: ['a', 'b', 'c'].map(angulo => ({ angulo, consultas: [] })), cadencia: { oportunidadesPorCiclo: 9 } }));
  await start(pid); const r = await drain(pid, 3); assert.equal(r.status, 'fallida'); assert.match(r.error, /rechaza la clave/); assert.ok(W.launched.length <= 3);
});
test('un fallo puntual se reintenta; uno persistente deja la ejecución en parcial', { skip }, async () => {
  W.onLaunch = async (k, i) => { if (i === 1) throw err(500); }; W.onCollect = j => j.kind === 'research' && j.input.includes('Beta') ? { state: 'error', error: 'La investigación quedó incompleta', searches: 1, usage: { input: 1, output: 1 } } : null;
  const pid = await pipe(); await start(pid); const r = await drain(pid);
  assert.equal(r.status, 'parcial'); assert.match(r.error, /incompleta/); assert.equal(r.summary.investigadas, 2);
  assert.equal((await S.listOpportunities(pid)).oportunidades.find(o => o.nombre === 'Beta').etapa, 'descubierta', 'queda para la próxima vez');
});
test('respuesta caducada en OpenAI: se repite', { skip }, async () => {
  let once = true; W.onCollect = () => once ? (once = false, { state: 'error', error: 'OpenAI ya no conserva la respuesta', searches: 0, usage: { input: 0, output: 0 } }) : null;
  const pid = await pipe(); await start(pid); assert.equal((await drain(pid)).status, 'completada');
});
test('presupuesto: no se supera y se dice', { skip }, async () => {
  const pid = await pipe(mission({ presupuesto: { busquedasMes: core.JOB_COST.discovery.busquedas + 3, tokensMes: 1e6 } })); await start(pid); const r = await drain(pid);
  assert.equal(r.status, 'parcial'); assert.match(r.error, /Presupuesto/); assert.ok(r.busquedas <= core.JOB_COST.discovery.busquedas + 3); await assert.rejects(start(pid), e => e.status === 429);
});
test('dobles clics y ticks simultáneos no duplican trabajo', { skip }, async () => {
  const pid = await pipe(), rs = await Promise.allSettled([start(pid, 'mismo'), start(pid, 'mismo'), start(pid, 'otro')]), ok = rs.filter(r => r.status === 'fulfilled');
  assert.equal(new Set(ok.map(r => r.value.runId)).size, 1); assert.ok(rs.filter(r => r.status === 'rejected').every(r => r.reason.status === 409));
  for (let i = 0; i < 12; i++) { await soon(); await Promise.all([E.tick(), E.tick(), E.tick()]); }
  assert.equal((await E.runs(pid)).ejecuciones[0].status, 'completada'); assert.equal(W.launched.filter(l => l.kind === 'discovery').length, 1); assert.equal(W.launched.filter(l => l.kind === 'research').length, 3); assert.equal((await db.tx(x => S.usageRow(x, pid))).busquedas, 18);
});
test('cancelar: detiene lo lanzado, incluso si se cruza con un lanzamiento', { skip }, async () => {
  const pid = await pipe(), { runId } = await start(pid);
  W.onLaunch = async () => { await E.cancel(me, { pipelineId: pid, runId }); }; await E.tick();
  assert.deepEqual(W.cancelled, ['r1']); assert.equal((await E.runs(pid)).ejecuciones[0].status, 'cancelada');
  await soon(); await E.tick(); assert.equal(W.launched.length, 1); await assert.rejects(E.cancel(me, { pipelineId: pid, runId }), e => e.status === 409);
});
test('función interrumpida a mitad de lanzar: el trabajo se recupera', { skip }, async () => {
  const pid = await pipe(); await start(pid); await q("update research_jobs set status='lanzado', attempts=1, launched_at=now(), locked_until=now() - interval '1 second' where pipeline_id=$1", [pid]);
  assert.equal((await drain(pid)).status, 'completada');
});
test('pipeline en pausa: no se lanza nada hasta reanudarlo', { skip }, async () => {
  const pid = await pipe(); await start(pid); await S.updatePipeline(me, { pipelineId: pid, status: 'pausado' }); await E.tick(); assert.equal(W.launched.length, 0); assert.equal((await S.home()).enCurso.length, 0);
  await assert.rejects(start(pid), e => e.status === 409); await S.updatePipeline(me, { pipelineId: pid, status: 'activo' }); assert.equal((await drain(pid)).status, 'completada');
});
test('no elegible: se descarta con motivo, y solo si hay fuente', { skip }, async () => {
  W.orgs = [org('Uno'), org('Dos')]; W.study = i => study({ criterios: [{ id: 'req1', estado: 'no_cumple', motivo: 'distribuye', url: i.includes('Uno') ? SRC : 'https://nadie.es' }, { id: 'exc1', estado: 'cumple', motivo: '', url: '' }] });
  const pid = await pipe(); await start(pid); const r = await drain(pid); assert.equal(r.summary.descartadas, 1);
  const [c] = (await S.listOpportunities(pid, true)).oportunidades; assert.equal(c.nombre, 'Uno'); assert.match(c.motivoCierre, /No cumple: Fabrica/); const [o] = (await S.listOpportunities(pid)).oportunidades; assert.equal(o.elegible, 'por_confirmar');
  await E.decide(me, { pipelineId: pid, id: c.id, decision: 'recuperar' }); assert.equal((await S.listOpportunities(pid)).oportunidades.length, 2);
  await assert.rejects(E.decide(me, { pipelineId: pid, id: o.id, decision: 'descartar' }), e => e.status === 400, 'descartar exige motivo');
  await E.decide(me, { pipelineId: pid, id: o.id, decision: 'cualificar' }); assert.equal((await E.getOpportunity(pid, o.id)).etapa, 'stakeholders');
});
test('descubrimiento: sin señal con fuente no entra; bajas y duplicadas tampoco', { skip }, async () => {
  await S.addExclusion(me, { kind: 'dominio', value: 'baja.es' });
  W.orgs = [org('Sin fuente', { senal: { hecho: 'x', fecha: '', url: '' } }), org('Baja'), org('Delta'), org('Delta, S.L.', { web: '' }), org('Rara', { web: 'javascript:alert(1)', senal: { hecho: 'undefined', fecha: '', url: SRC } })];
  const pid = await pipe(); await start(pid); await drain(pid); assert.deepEqual((await S.listOpportunities(pid)).oportunidades.map(o => o.nombre).sort(), ['Delta', 'Rara']);
});
test('aislamiento: otro pipeline no lee, decide ni investiga lo ajeno', { skip }, async () => {
  const a = await pipe(), b = await pipe(); await start(a); await drain(a); const [o] = (await S.listOpportunities(a)).oportunidades, acc = (await S.listAccounts(a, {})).cuentas[0];
  await assert.rejects(E.getOpportunity(b, o.id), e => e.status === 404); await assert.rejects(E.decide(me, { pipelineId: b, id: o.id, decision: 'cualificar' }), e => e.status === 404);
  await assert.rejects(E.startOne(me, { pipelineId: b, accountId: acc.id, kind: 'research', key: 'z' }), e => e.status === 404);
  assert.equal((await E.runs(b)).ejecuciones.length, 0); assert.equal((await E.runs(b)).uso.length, 0);
  await start(b); await drain(b); const d = W.launched.filter(l => l.kind === 'discovery').at(-1); assert.ok(!d.input.includes('Alfa'), 'los nombres de un pipeline no viajan en las búsquedas de otro');
});
test('la cartera importada y las respuestas del asistente no se envían a la IA', { skip }, async () => {
  const pid = await pipe(); await q("insert into accounts (pipeline_id, name, name_key, origin) values ($1,'Cliente Secreto','cliente secreto','argos_v1')", [pid]); await start(pid); await E.tick(); assert.ok(!W.launched[0].input.includes('Secreto'));
});
test('investigar una cuenta concreta y reinvestigarla conserva la etapa y el historial', { skip }, async () => {
  const pid = await pipe(), [a] = await q("insert into accounts (pipeline_id, name, name_key, employees, origin) values ($1,'Epsilon','epsilon',77,'argos_v1') returning id", [pid]);
  await E.startOne(me, { pipelineId: pid, accountId: a.id, kind: 'research', key: 'e1' }); await drain(pid); const [o] = (await S.listOpportunities(pid)).oportunidades; assert.equal(o.etapa, 'por_cualificar');
  await q("update opportunities set stage='reunion' where id=$1", [o.id]); await E.startOne(me, { pipelineId: pid, accountId: a.id, kind: 'research', key: 'e2' }); await drain(pid);
  const f = await E.getOpportunity(pid, o.id); assert.equal(f.etapa, 'reunion'); assert.equal(f.empleados, 77, 'no pisa el dato importado'); assert.equal(f.evidencias.length, 3); assert.equal((await q('select count(*)::int n from evidence_sources where account_id=$1', [a.id]))[0].n, 6); assert.equal(f.personas.length, 2);
});
test('lectura de respuestas de OpenAI', () => {
  const R = ai.readResponse, ws = (action, status = 'completed') => ({ type: 'web_search_call', status, action }), msg = text => ({ type: 'message', content: [{ type: 'output_text', text, annotations: [{ type: 'url_citation', url: 'https://c.es' }] }] });
  assert.equal(R({ status: 'queued' }).state, 'pendiente');
  const ok = R({ status: 'completed', output: [ws({ type: 'search', sources: [{ url: 'https://a.es' }] }), ws({ type: 'open_page', url: 'https://b.es' }), ws({ type: 'open_page', url: 'https://rota.es' }, 'failed'), msg('{"x":1}')], usage: { input_tokens: 2, output_tokens: 3 } });
  assert.deepEqual([ok.state, ok.data, ok.searches, ok.consulted], ['hecho', { x: 1 }, 1, ['https://a.es', 'https://b.es', 'https://c.es']]);
  assert.equal(R({ status: 'completed', output: [msg('no json')] }).state, 'error'); assert.match(R({ status: 'incomplete', output: [] }).error, /incompleta/); assert.equal(R({ status: 'failed', error: { code: 'insufficient_quota' } }).fatal, true);
  assert.equal(ai.fatal(err(429, 'You exceeded your current quota')), true); assert.equal(ai.fatal(err(429, 'Rate limit')), false); assert.equal(ai.fatal(err(500)), false);
});
