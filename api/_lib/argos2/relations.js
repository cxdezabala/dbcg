// CRM relacional y Contact Workspace. Argos prepara y registra; el envío lo hace
// siempre la persona, fuera de Argos. Aquí no hay ningún canal de envío.
const core = require('../../../argos2/core.js');
const db = require('./db');
const { fail, uuid, text, audit, pipelineRow, exclusionKey, changeStage, exclusionCheck, runAssistant } = require('./service');
const { rescore } = require('./engine');
const promptVersion = require('./prompts').message.version;

const pick = (map, v, label) => { if (typeof v !== 'string' || !Object.hasOwn(map, v)) throw fail(400, label + ' no válido'); return v; };
function day(v, label) {
  if (v == null || v === '') return null; const s = String(v), d = new Date(s + 'T12:00:00Z');
  if (!/^20\d\d-\d\d-\d\d$/.test(s) || isNaN(d) || d.toISOString().slice(0, 10) !== s) throw fail(400, label + ' no válida'); return s;
}
const inDays = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
async function oppRow(q, b) {
  const p = await pipelineRow(q, b.pipelineId, true), [o] = await q('select o.*, a.name, a.domain from opportunities o join accounts a on a.pipeline_id=o.pipeline_id and a.id=o.account_id where o.pipeline_id=$1 and o.id=$2 for update of o', [p.id, uuid(b.id)]);
  if (!o) throw fail(404, 'Oportunidad no encontrada'); return { p, o };
}
async function personRow(q, p, accountId, id) {
  const [s] = await q('select *, profile_url perfil, do_not_contact baja from stakeholders where pipeline_id=$1 and id=$2 and ($3::uuid is null or account_id=$3)', [p.id, uuid(id), accountId]);
  if (!s) throw fail(404, 'Persona no encontrada'); return s;
}
const notClosed = o => { if (core.CLOSED.includes(o.stage)) throw fail(409, 'La oportunidad está cerrada. Reábrela para continuar.'); };
const log = (q, actor, p, o, personId, kind, direction, body, at) => q('insert into relationship_interactions (pipeline_id, opportunity_id, stakeholder_id, kind, direction, body, occurred_at, created_by) values ($1,$2,$3,$4,$5,$6,coalesce($7,now()),$8) returning id', [p.id, o.id, personId || null, kind, direction, body, at || null, actor]);
// El último contacto se calcula del historial: borrar o fechar atrás una entrada lo deja bien.
const touch = (q, o) => q("update opportunities set last_interaction_at=(select max(occurred_at) from relationship_interactions where opportunity_id=$1 and direction is not null), rev=rev+1, updated_at=now() where id=$1", [o.id]);

// Todo trabajo tuyo sube la revisión: «Deshacer importación» la usa para avisar antes de borrar.
const bump = (q, o) => q('update opportunities set rev=rev+1, updated_at=now() where id=$1', [o.id]);
// La accesibilidad depende de las personas: al cambiarlas se recalcula la valoración, sin IA.
async function peopleChanged(q, p, o) {
  await bump(q, o); const [m] = await q('select v.id, v.mission from pipeline_missions m join pipeline_mission_versions v on v.pipeline_id=m.pipeline_id and v.id=m.active_version_id where m.pipeline_id=$1', [p.id]); if (m) await rescore(q, o, m);
}

