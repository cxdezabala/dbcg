// Servicios de Argos 2.0 . Toda función que toca datos comerciales
// recibe el pipeline y filtra por él; la base lo vuelve a exigir con claves compuestas.
const core = require('../../../argos2/core.js');
const db = require('./db');
const ai = require('./ai');
const prompts = require('./prompts');

const fail = (status, message) => Object.assign(new Error(message), { status, expose: true });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = v => { if (typeof v !== 'string' || !UUID.test(v)) throw fail(400, 'Identificador no válido'); return v; };
// Postgres no admite el carácter nulo: se quita de cualquier entrada.
const clean = v => typeof v === 'string' ? v.replace(/\0/g, '') : Array.isArray(v) ? v.map(clean) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)])) : v;
const text = (v, max, label) => { const s = clean(String(v == null ? '' : v)).trim(); if (label && !s) throw fail(400, 'Falta ' + label); return s.slice(0, max); };
const month = () => new Date().toISOString().slice(0, 7) + '-01';

const audit = (q, actor, pid, action, summary, entity, detail) => q('insert into audit_logs (actor, pipeline_id, action, summary, entity_id, detail) values ($1,$2,$3,$4,$5,$6)', [actor, pid, action, summary, entity || null, JSON.stringify(detail || {})]);
// Consumo del mes. Se anota siempre, también si la respuesta no sirve.
const usageRow = async (q, pid) => (await q('select coalesce(sum(searches),0)::float8 busquedas, coalesce(sum(input_tokens+output_tokens),0)::float8 tokens from usage_metrics where pipeline_id=$1 and month=$2', [pid, month()]))[0];
const addUsage = (q, pid, kind, searches, u) => q(`insert into usage_metrics (pipeline_id, month, kind, calls, searches, input_tokens, output_tokens) values ($1,$2,$3,1,$4,$5,$6)
  on conflict (pipeline_id, month, kind) do update set calls=usage_metrics.calls+1, searches=usage_metrics.searches+excluded.searches, input_tokens=usage_metrics.input_tokens+excluded.input_tokens, output_tokens=usage_metrics.output_tokens+excluded.output_tokens`, [pid, month(), kind, searches, u.input, u.output]);
async function pipelineRow(q, pid, lock) {
  const [p] = await q(`select * from pipelines where id=$1${lock ? ' for update' : ''}`, [uuid(pid)]);
  if (!p) throw fail(404, 'Pipeline no encontrado'); return p;
}

