// API de Argos 2.0. Llega aquí desde api/argos.js (?v=2) a través de /api/argos-v2.
//   GET  ?action=status|home|pipeline|version|opportunities|opportunity|runs|tasks|accounts|audit|exclusions|export|v1-preview|v1-backup
//   POST { action, ... }  ver ACTIONS
// Todo exige sesión del Advisor, con las mismas credenciales que el Argos original.
// ARGOS2_USERS es opcional: si se define, solo entran los emails de esa lista.
const { getSession } = require('../session');
const db = require('./db');
const ai = require('./ai');
const S = require('./service');
const E = require('./engine');
const R = require('./relations');
const V1 = require('./v1-import');

const allowed = () => new Set(String(process.env.ARGOS2_USERS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean));
function session(req) { try { return getSession(req); } catch { return null; } }

const ACTIONS = {
  'db-migrate': async actor => { const m = await db.migrate(); if (m.length) await db.tx(q => S.audit(q, actor, null, 'base.migrar', 'Base de datos preparada: ' + m.join(', '))); return { aplicadas: m }; },
  'pipeline-create': S.createPipeline, 'pipeline-update': S.updatePipeline, 'pipeline-duplicate': S.duplicate, 'config-import': S.importConfig,
  'brief-save': S.saveBrief, 'assist-suggest': S.suggest, 'assist-document': S.readDocument,
  'mission-generate': S.generateMission, 'mission-save': S.saveMission, 'mission-approve': S.approveMission,
  'exclusion-add': S.addExclusion, 'exclusion-remove': S.removeExclusion,
  'research-start': E.start, 'research-one': E.startOne, 'research-cancel': E.cancel, 'engine-tick': () => E.tick(), 'opportunity-decide': E.decide,
  'opportunity-create': R.createOpportunity, 'stage-move': R.moveStage, 'opportunity-update': R.updateOpportunity, 'interaction-add': R.addInteraction, 'interaction-delete': R.deleteInteraction,
  'task-add': R.addTask, 'task-done': R.doneTask, 'task-delete': R.deleteTask, 'stakeholder-save': R.saveStakeholder, 'stakeholder-optout': R.optOut, 'stakeholder-delete': R.deleteStakeholder,
  'draft-generate': R.generateDraft, 'draft-save': R.saveDraft, 'draft-copied': R.copiedDraft, 'draft-sent': R.sentDraft, 'draft-discard': R.discardDraft, 'reply-register': R.registerReply,
  'v1-start': V1.start, 'v1-step': V1.step, 'v1-revert': V1.revert
};
const READS = {
  home: () => S.home(), pipeline: q => S.getPipeline(q.id), version: q => S.getVersion(q.id, q.versionId), opportunities: q => S.listOpportunities(q.id, q.closed === '1'), opportunity: q => E.getOpportunity(q.id, q.oppId), runs: q => E.runs(q.id), tasks: q => R.listTasks(q.id), accounts: q => S.listAccounts(q.id, q),
  audit: q => S.auditLog(q.id), exclusions: () => S.listExclusions(), export: q => S.exportConfig(q.id), 'v1-preview': () => V1.preview(), 'v1-backup': q => V1.backup(q.part, q.offset)
};

function sameOrigin(req) {
  const o = req.headers.origin; if (!o) return false;
  try { return new URL(o).host === (req.headers['x-forwarded-host'] || req.headers.host); } catch { return false; }
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const query = req.query || {}, send = (c, b) => res.status(c).json(b);
  try {
    const s = session(req), users = allowed(), ok = !!(s && s.email && (!users.size || users.has(String(s.email).toLowerCase())));
    if (req.method === 'GET' && query.action === 'status') {
      if (!ok) return send(200, { authed: false, forbidden: !!s });
      const base = db.configured();
      return send(200, { authed: true, email: s.email, ia: ai.configured(), base, pendientes: base ? await db.pending() : [], v1: !!process.env.KV_REST_API_URL, entorno: process.env.VERCEL_ENV || 'local', version: (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7) });
    }
    if (!s) return send(401, { error: 'No autenticado' });
    if (!ok) return send(403, { error: 'Tu usuario no tiene acceso a Argos 2.0' });
    if (req.method === 'GET') { const f = Object.hasOwn(READS, query.action) && READS[query.action]; return f ? send(200, await f(query)) : send(404, { error: 'Acción desconocida' }); }
    if (req.method !== 'POST') return send(405, { error: 'Método no permitido' });
    if (!/^application\/json/i.test(req.headers['content-type'] || '') || !sameOrigin(req)) return send(403, { error: 'Origen no permitido' });
    const b = req.body; if (!b || typeof b !== 'object' || Array.isArray(b)) return send(400, { error: 'Petición no válida' });
    const f = Object.hasOwn(ACTIONS, b.action) && ACTIONS[b.action];
    return f ? send(200, await f(s.email, S.clean(b))) : send(404, { error: 'Acción desconocida' });
  } catch (e) {
    if (e.expose) return send(e.status, { error: e.message });
    console.error('[argos2]', e.code || '', e.message);
    if (e.code === '42P01' || e.code === '3F000') return send(503, { error: 'La base de datos aún no está preparada' });
    if (e.code === '23505') return send(409, { error: 'Ese dato ya existe' });
    return send(e.status || 500, { error: e.status ? e.message : 'No se ha podido completar la operación' });
  }
};