// --- Oportunidades ---------------------------------------------------------------
const createOpportunity = (actor, b) => db.tx(async q => {
  const p = await pipelineRow(q, b.pipelineId, true), name = text(b.name, 200, 'el nombre de la organización'), raw = text(b.web, 300), web = raw ? core.safeUrl(/^https?:/i.test(raw) ? raw : 'https://' + raw) : '';
  if (raw && !/\.[a-z]{2,}$/i.test(core.domainOf(web))) throw fail(400, 'La web no es válida');
  const k = core.orgKeys({ nombre: name, web }), nk = (k.find(x => x.startsWith('n:')) || 'n:').slice(2), dom = (k.find(x => x.startsWith('d:')) || 'd:').slice(2) || null; if (!nk) throw fail(400, 'El nombre no es válido');
  const [a] = await q('select id from accounts where pipeline_id=$1 and (domain=$2 or (name_key=$3 and (domain is null or $2::text is null))) order by (domain=$2) desc nulls last limit 1', [p.id, dom, nk]);
  const aid = a ? a.id : (await q("insert into accounts (pipeline_id, name, name_key, domain, website, location, sector, origin) values ($1,$2,$3,$4,$5,$6,$7,'usuario') returning id", [p.id, name, nk, dom, web || null, text(b.location, 200) || null, text(b.sector, 200) || null]))[0].id;
  const [open] = await q("select id from opportunities where pipeline_id=$1 and account_id=$2 and stage not in ('ganada','perdida','descartada')", [p.id, aid]); if (open) return { id: open.id, existente: true };
  const [o] = await q("insert into opportunities (pipeline_id, account_id, stage, origin) values ($1,$2,'por_cualificar','usuario') returning id", [p.id, aid]);
  await audit(q, actor, p.id, 'oportunidad.crear', `${name}: añadida a mano`, o.id); return { id: o.id };
});
const moveStage = (actor, b) => db.tx(async q => {
  const { p, o } = await oppRow(q, b), stage = core.STAGE_IDS.includes(b.stage) ? b.stage : null; if (!stage) throw fail(400, 'Etapa no válida');
  if (b.from && b.from !== o.stage) throw fail(409, 'La oportunidad ha cambiado de etapa en otra ventana');
  const reason = ['perdida', 'descartada'].includes(stage) ? text(b.motivo, 400, 'el motivo') : null;
  if (await changeStage(q, actor, p, o, stage, reason)) await audit(q, actor, p.id, 'oportunidad.etapa', `${o.name}: ${(p.stages.find(s => s.id === stage) || {}).label}`, o.id, { de: o.stage, a: stage });
  return { ok: true };
});
const updateOpportunity = (actor, b) => db.tx(async q => {
  const { o } = await oppRow(q, b);
  if (b.seguimiento !== undefined) { const d = day(b.seguimiento, 'Fecha'); if (d) notClosed(o); await q('update opportunities set next_follow_up=$2, rev=rev+1, updated_at=now() where id=$1', [o.id, d]); }
  if (b.valor !== undefined) { const n = b.valor === '' || b.valor == null ? null : Number(b.valor); if (n != null && !(n >= 0 && n <= 1e10)) throw fail(400, 'Valor no válido'); await q('update opportunities set estimated_value_eur=$2, rev=rev+1, updated_at=now() where id=$1', [o.id, n]); }
  return { ok: true };
});

// --- Historial -----------------------------------------------------------------------
const addInteraction = (actor, b) => db.tx(async q => {
  const { p, o } = await oppRow(q, b), kind = pick(core.CHANNELS, b.kind, 'Tipo'), body = text(b.body, 5000, 'el texto'), d = day(b.fecha, 'Fecha');
  if (d && d > inDays(1)) throw fail(400, 'La fecha no puede ser futura: crea una tarea');
  const who = b.stakeholderId ? (await personRow(q, p, o.account_id, b.stakeholderId)).id : null, dir = kind === 'nota' ? null : b.direction === 'entrante' ? 'entrante' : 'saliente';
  const today = new Date().toISOString().slice(0, 10), [i] = await log(q, actor, p, o, who, kind, dir, body, d && d < today ? d + 'T12:00:00Z' : null);
  await (dir ? touch : bump)(q, o); return { id: i.id };
});
const deleteInteraction = (actor, b) => db.tx(async q => {
  const { p, o } = await oppRow(q, b), r = await q("delete from relationship_interactions where pipeline_id=$1 and opportunity_id=$2 and id=$3 and kind <> 'etapa' returning id", [p.id, o.id, uuid(b.interactionId)]);
  if (!r.length) throw fail(404, 'Entrada no encontrada'); await touch(q, o); await audit(q, actor, p.id, 'historial.borrar', `${o.name}: entrada del historial borrada`, o.id); return { ok: true };
});