// --- Pipelines ----------------------------------------------------------------
const STATUS = { borrador: 'en borrador', activo: 'activo', pausado: 'en pausa', archivado: 'archivado' };
async function insertPipeline(q, actor, { name, description, color, brief }) {
  const n = text(name, 120, 'el nombre del pipeline');
  if ((await q("select 1 from pipelines where lower(name)=lower($1) and status<>'archivado'", [n])).length) throw fail(409, 'Ya existe un pipeline con ese nombre');
  const [p] = await q('insert into pipelines (name, description, color, stages) values ($1,$2,$3,$4) returning *', [n, text(description, 300), /^#[0-9a-f]{6}$/i.test(color || '') ? color : '#16847c', JSON.stringify(core.STAGES)]);
  await q('insert into pipeline_missions (pipeline_id, brief) values ($1,$2)', [p.id, JSON.stringify(core.cleanBrief({ ...(brief || {}), nombre: n }))]);
  await audit(q, actor, p.id, 'pipeline.crear', `Pipeline «${n}» creado`, p.id);
  return p;
}
const createPipeline = (actor, b) => db.tx(async q => ({ id: (await insertPipeline(q, actor, b)).id }));

const updatePipeline = (actor, b) => db.tx(async q => {
  const p = await pipelineRow(q, b.pipelineId, true), next = { ...p };
  if (b.name !== undefined) next.name = text(b.name, 120, 'el nombre del pipeline');
  if (b.description !== undefined) next.description = text(b.description, 300);
  if (b.color !== undefined) { if (!/^#[0-9a-f]{6}$/i.test(b.color)) throw fail(400, 'Color no válido'); next.color = b.color; }
  if (b.status !== undefined) {
    if (!STATUS[b.status]) throw fail(400, 'Estado no válido');
    if (b.status === 'activo') { const [m] = await q('select active_version_id from pipeline_missions where pipeline_id=$1', [p.id]); if (!m.active_version_id) throw fail(409, 'Aprueba una misión antes de activar el pipeline'); }
    next.status = b.status;
  }
  if (b.stages !== undefined) {
    // Se pueden renombrar y ocultar; los identificadores son fijos porque el motor depende de ellos.
    const by = Object.fromEntries((Array.isArray(b.stages) ? b.stages : []).map(s => [s && s.id, s]));
    next.stages = core.STAGES.map(s => ({ id: s.id, label: text((by[s.id] || {}).label, 40) || s.label, visible: by[s.id] ? by[s.id].visible !== false : true }));
  }
  const dup = await q("select 1 from pipelines where lower(name)=lower($1) and id<>$2 and status<>'archivado'", [next.name, p.id]);
  if (dup.length && next.status !== 'archivado') throw fail(409, 'Ya existe un pipeline con ese nombre');
  await q('update pipelines set name=$2, description=$3, color=$4, status=$5, stages=$6, updated_at=now() where id=$1', [p.id, next.name, next.description, next.color, next.status, JSON.stringify(next.stages)]);
  await audit(q, actor, p.id, 'pipeline.editar', next.status !== p.status ? `Pipeline ${STATUS[next.status]}` : 'Configuración del pipeline actualizada', p.id);
  return { ok: true };
});

const COUNTS = `select o.pipeline_id, count(*)::int total, count(*) filter (where stage='por_cualificar')::int por_cualificar,
  count(*) filter (where o.created_at > now() - interval '7 days' and stage not in ('descubierta','perdida','descartada') and origin='motor')::int nuevas,
  count(*) filter (where priority='prioritaria' and stage not in ('ganada','perdida','descartada'))::int prioritarias,
  count(*) filter (where stage = any($1))::int relaciones, count(*) filter (where stage='reunion')::int reuniones from opportunities o group by 1`;
const NO_COUNTS = { total: 0, por_cualificar: 0, nuevas: 0, prioritarias: 0, relaciones: 0, reuniones: 0 };

// --- Etapas y bajas (compartido por motor y CRM) ----------------------------------
// Único punto por el que cambia una etapa por decisión tuya o por un hecho registrado: deja historial.
async function changeStage(q, actor, pipe, o, stage, reason) {
  if (o.stage === stage) return false; const label = id => (pipe.stages.find(s => s.id === id) || { label: id }).label, closed = core.CLOSED.includes(stage);
  if (!closed && core.CLOSED.includes(o.stage) && (await q("select 1 from opportunities where pipeline_id=$1 and account_id=$2 and id<>$3 and stage not in ('ganada','perdida','descartada')", [pipe.id, o.account_id, o.id])).length) throw fail(409, 'Esta organización ya tiene otra oportunidad abierta');
  await q('update opportunities set stage=$2, close_reason=$3, next_follow_up=case when $4 then null else next_follow_up end, rev=rev+1, updated_at=now() where id=$1', [o.id, stage, closed ? reason || null : null, closed]);
  await q("insert into relationship_interactions (pipeline_id, opportunity_id, kind, body, created_by) values ($1,$2,'etapa',$3,$4)", [pipe.id, o.id, `${label(o.stage)} → ${label(stage)}${closed && reason ? '. ' + reason : ''}`, actor]);
  return true;
}
// ¿Ha pedido esta persona (o su organización) no ser contactada? Vale para todos los pipelines.
async function exclusionCheck(q) {
  const set = new Set((await q('select kind, value_key from contact_exclusions')).map(e => e.kind + ':' + e.value_key.toLowerCase()));
  return (p, domain) => {
    const mail = String(p.email || '').trim().toLowerCase(); let k = ''; try { k = p.perfil ? exclusionKey('perfil', p.perfil).toLowerCase() : ''; } catch { /* no es LinkedIn */ }
    return !!(p.baja || (mail && (set.has('email:' + mail) || set.has('dominio:' + mail.split('@')[1]))) || (k && set.has('perfil:' + k)) || (domain && set.has('dominio:' + domain)));
  };
}

// --- Lecturas -------------------------------------------------------------------
async function openOpportunities(q, pid, closed) {
  const which = `o.stage ${closed ? '' : 'not '}in ('ganada','perdida','descartada')`;
  const cond = pid ? 'and o.pipeline_id=$1' : '', args = pid ? [pid] : [];
  const rows = await q(`select o.id, o.pipeline_id, o.stage, o.priority, o.score, o.confidence, o.eligibility, o.why_now, o.need_hypothesis, o.next_follow_up::text, o.last_interaction_at, o.researched_at, o.created_at, o.updated_at, o.origin, o.close_reason, o.discovery, a.name, a.sector, a.location
    from opportunities o join accounts a on a.pipeline_id=o.pipeline_id and a.id=o.account_id where ${which} ${cond} order by o.score desc nulls last, o.updated_at desc limit 2000`, args);
  const group = (list, key) => { const m = {}; list.forEach(x => { (m[x[key]] = m[x[key]] || []).push(x); }); return m; };
  const out = await exclusionCheck(q), [st, ta, si] = [
    group(await q(`select o.id opp, s.name nombre, s.title cargo, s.role rol, s.verified verificado, s.email, s.profile_url perfil, s.do_not_contact baja, (select domain from accounts a where a.id=s.account_id) dominio from stakeholders s join opportunities o on o.pipeline_id=s.pipeline_id and o.account_id=s.account_id where ${which} ${cond}`, args), 'opp'),
    group(await q(`select opportunity_id opp, id, title texto, due_on::text fecha, false hecha from commercial_tasks o where done_at is null and opportunity_id is not null ${cond}`, args), 'opp'),
    group(await q(`select opportunity_id opp, title titulo, relevant relevante, not seen nueva from opportunity_signals o where relevant ${cond}`, args), 'opp')
  ];
  return rows.map(r => {
    const o = { id: r.id, pipelineId: r.pipeline_id, nombre: r.name, sector: r.sector, lugar: r.location, etapa: r.stage, prioridad: r.priority, score: r.score, confianza: r.confidence, elegible: r.eligibility, porQueAhora: r.why_now, hipotesis: r.need_hypothesis, seguimiento: r.next_follow_up, ultimaInteraccion: r.last_interaction_at, investigadaEn: r.researched_at, creada: r.created_at, origen: r.origin, motivoCierre: r.close_reason, senalInicial: r.researched_at ? null : ((r.discovery || {}).senal || {}).hecho || null, stakeholders: (st[r.id] || []).filter(s => !out(s, s.dominio)).map(({ email, perfil, baja, dominio, opp, ...s }) => s), tareas: ta[r.id] || [], senales: si[r.id] || [] };
    return { ...o, siguiente: core.nextAction(o) };
  });
}

const home = () => db.tx(async q => {
  const pipes = await q(`select p.id, p.name, p.description, p.color, p.status, p.stages, v.version as mission_version, v.mission from pipelines p join pipeline_missions m on m.pipeline_id=p.id left join pipeline_mission_versions v on v.pipeline_id=p.id and v.id=m.active_version_id order by p.created_at`);
  const counts = Object.fromEntries((await q(COUNTS, [core.ACTIVE_RELATION])).map(c => [c.pipeline_id, c]));
  const live = pipes.filter(p => p.status !== 'archivado'), ids = new Set(live.map(p => p.id));
  const opps = (await openOpportunities(q)).filter(o => ids.has(o.pipelineId));
  const slim = o => ({ id: o.id, pipelineId: o.pipelineId, nombre: o.nombre, sector: o.sector, etapa: o.etapa, prioridad: o.prioridad, score: o.score, confianza: o.confianza, porQueAhora: o.porQueAhora || o.hipotesis, contacto: o.stakeholders.find(s => s.verificado) || null, siguiente: o.siguiente });
  const loose = await q("select t.id, t.pipeline_id, t.title, t.due_on::text from commercial_tasks t where t.done_at is null and t.opportunity_id is null and (t.due_on is null or t.due_on <= current_date + 1) order by t.due_on nulls last limit 50");
  const activity = await q('select a.id, a.pipeline_id, a.action, a.summary, a.at from audit_logs a order by a.at desc, a.id desc limit 12');
  const acciones = opps.filter(o => o.siguiente && o.siguiente.urgencia >= 2).sort((a, b) => b.siguiente.urgencia - a.siguiente.urgencia || (b.score || 0) - (a.score || 0));
  return {
    pipelines: pipes.map(({ mission, ...p }) => {
      const c = { ...NO_COUNTS, ...(counts[p.id] || {}) }; delete c.pipeline_id;
      const own = opps.filter(o => o.pipelineId === p.id).map(o => ({ ...o, actualizada: null }));
      return { ...p, counts: c, brief: weekly(own, mission) };
    }),
    enCurso: await q("select r.pipeline_id, r.id from research_runs r join pipelines p on p.id=r.pipeline_id where r.status='en_curso' and p.status='activo'"),
    acciones: acciones.slice(0, 50).map(slim), prioritarias: opps.filter(o => o.prioridad === 'prioritaria').slice(0, 6).map(slim), tareas: loose, actividad: activity
  };
});
function weekly(own, mission) { const b = core.weeklyBrief(own, mission), by = Object.fromEntries(own.map(o => [o.id, o])); return { nuevas: b.nuevas, seguimientos: b.seguimientos.length, destacadas: b.destacadas.map(id => ({ id, nombre: by[id].nombre, porQueAhora: by[id].porQueAhora || by[id].hipotesis, score: by[id].score, confianza: by[id].confianza })) }; }

const getPipeline = pid => db.tx(async q => {
  const p = await pipelineRow(q, pid);
  const [m] = await q('select brief, rev, active_version_id from pipeline_missions where pipeline_id=$1', [p.id]);
  const versions = await q('select id, version, origin, created_by, created_at, approved_at, approved_by from pipeline_mission_versions where pipeline_id=$1 order by version desc limit 50', [p.id]);
  const [latest] = await q('select id, version, mission, origin, approved_at from pipeline_mission_versions where pipeline_id=$1 order by version desc limit 1', [p.id]);
  const [active] = m.active_version_id ? await q('select id, version, mission from pipeline_mission_versions where pipeline_id=$1 and id=$2', [p.id, m.active_version_id]) : [];
  const [acc] = await q("select count(*)::int total, count(*) filter (where origin='argos_v1')::int v1 from accounts where pipeline_id=$1", [p.id]);
  const usage = await q('select kind, calls, searches, input_tokens::float8 input_tokens, output_tokens::float8 output_tokens from usage_metrics where pipeline_id=$1 and month=$2', [p.id, month()]);
  const batches = await q('select id, source, status, stats, created_at from migration_batches where pipeline_id=$1 order by created_at desc limit 10', [p.id]);
  return { pipeline: p, brief: { ...core.EMPTY_BRIEF, ...m.brief }, rev: m.rev, versions, latest: latest || null, active: active || null, cuentas: acc, usage, batches };
});
const getVersion = (pid, id) => db.tx(async q => { const [v] = await q('select id, version, mission, brief, origin, created_at, approved_at from pipeline_mission_versions where pipeline_id=$1 and id=$2', [uuid(pid), uuid(id)]); if (!v) throw fail(404, 'Versión no encontrada'); return v; });
const listOpportunities = (pid, closed) => db.tx(async q => { await pipelineRow(q, pid); return { oportunidades: await openOpportunities(q, pid, closed) }; });
const listAccounts = (pid, { search, offset }) => db.tx(async q => {
  await pipelineRow(q, pid); const s = '%' + core.normName(text(search, 100)).replace(/[%_\\]/g, '') + '%', off = Math.max(0, parseInt(offset, 10) || 0);
  const rows = await q(`select a.id, a.name, a.website, a.location, a.sector, a.employees, a.revenue_eur::float8 revenue_eur, a.origin, a.dismissed, count(*) over()::int total, (select max(researched_at) from account_research r where r.pipeline_id=a.pipeline_id and r.account_id=a.id) researched_at
    from accounts a where a.pipeline_id=$1 and a.name_key like $2 order by a.dismissed, a.name limit 50 offset $3`, [pid, s, off]);
  return { cuentas: rows.map(({ total, ...r }) => r), total: rows.length ? rows[0].total : 0 };
});

// --- Configurador y misión --------------------------------------------------------
const saveBrief = (actor, b) => db.tx(async q => {
  const p = await pipelineRow(q, b.pipelineId, true), brief = core.cleanBrief(b.brief);
  const rows = await q('update pipeline_missions set brief=$2, rev=rev+1, updated_at=now() where pipeline_id=$1 and rev=$3 returning rev', [p.id, JSON.stringify(brief), Number(b.rev) || 0]);
  if (!rows.length) throw fail(409, 'Este pipeline se ha modificado en otra ventana. Recarga para ver la última versión.');
  if (brief.nombre && brief.nombre !== p.name) {
    if ((await q("select 1 from pipelines where lower(name)=lower($1) and id<>$2 and status<>'archivado'", [brief.nombre, p.id])).length) throw fail(409, 'Ya existe un pipeline con ese nombre');
    await q('update pipelines set name=$2, updated_at=now() where id=$1', [p.id, brief.nombre.slice(0, 120)]);
  }
  return { rev: rows[0].rev };
});

async function insertVersion(q, actor, pid, { mission, brief, origin, promptVersion, model }) {
  await q('select 1 from pipeline_missions where pipeline_id=$1 for update', [pid]);
  const [n] = await q('select coalesce(max(version),0)+1 v from pipeline_mission_versions where pipeline_id=$1', [pid]);
  const [v] = await q('insert into pipeline_mission_versions (pipeline_id, version, mission, brief, origin, prompt_version, model, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id, version, mission, origin, approved_at', [pid, n.v, JSON.stringify(core.normalizeMission(mission)), JSON.stringify(brief), origin, promptVersion || null, model || null, actor]);
  await audit(q, actor, pid, 'mision.version', `Misión v${v.version} preparada (${{ ia: 'con IA', reglas: 'con tus respuestas', usuario: 'editada a mano', importada: 'importada' }[origin]})`, v.id);
  return v;
}
const saveMission = (actor, b) => db.tx(async q => {
  const p = await pipelineRow(q, b.pipelineId, true); const [m] = await q('select brief from pipeline_missions where pipeline_id=$1', [p.id]);
  return insertVersion(q, actor, p.id, { mission: b.mission, brief: m.brief, origin: 'usuario' });
});
// Aprobar es siempre una decisión del usuario: ninguna otra función fija la versión activa.
const approveMission = (actor, b) => db.tx(async q => {
  const p = await pipelineRow(q, b.pipelineId, true);
  const [v] = await q('select id, version, mission from pipeline_mission_versions where pipeline_id=$1 and id=$2', [p.id, uuid(b.versionId)]);
  if (!v) throw fail(404, 'Versión no encontrada');
  const problems = core.missionProblems(v.mission); if (problems.length) throw fail(422, problems.join('. '));
  await q('update pipeline_mission_versions set approved_by=$3, approved_at=now() where pipeline_id=$1 and id=$2 and approved_at is null', [p.id, v.id, actor]);
  await q('update pipeline_missions set active_version_id=$2, updated_at=now() where pipeline_id=$1', [p.id, v.id]);
  if (p.status === 'borrador') await q("update pipelines set status='activo', updated_at=now() where id=$1", [p.id]);
  await audit(q, actor, p.id, 'mision.aprobar', `Misión v${v.version} aprobada`, v.id);
  return { ok: true, version: v.version };
});

async function runAssistant(actor, pid, kind, input, file, meter = 'asistente') {
  if (!ai.configured()) throw fail(503, 'La ayuda de IA no está conectada (falta OPENAI_API_KEY en Vercel)');
  await db.tx(async q => {
    await pipelineRow(q, pid);
    const [m] = await q('select v.mission from pipeline_missions m left join pipeline_mission_versions v on v.pipeline_id=m.pipeline_id and v.id=m.active_version_id where m.pipeline_id=$1', [pid]);
    const max = ((m.mission || {}).presupuesto || core.DEFAULT_BUDGET).tokensMes;
    if ((await usageRow(q, pid)).tokens >= max) throw fail(429, 'Este pipeline ha agotado su presupuesto de IA del mes');
  });
  const p = prompts[kind]; let r;
  try { r = await ai.structured({ ...p.build(input), schema: p.schema, effort: p.effort, file }); }
  catch (e) { console.error('[argos2] ia', kind, e.status || '', e.message); throw fail(502, ai.explain(e)); }
  await db.tx(q => addUsage(q, pid, meter, 0, r.usage));
  if (r.error) throw fail(502, r.error);
  return { data: r.data, model: r.model, promptVersion: p.version };
}
const currentBrief = pid => db.tx(async q => { await pipelineRow(q, pid); return (await q('select brief from pipeline_missions where pipeline_id=$1', [pid]))[0].brief; });

async function suggest(actor, b) {
  const pid = uuid(b.pipelineId), brief = await currentBrief(pid), { data } = await runAssistant(actor, pid, 'suggest', brief);
  return { sugerencias: (data.sugerencias || []).slice(0, 12), ambiguedades: (data.ambiguedades || []).slice(0, 6), preguntas: (data.preguntas || []).slice(0, 3) };
}
async function generateMission(actor, b) {
  const pid = uuid(b.pipelineId), brief = await currentBrief(pid), missing = core.briefMissing(brief);
  if (missing.length) throw fail(422, 'Completa antes: ' + missing.map(k => core.BRIEF_REQUIRED[k]).join(', '));
  const base = core.missionFromBrief(brief);
  let v;
  if (b.sinIA) v = { mission: base, origin: 'reglas' };
  else {
    const r = await runAssistant(actor, pid, 'mission', brief), sum = Object.values(r.data.scoring || {}).reduce((a, x) => a + x, 0);
    v = { mission: { ...r.data, scoring: sum === 100 ? r.data.scoring : core.DEFAULT_WEIGHTS, cadencia: base.cadencia, presupuesto: base.presupuesto, umbrales: base.umbrales }, origin: 'ia', promptVersion: r.promptVersion, model: r.model };
  }
  return db.tx(q => insertVersion(q, actor, pid, { ...v, brief }));
}
async function readDocument(actor, b) {
  const pid = uuid(b.pipelineId), name = text(b.name, 200, 'el nombre del archivo');
  if (b.dataUrl) {
    if (!/^data:application\/pdf;base64,[A-Za-z0-9+/=]+$/.test(b.dataUrl)) throw fail(400, 'Solo se admiten PDF, Word, PowerPoint o texto');
    if (b.dataUrl.length > 4.2e6) throw fail(413, 'El PDF supera los 3 MB');
    return (await runAssistant(actor, pid, 'document', {}, { name, dataUrl: b.dataUrl })).data;
  }
  return (await runAssistant(actor, pid, 'document', { texto: text(b.text, 60000, 'el texto del documento') })).data;
}

// --- Reutilizar configuraciones ------------------------------------------------------
// Solo viaja la configuración: nunca cuentas, personas ni actividad.
const exportConfig = pid => db.tx(async q => {
  const p = await pipelineRow(q, pid); const [m] = await q('select brief, active_version_id from pipeline_missions where pipeline_id=$1', [p.id]);
  const [v] = await q('select mission from pipeline_mission_versions where pipeline_id=$1 order by (id=$2) desc nulls last, version desc limit 1', [p.id, m.active_version_id]);
  return { formato: 'argos2-config', version: 1, pipelines: [{ nombre: p.name, descripcion: p.description, color: p.color, brief: m.brief, mission: v ? v.mission : null }] };
});
const importConfig = (actor, b) => db.tx(async q => {
  const f = b.config || {}; if (f.formato !== 'argos2-config' || !Array.isArray(f.pipelines) || !f.pipelines.length || f.pipelines.length > 20) throw fail(400, 'El archivo no es una configuración de Argos 2.0');
  const out = [];
  for (const c of f.pipelines) {
    const p = await insertPipeline(q, actor, { name: c.nombre, description: c.descripcion, color: c.color, brief: c.brief });
    if (c.mission) await insertVersion(q, actor, p.id, { mission: c.mission, brief: core.cleanBrief({ ...(c.brief || {}), nombre: p.name }), origin: 'importada' });
    out.push({ id: p.id, name: p.name });
  }
  return { pipelines: out };
});
const duplicate = async (actor, b) => { const c = await exportConfig(b.pipelineId); c.pipelines[0].nombre = text(b.name, 120, 'el nombre del nuevo pipeline'); return importConfig(actor, { config: c }); };

// --- Gobernanza ------------------------------------------------------------------------
const auditLog = pid => db.tx(async q => ({ registro: await q(`select id, pipeline_id, actor, action, summary, at from audit_logs ${pid ? 'where pipeline_id=$1' : ''} order by at desc, id desc limit 100`, pid ? [uuid(pid)] : []) }));
const exclusionKey = (kind, v) => {
  const s = text(v, 300, 'el dato a excluir').toLowerCase();
  if (kind === 'email' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) return s;
  if (kind === 'dominio') { const d = core.domainOf(/^https?:/.test(s) ? s : 'https://' + s); if (d.includes('.')) return d; }
  if (kind === 'perfil') { const k = core.urlKey(/^https?:/.test(s) ? s : 'https://' + s); if (/^([a-z]{2,3}\.)?linkedin\.com\/in\//.test(k)) return k.replace(/^[a-z]{2,3}\.linkedin/, 'linkedin').split('?')[0]; }
  throw fail(400, 'El dato no tiene un formato válido');
};
const listExclusions = () => db.tx(async q => ({ exclusiones: await q('select id, kind, value_key, reason, created_at from contact_exclusions order by created_at desc limit 500') }));
const addExclusion = (actor, b) => db.tx(async q => {
  await q('insert into contact_exclusions (kind, value_key, reason) values ($1,$2,$3) on conflict (kind, value_key) do nothing', [b.kind, exclusionKey(b.kind, b.value), text(b.reason, 300)]);
  await audit(q, actor, null, 'exclusion.crear', 'Baja de contacto registrada para todos los pipelines'); return { ok: true };
});
const removeExclusion = (actor, b) => db.tx(async q => { await q('delete from contact_exclusions where id=$1', [uuid(b.id)]); await audit(q, actor, null, 'exclusion.quitar', 'Baja de contacto retirada'); return { ok: true }; });

module.exports = { changeStage, exclusionCheck, runAssistant, usageRow, addUsage, fail, uuid, text, clean, audit, pipelineRow, exclusionKey, createPipeline, updatePipeline, home, getPipeline, getVersion, listOpportunities, listAccounts, saveBrief, saveMission, approveMission, suggest, generateMission, readDocument, exportConfig, importConfig, duplicate, auditLog, listExclusions, addExclusion, removeExclusion };
