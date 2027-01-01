// CRM y Contact Workspace sobre Postgres real. La IA se SIMULA.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { skip, create } = require('./own-db.js')('_crm');
const db = require('../../api/_lib/argos2/db.js'), ai = require('../../api/_lib/argos2/ai.js'), S = require('../../api/_lib/argos2/service.js'), E = require('../../api/_lib/argos2/engine.js'), R = require('../../api/_lib/argos2/relations.js'), core = require('../core.js');
const me = 'yo@prueba.es', q = (s, p) => db.tx(x => x(s, p)), is = status => e => e.status === status; let A, B, sent = [], n = 0;
async function pipe() { const { id } = await S.createPipeline(me, { name: 'CRM ' + ++n, brief: { propuestaValor: 'Oferta pública', documentacion: 'DOCUMENTO PRIVADO' } }); const v = await S.saveMission(me, { pipelineId: id, mission: core.missionFromBrief({ clienteIdeal: 'F', mercados: 'E', senales: 'P', stakeholders: 'CEO' }) }); await S.approveMission(me, { pipelineId: id, versionId: v.id }); return id; }
const opp = async (pid, x = {}) => { const { id } = await R.createOpportunity(me, { pipelineId: pid, name: 'Org ' + ++n, ...x }); return { pipelineId: pid, id }; };
const person = async (o, x = {}) => (await R.saveStakeholder(me, { ...o, nombre: 'Ana Ruiz', cargo: 'CEO', rol: 'comprador_economico', verificado: true, ...x })).id;
const see = o => E.getOpportunity(o.pipelineId, o.id);
before(async () => { if (skip) return; await create(); await db.migrate().catch(() => {}); while (await db.rollback().catch(() => null)); await db.migrate(); ai.use({ configured: () => true, structured: async a => { sent.push(a); return { data: { texto: 'Hola Ana, ¿conectamos?' }, usage: { input: 5, output: 5 }, model: 'simulado' }; } }); A = await pipe(); B = await pipe(); });
after(() => db.close());