// --- Tareas ------------------------------------------------------------------------------
const addTask = (actor, b) => db.tx(async q => {
  const t = text(b.title, 300, 'la tarea'), d = day(b.fecha, 'Fecha'); let p, oid = null;
  if (b.id) { const r = await oppRow(q, b); p = r.p; oid = r.o.id; await bump(q, r.o); } else p = await pipelineRow(q, b.pipelineId);
  return { id: (await q('insert into commercial_tasks (pipeline_id, opportunity_id, title, due_on) values ($1,$2,$3,$4) returning id', [p.id, oid, t, d]))[0].id };
});
const doneTask = (actor, b) => db.tx(async q => { const r = await q('update commercial_tasks set done_at=case when $3 then now() end where pipeline_id=$1 and id=$2 returning id', [uuid(b.pipelineId), uuid(b.taskId), b.done !== false]); if (!r.length) throw fail(404, 'Tarea no encontrada'); return { ok: true }; });
const deleteTask = (actor, b) => db.tx(async q => { const r = await q('delete from commercial_tasks where pipeline_id=$1 and id=$2 returning id', [uuid(b.pipelineId), uuid(b.taskId)]); if (!r.length) throw fail(404, 'Tarea no encontrada'); return { ok: true }; });
const listTasks = pid => db.tx(async q => { await pipelineRow(q, pid); return { tareas: await q(`select t.id, t.title texto, t.due_on::text fecha, t.opportunity_id opp, a.name nombre from commercial_tasks t left join opportunities o on o.pipeline_id=t.pipeline_id and o.id=t.opportunity_id left join accounts a on a.pipeline_id=o.pipeline_id and a.id=o.account_id
  where t.pipeline_id=$1 and t.done_at is null and (o.id is null or o.stage not in ('ganada','perdida','descartada')) order by t.due_on nulls last, t.created_at limit 200`, [pid]) }; });

// --- Personas -------------------------------------------------------------------------------
const saveStakeholder = (actor, b) => db.tx(async q => {
  const { p, o } = await oppRow(q, b), name = text(b.nombre, 160, 'el nombre'), raw = text(b.perfil, 500), perfil = raw ? core.safeUrl(/^https?:/i.test(raw) ? raw : 'https://' + raw) : null, email = text(b.email, 200).toLowerCase() || null;
  if (raw && (!perfil || !core.domainOf(perfil).includes('.'))) throw fail(400, 'El perfil no es una dirección válida'); if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw fail(400, 'El email no es válido');
  const title = text(b.cargo, 200) || null, role = b.rol ? pick(core.ROLES, b.rol, 'Papel') : null, lang = b.idioma ? pick(core.LANGUAGES, b.idioma, 'Idioma') : null, old = b.stakeholderId ? await personRow(q, p, o.account_id, b.stakeholderId) : null;
  // Solo queda verificado con cargo y porque tú lo confirmas; si cambias nombre o cargo hay que volver a confirmarlo.
  const ok = !!b.verificado; if (ok && !title) throw fail(400, 'Indica el cargo para darlo por comprobado');
  if ((await q('select 1 from stakeholders where pipeline_id=$1 and account_id=$2 and lower(name)=lower($3) and ($4::uuid is null or id<>$4)', [p.id, o.account_id, name, old ? old.id : null])).length) throw fail(409, 'Esa persona ya figura en esta organización');
  const keep = old && old.verified && ok && old.name === name && (old.title || null) === title, v = [name, title, role, perfil, email, text(b.telefono, 60) || null, lang, ok];
  const [s] = old ? await q("update stakeholders set name=$3, title=$4, role=$5, profile_url=$6, email=$7, phone=$8, language=$9, verified=$10, verified_at=case when not $10 then null when $11 then verified_at else now() end, confidence=case when $11 then confidence when $10 then 'alta' else 'baja' end, origin=case when $11 then origin else 'usuario' end, updated_at=now() where pipeline_id=$1 and id=$2 returning id", [p.id, old.id, ...v, !!keep])
    : await q("insert into stakeholders (pipeline_id, account_id, name, title, role, profile_url, email, phone, language, verified, verified_at, confidence, origin) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,case when $10 then now() end,case when $10 then 'alta' else 'baja' end,'usuario') returning id", [p.id, o.account_id, ...v]);
  if (ok && !keep) await q("insert into stakeholder_sources (pipeline_id, stakeholder_id, description, trace) values ($1,$2,'Comprobado por ti','usuario')", [p.id, s.id]);
  await peopleChanged(q, p, o);
  return { id: s.id };
});
// Baja: marca a la persona, la excluye en todos los pipelines y detiene lo pendiente.
const optOut = (actor, b) => db.tx(async q => {
  const { p, o } = await oppRow(q, b), s = await personRow(q, p, o.account_id, b.stakeholderId), keys = [['email', s.email], ['perfil', s.perfil]].map(([k, v]) => { try { return v && [k, exclusionKey(k, v)]; } catch { return null; } }).filter(Boolean);
  if (b.deshacer) {
    await q('update stakeholders set do_not_contact=false, updated_at=now() where id=$1', [s.id]); for (const [k, v] of keys) await q('delete from contact_exclusions where kind=$1 and lower(value_key)=lower($2)', [k, v]);
    await audit(q, actor, p.id, 'exclusion.quitar', `${o.name}: baja de contacto retirada`, o.id);
    return { ok: true, sigue: (await exclusionCheck(q))({ ...s, baja: false }, o.domain) };
  }
  await q('update stakeholders set do_not_contact=true, updated_at=now() where id=$1', [s.id]);
  for (const [k, v] of keys) await q("insert into contact_exclusions (kind, value_key, reason) values ($1,$2,'Pidió no ser contactada') on conflict (kind, value_key) do nothing", [k, v]);
  await q("update message_drafts set status='descartado', updated_at=now() where pipeline_id=$1 and stakeholder_id=$2 and status in ('borrador','copiado')", [p.id, s.id]);
  await q('update opportunities set next_follow_up=null, rev=rev+1, updated_at=now() where id=$1', [o.id]);
  await log(q, actor, p, o, s.id, 'baja', null, 'No contactar: se han descartado sus borradores y el seguimiento previsto');
  await audit(q, actor, p.id, 'exclusion.crear', `${o.name}: una persona pasa a «no contactar»`, o.id); return { ok: true, global: keys.length > 0 };
});
const deleteStakeholder = (actor, b) => db.tx(async q => {
  const { p, o } = await oppRow(q, b), s = await personRow(q, p, o.account_id, b.stakeholderId);
  await q('update relationship_interactions set stakeholder_id=null where pipeline_id=$1 and stakeholder_id=$2', [p.id, s.id]); await q('delete from stakeholders where pipeline_id=$1 and id=$2', [p.id, s.id]); await peopleChanged(q, p, o);
  await audit(q, actor, p.id, 'persona.borrar', `${o.name}: datos de una persona borrados`, o.id); return { ok: true };
});

// --- Contact Workspace --------------------------------------------------------------------------
async function contactable(q, p, o, id) {
  notClosed(o); const s = await personRow(q, p, o.account_id, id);
  if ((await exclusionCheck(q))(s, o.domain)) throw fail(409, 'Esta persona ha pedido no ser contactada');
  if (!s.verified) throw fail(409, 'Comprueba antes el cargo de esta persona'); return s;
}
const store = async (q, p, o, s, d) => (await q("insert into message_drafts (pipeline_id, opportunity_id, stakeholder_id, kind, language, body, warnings, prompt_version, instructions) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id, body texto", [p.id, o.id, s.id, d.kind, d.lang, d.body, JSON.stringify(core.reviewMessage(d.kind, d.body)), d.prompt || null, d.extra || '']))[0];
const draftRow = async (q, p, o, id) => { const [d] = await q("select * from message_drafts where pipeline_id=$1 and opportunity_id=$2 and id=$3 and status in ('borrador','copiado') for update", [p.id, o.id, uuid(id)]); if (!d) throw fail(404, 'Este borrador ya no está disponible'); return d; };

async function generateDraft(actor, b) {
  const kind = pick(core.MESSAGE_TYPES, b.tipo, 'Tipo de mensaje'), lang = pick(core.LANGUAGES, b.idioma || 'es', 'Idioma'), extra = text(b.indicaciones, 600);
  const input = await db.tx(async q => {
    const { p, o } = await oppRow(q, b), s = await contactable(q, p, o, b.stakeholderId), [m] = await q('select v.mission, v.brief from pipeline_missions m join pipeline_mission_versions v on v.pipeline_id=m.pipeline_id and v.id=m.active_version_id where m.pipeline_id=$1', [p.id]);
    if (!m) throw fail(409, 'Aprueba la misión del pipeline para preparar mensajes con IA');
    // Solo hechos contrastados, y de la conversación solo lo que se han escrito: las notas internas no salen de Argos.
    const hechos = (await q("select claim from evidence_sources where pipeline_id=$1 and account_id=$2 and current and kind='verificado' order by (dimension='momento') desc limit 6", [p.id, o.account_id])).map(e => e.claim);
    const conv = await q("select direction sentido, body texto, occurred_at::date::text fecha from relationship_interactions where pipeline_id=$1 and opportunity_id=$2 and stakeholder_id=$3 and direction is not null order by occurred_at desc limit 6", [p.id, o.id, s.id]);
    return { tipo: kind, idioma: lang, persona: { nombre: s.name, cargo: s.title }, organizacion: o.name, oferta: m.brief.propuestaValor || m.brief.producto, aproximacion: { enfoque: m.mission.aproximacion.enfoque, tono: m.mission.aproximacion.tono, evitar: m.mission.aproximacion.evitar }, hechos, conversacion: conv.reverse().map(c => ({ ...c, texto: c.texto.slice(0, 1200) })), indicaciones: extra, anterior: text(b.anterior, 1500) };
  });
  const { data } = await runAssistant(actor, uuid(b.pipelineId), 'message', input, null, 'mensajes'), body = text(data.texto, 3000); if (!body) throw fail(502, 'La IA no devolvió ningún texto');
  return db.tx(async q => { const { p, o } = await oppRow(q, b), s = await contactable(q, p, o, b.stakeholderId); await bump(q, o); return store(q, p, o, s, { kind, lang, body, prompt: promptVersion, extra }); });
}
const saveDraft = (actor, b) => db.tx(async q => {
  const { p, o } = await oppRow(q, b), body = text(b.texto, 3000, 'el mensaje'); await bump(q, o);
  if (!b.draftId) return store(q, p, o, await contactable(q, p, o, b.stakeholderId), { kind: pick(core.MESSAGE_TYPES, b.tipo, 'Tipo de mensaje'), lang: pick(core.LANGUAGES, b.idioma || 'es', 'Idioma'), body });
  const d = await draftRow(q, p, o, b.draftId); await contactable(q, p, o, d.stakeholder_id);
  await q('update message_drafts set body=$2, warnings=$3, updated_at=now() where id=$1', [d.id, body, JSON.stringify(core.reviewMessage(d.kind, body))]); return { id: d.id, texto: body };
});
const copiedDraft = (actor, b) => db.tx(async q => { const { p, o } = await oppRow(q, b), d = await draftRow(q, p, o, b.draftId); await contactable(q, p, o, d.stakeholder_id); await q("update message_drafts set status='copiado', updated_at=now() where id=$1", [d.id]); return { ok: true }; });
const discardDraft = (actor, b) => db.tx(async q => { const { p, o } = await oppRow(q, b), d = await draftRow(q, p, o, b.draftId); await q("update message_drafts set status='descartado', updated_at=now() where id=$1", [d.id]); return { ok: true }; });
const sentDraft = (actor, b) => db.tx(async q => {
  const { p, o } = await oppRow(q, b), d = await draftRow(q, p, o, b.draftId), s = await contactable(q, p, o, d.stakeholder_id), canal = ['linkedin', 'email'].includes(b.canal) ? b.canal : 'linkedin', n = [3, 7, 14, 30].includes(Number(b.seguimientoDias)) ? Number(b.seguimientoDias) : null;
  await q("update message_drafts set status='enviado_manual', sent_at=now(), updated_at=now() where id=$1", [d.id]); await log(q, actor, p, o, s.id, canal, 'saliente', d.body); await touch(q, o);
  await q('update opportunities set next_follow_up=$2 where id=$1', [o.id, n ? inDays(n) : null]);
  const stage = core.stageAfter(o.stage, 'enviado'); await changeStage(q, actor, p, o, stage);
  await audit(q, actor, p.id, 'contacto.enviado', `${o.name}: mensaje enviado por ti y registrado`, o.id); return { etapa: stage };
});
const registerReply = (actor, b) => db.tx(async q => {
  const { p, o } = await oppRow(q, b); notClosed(o); const s = await personRow(q, p, o.account_id, b.stakeholderId), con = b.tipo === 'conexion', canal = ['linkedin', 'email', 'llamada'].includes(b.canal) ? b.canal : 'linkedin';
  await log(q, actor, p, o, s.id, canal, 'entrante', con ? 'Ha aceptado la invitación' : text(b.texto, 5000, 'la respuesta')); await touch(q, o);
  await q('update opportunities set next_follow_up=null where id=$1', [o.id]); // ha contestado: el recordatorio deja de tener sentido
  const stage = core.stageAfter(o.stage, con ? 'conexion' : 'respuesta'); await changeStage(q, actor, p, o, stage);
  await audit(q, actor, p.id, 'contacto.respuesta', `${o.name}: ${con ? 'invitación aceptada' : 'respuesta registrada'}`, o.id); return { etapa: stage };
});
module.exports = { createOpportunity, moveStage, updateOpportunity, addInteraction, deleteInteraction, addTask, doneTask, deleteTask, listTasks, saveStakeholder, optOut, deleteStakeholder, generateDraft, saveDraft, copiedDraft, discardDraft, sentDraft, registerReply };