test('una oportunidad recorre las 13 etapas y deja historial', { skip }, async () => {
  const o = await opp(A); let prev = 'por_cualificar';
  for (const stage of core.STAGE_IDS) { await R.moveStage(me, { ...o, stage, from: prev, motivo: 'Motivo' }); prev = stage; assert.equal((await see(o)).etapa, stage); }
  const f = await see(o); assert.equal(f.historial.filter(h => h.tipo === 'etapa').length, 13); assert.equal(f.motivoCierre, 'Motivo'); assert.equal(f.ultimaInteraccion, null, 'mover no cuenta como contacto');
  await R.moveStage(me, { ...o, stage: 'nurturing' }); assert.equal((await see(o)).motivoCierre, null);
});
test('mover: exige motivo al perder, detecta cambios ajenos y rechaza lo inválido', { skip }, async () => {
  const o = await opp(A); await assert.rejects(R.moveStage(me, { ...o, stage: 'perdida' }), is(400)); await assert.rejects(R.moveStage(me, { ...o, stage: 'inventada' }), is(400));
  await assert.rejects(R.moveStage(me, { ...o, stage: 'reunion', from: 'contacto' }), is(409)); assert.equal((await see(o)).etapa, 'por_cualificar');
});
test('no hay dos oportunidades abiertas de la misma organización', { skip }, async () => {
  const o = await opp(A, { name: 'Única, S.L.', web: 'unica.es' }), otra = await R.createOpportunity(me, { pipelineId: A, name: 'Unica', web: 'https://www.unica.es/x' }); assert.equal(otra.id, o.id); assert.equal(otra.existente, true);
  await R.updateOpportunity(me, { ...o, seguimiento: '2030-01-01' }); await R.moveStage(me, { ...o, stage: 'perdida', motivo: 'precio' }); assert.equal((await see(o)).seguimiento, null, 'cerrar detiene el seguimiento');
  const o2 = await opp(A, { name: 'Única', web: 'unica.es' }); assert.notEqual(o2.id, o.id); await assert.rejects(R.moveStage(me, { ...o, stage: 'contacto' }), is(409));
  await assert.rejects(opp(A, { web: 'javascript:alert(1)' }), is(400)); assert.notEqual((await opp(B, { name: 'Única', web: 'unica.es' })).id, o2.id, 'otro pipeline tiene su propio registro');
});
test('historial, tareas, seguimiento y valor persisten', { skip }, async () => {
  const o = await opp(A), p = await person(o); await R.addInteraction(me, { ...o, kind: 'nota', body: 'Interna' }); assert.equal((await see(o)).ultimaInteraccion, null);
  const { id } = await R.addInteraction(me, { ...o, kind: 'llamada', direction: 'entrante', body: 'Hablamos', fecha: '2026-06-01', stakeholderId: p }); let f = await see(o); assert.match(new Date(f.ultimaInteraccion).toISOString(), /^2026-06-01/); assert.equal(f.historial.at(-1).persona, 'Ana Ruiz');
  await R.deleteInteraction(me, { ...o, interactionId: id }); assert.equal((await see(o)).ultimaInteraccion, null);
  await assert.rejects(R.addInteraction(me, { ...o, kind: 'llamada', body: 'x', fecha: '2099-01-01' }), is(400)); await assert.rejects(R.addInteraction(me, { ...o, kind: 'toString', body: 'x' }), is(400));
  const t = await R.addTask(me, { ...o, title: 'Enviar caso', fecha: '2026-01-02' }); await R.addTask(me, { pipelineId: A, title: 'Suelta' }); await assert.rejects(R.addTask(me, { ...o, title: 'x', fecha: '2026-02-31' }), is(400));
  f = await see(o); assert.equal(f.siguiente.accion, 'Enviar caso'); assert.equal(f.siguiente.tareaId, t.id); assert.equal((await R.listTasks(A)).tareas.length, 2); await R.doneTask(me, { pipelineId: A, taskId: t.id }); assert.equal((await R.listTasks(A)).tareas.length, 1); assert.equal((await see(o)).tareas[0].hecha, true);
  await R.updateOpportunity(me, { ...o, valor: '15000', seguimiento: '2030-05-05' }); f = await see(o); assert.deepEqual([f.valor, f.seguimiento], [15000, '2030-05-05']); await assert.rejects(R.updateOpportunity(me, { ...o, valor: -1 }), is(400));
});
test('ciclo de contacto: preparar, copiar, registrar envío, conexión y respuesta', { skip }, async () => {
  const o = await opp(A), p = await person(o); await q("insert into evidence_sources (pipeline_id, account_id, claim, kind, url, trace) select $1, account_id, v.c, v.k, 'https://a.es', v.t from opportunities, (values ('Hecho probado','verificado','consultada'),('Suposición','hipotesis','dominio')) v(c,k,t) where id=$2", [A, o.id]);
  await R.addInteraction(me, { ...o, kind: 'nota', body: 'NOTA INTERNA' }); sent = [];
  const d = await R.generateDraft(me, { ...o, stakeholderId: p, tipo: 'invitacion', idioma: 'es', indicaciones: 'Breve' }), all = sent[0].system + sent[0].input;
  assert.ok(all.includes('Hecho probado')); for (const no of ['Suposición', 'NOTA INTERNA', 'DOCUMENTO PRIVADO', me]) assert.ok(!all.includes(no), no);
  assert.equal((await see(o)).etapa, 'por_cualificar', 'preparar no mueve nada'); await R.saveDraft(me, { ...o, draftId: d.id, texto: 'Hola Ana, editado' }); await R.copiedDraft(me, { ...o, draftId: d.id });
  assert.equal((await see(o)).historial.filter(h => h.sentido).length, 0, 'copiar no es enviar');
  assert.equal((await R.sentDraft(me, { ...o, draftId: d.id, canal: 'linkedin', seguimientoDias: 7 })).etapa, 'aproximacion'); await assert.rejects(R.sentDraft(me, { ...o, draftId: d.id }), is(404), 'no se registra dos veces');
  let f = await see(o); assert.ok(f.seguimiento); assert.equal(f.historial.find(h => h.sentido === 'saliente').texto, 'Hola Ana, editado'); assert.equal(f.borradores.length, 0); assert.equal(f.siguiente, null, 'espera al seguimiento');
  assert.equal((await R.registerReply(me, { ...o, stakeholderId: p, tipo: 'conexion' })).etapa, 'contacto'); assert.equal((await see(o)).seguimiento, null); assert.equal((await R.registerReply(me, { ...o, stakeholderId: p, tipo: 'respuesta', texto: 'Hablemos' })).etapa, 'conversacion');
  sent = []; await R.generateDraft(me, { ...o, stakeholderId: p, tipo: 'reunion' }); assert.ok(sent[0].input.includes('Hablemos')); const u = await q("select calls from usage_metrics where pipeline_id=$1 and kind='mensajes'", [A]); assert.equal(u[0].calls, 2);
});
test('sin persona comprobada no hay mensaje; cambiar el cargo obliga a comprobarlo', { skip }, async () => {
  const o = await opp(A), p = await person(o, { verificado: false }); await assert.rejects(R.generateDraft(me, { ...o, stakeholderId: p, tipo: 'invitacion' }), is(409)); await assert.rejects(R.saveDraft(me, { ...o, stakeholderId: p, tipo: 'invitacion', texto: 'x' }), is(409));
  await assert.rejects(person(o, { stakeholderId: p, cargo: '' }), is(400)); await assert.rejects(person(o), is(409), 'nombre repetido'); await assert.rejects(person(o, { nombre: 'X', perfil: 'javascript:alert(1)' }), is(400)); await assert.rejects(person(o, { nombre: 'X', email: 'malo' }), is(400));
  await person(o, { stakeholderId: p }); assert.ok((await R.saveDraft(me, { ...o, stakeholderId: p, tipo: 'invitacion', texto: 'Hola' })).id);
});
test('baja: se aplica en todos los pipelines y detiene borradores y seguimientos', { skip }, async () => {
  const a = await opp(A), b = await opp(B), x = { perfil: 'https://www.linkedin.com/in/Ana-Baja/?trk=1', email: 'Ana@Baja.es' }, pa = await person(a, x), pb = await person(b, { nombre: 'Ana R.', perfil: 'es.linkedin.com/in/ana-baja' });
  const d = await R.saveDraft(me, { ...a, stakeholderId: pa, tipo: 'invitacion', texto: 'Hola' }); await R.updateOpportunity(me, { ...a, seguimiento: '2030-01-01' }); await R.moveStage(me, { ...b, stage: 'stakeholders' });
  assert.equal((await R.optOut(me, { ...a, stakeholderId: pa })).global, true); const f = await see(a); assert.deepEqual([f.personas[0].excluida, f.borradores.length, f.seguimiento], [true, 0, null]);
  const g = await see(b); assert.equal(g.personas[0].excluida, true); assert.ok(!g.siguiente || !g.siguiente.accion.includes('Ana'), 'no se propone contactarla'); assert.ok(!JSON.stringify((await S.home()).acciones).includes('Invitar a Ana R.'));
  await assert.rejects(R.generateDraft(me, { ...b, stakeholderId: pb, tipo: 'invitacion' }), is(409)); await assert.rejects(R.sentDraft(me, { ...a, draftId: d.id }), is(404));
  assert.equal((await R.optOut(me, { ...a, stakeholderId: pa, deshacer: true })).sigue, false); assert.equal((await see(b)).personas[0].excluida, false);
  // Sin email ni perfil queda marcada localmente
  const c = await person(a, { nombre: 'Sin Datos' }); assert.equal((await R.optOut(me, { ...a, stakeholderId: c })).global, false); await assert.rejects(R.saveDraft(me, { ...a, stakeholderId: c, tipo: 'invitacion', texto: 'x' }), is(409));
});
test('borrar una persona elimina sus datos y conserva el historial', { skip }, async () => {
  const o = await opp(A), p = await person(o); await R.addInteraction(me, { ...o, kind: 'llamada', body: 'Llamada', stakeholderId: p }); await R.saveDraft(me, { ...o, stakeholderId: p, tipo: 'invitacion', texto: 'x' });
  await R.deleteStakeholder(me, { ...o, stakeholderId: p }); const f = await see(o); assert.deepEqual([f.personas.length, f.borradores.length, f.historial[0].persona], [0, 0, null]);
});
test('aislamiento: nada se puede leer ni tocar desde otro pipeline', { skip }, async () => {
  const o = await opp(A), p = await person(o), t = await R.addTask(me, { ...o, title: 'T' }), i = await R.addInteraction(me, { ...o, kind: 'nota', body: 'N' }), d = await R.saveDraft(me, { ...o, stakeholderId: p, tipo: 'valor', texto: 'x' }), x = { pipelineId: B, id: o.id }, mine = await opp(B);
  for (const f of [() => R.moveStage(me, { ...x, stage: 'contacto' }), () => R.updateOpportunity(me, { ...x, valor: 1 }), () => R.addInteraction(me, { ...x, kind: 'nota', body: 'x' }), () => R.addTask(me, { ...x, title: 'x' }), () => R.doneTask(me, { pipelineId: B, taskId: t.id }), () => R.deleteTask(me, { pipelineId: B, taskId: t.id }),
    () => R.deleteInteraction(me, { ...mine, interactionId: i.id }), () => person({ ...mine }, { stakeholderId: p }), () => R.optOut(me, { ...mine, stakeholderId: p }), () => R.deleteStakeholder(me, { ...mine, stakeholderId: p }), () => R.sentDraft(me, { ...mine, draftId: d.id }), () => R.generateDraft(me, { ...mine, stakeholderId: p, tipo: 'valor' }), () => R.registerReply(me, { ...mine, stakeholderId: p, texto: 'x' })]) await assert.rejects(f(), is(404));
  assert.ok(!(await R.listTasks(B)).tareas.some(y => y.texto === 'T'));
});
test('cualquier trabajo sobre una relación importada avisa antes de deshacer', { skip }, async () => {
  for (const work of [o => R.addInteraction(me, { ...o, kind: 'nota', body: 'x' }), o => R.addTask(me, { ...o, title: 'x' }), o => person(o)]) {
    const [b] = await q("insert into migration_batches (pipeline_id, source, status, created_by) values ($1,'argos_v1','completada','x') returning id", [A]), o = await opp(A); await q("update opportunities set origin='argos_v1' where id=$1", [o.id]); await q("update accounts set batch_id=$2 where id=(select account_id from opportunities where id=$1)", [o.id, b.id]);
    await work(o); assert.equal((await require('../../api/_lib/argos2/v1-import.js').revert(me, { pipelineId: A, batchId: b.id })).confirmar, true);
  }
});
