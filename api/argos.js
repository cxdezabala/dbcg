// Argos — radar de PyMEs de DBCG. Una sola función (límite de 12 funciones
// del plan Hobby de Vercel) con acciones:
//   GET  ?action=status            estado de sesión y conectores (público, sin datos)
//   GET  ?action=data              empresas, inscripciones, ajustes, log (sesión)
//   GET  ?action=tick              cron diario: envía pasos de secuencia vencidos
//                                  y ejecuta el motor de búsqueda (cosecha,
//                                  verificación, vigilancia) con presupuesto de tiempo
//   POST {action:'save-companies', companies[]}  · {action:'delete-companies', ids[]}
//   POST {action:'save-settings', settings}
//   POST {action:'save-enrollments', enrollments[]} · {action:'delete-enrollments', ids[]}
//   POST {action:'suppress', email}
//   POST {action:'research', company}            investigación IA con fuentes
//   POST {action:'engine-search', provinciaId, sectorId}  motor: buscar en una zona concreta
//   POST {action:'engine-enrich', provinciaId?, sectorId?, ids?}  investigar empresas de la base
//   POST {action:'engine-step'}                   motor: siguiente paso del plan automático
//   POST {action:'engine-harvest', segmentId}     motor: buscar candidatas de un segmento
//   POST {action:'engine-verify', ids?}           motor: verificar cifras y clasificar
//   POST {action:'engine-watch', ids?}            motor: vigilar BORME/prensa
//   POST {action:'candidates-accept', ids[]} · {action:'candidates-reject', ids[]}
//   POST {action:'engine-source', url, activa}    activar/desactivar una fuente descubierta
//   POST {action:'find-contacts', company}       Hunter + Apollo
//   POST {action:'verify-email', email}
//   POST {action:'personalize', template, company, contact, sender, service}
//   POST {action:'send-email', to, subject, text, companyId}
// Todo salvo status y tick exige la sesión del asesor (misma cookie que
// Telos Advisor). Los datos de contactos nunca viven en el HTML.

const { getSession } = require('./_lib/session');
const store = require('./_lib/argos-store');
const ai = require('./_lib/argos-ai');
const contacts = require('./_lib/argos-contacts');
const mail = require('./_lib/argos-mail');
const engine = require('./_lib/argos-engine');
const SRC = require('../argos/sources.js');

const MAX_BATCH = 500;

function bad(res, code, msg) { res.status(code).json({ error: msg }); }

async function tick(req, res) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && req.headers['authorization'] !== `Bearer ${cronSecret}`) return bad(res, 401, 'No autorizado');
  const started = Date.now();
  const out = { ok: true, sent: 0 };
  if (mail.configured()) out.sent = await sendDue();
  else out.note = 'Envío no configurado';
  // Motor de búsqueda: lo que quepa en el tiempo restante de la función.
  if (ai.configured() && store.available()) {
    try { out.motor = await engine.runScheduled(started + 270000); }
    catch (err) { console.error('[argos] motor', err); out.motor = { error: err.message }; }
  } else out.motor = { activo: false, note: 'Requiere OPENAI_API_KEY y KV' };
  res.status(200).json(out);
}

async function sendDue() {
  const now = Date.now();
  const suppressed = new Set((await store.getSuppressed()).map(e => e.toLowerCase()));
  const enrollments = await store.listEnrollments();
  let sent = 0; const changed = [];
  for (const en of enrollments) {
    if (!en.autoSend || en.paused || en.replied || !en.contactEmail) continue;
    if (suppressed.has(en.contactEmail.toLowerCase())) { en.paused = true; changed.push(en); continue; }
    // Un solo paso por inscripción y día, en orden.
    const step = (en.steps || []).find(s => s.status === 'pendiente' || s.status === 'aprobado');
    if (!step || new Date(step.due).getTime() > now) continue;
    if (en.requireApproval && step.status !== 'aprobado') continue;
    try {
      const r = await mail.send({ to: en.contactEmail, subject: step.asunto, text: step.cuerpo });
      step.status = 'enviado'; step.sentAt = new Date().toISOString(); step.messageId = r.id;
      sent++;
      await store.appendLog({ tipo: 'email', companyId: en.companyId, to: en.contactEmail, asunto: step.asunto, auto: true });
    } catch (err) {
      step.error = err.message;
      await store.appendLog({ tipo: 'error', companyId: en.companyId, detalle: err.message });
    }
    changed.push(en);
  }
  await store.putEnrollments(changed);
  return sent;
}

async function handlePost(req, res) {
  const body = req.body || {};
  const a = body.action;
  try {
    switch (a) {
      case 'save-companies': {
        const list = (body.companies || []).slice(0, MAX_BATCH).filter(c => c && c.id);
        // Fusiona con lo guardado: el motor puede haber añadido eventos de
        // vigilancia o hechos nuevos desde que el navegador cargó los datos.
        const stored = Object.fromEntries((await store.listCompanies()).map(c => [c.id, c]));
        await store.putCompanies(list.map(c => SRC.mergeCompany(stored[c.id], c)));
        return res.status(200).json({ ok: true, saved: list.length });
      }
      case 'delete-companies':
        await store.deleteCompanies((body.ids || []).slice(0, MAX_BATCH));
        return res.status(200).json({ ok: true });
      case 'save-settings':
        await store.setSettings(body.settings || {});
        return res.status(200).json({ ok: true });
      case 'save-enrollments': {
        const list = (body.enrollments || []).slice(0, MAX_BATCH).filter(e => e && e.companyId);
        await store.putEnrollments(list);
        return res.status(200).json({ ok: true });
      }
      case 'delete-enrollments':
        await store.deleteEnrollments((body.ids || []).slice(0, MAX_BATCH));
        return res.status(200).json({ ok: true });
      case 'suppress': {
        const list = await store.getSuppressed();
        const e = String(body.email || '').trim().toLowerCase();
        if (e && !list.includes(e)) list.push(e);
        await store.setSuppressed(list);
        return res.status(200).json({ ok: true, suppressed: list });
      }
      case 'research': {
        if (!ai.configured()) return bad(res, 503, 'OPENAI_API_KEY no configurada');
        if (!body.company || !body.company.name) return bad(res, 400, 'Falta la empresa');
        const r = await ai.research(body.company);
        await store.appendLog({ tipo: 'investigacion', companyId: body.company.id, empresa: body.company.name });
        return res.status(200).json({ research: r });
      }
      case 'engine-step': {
        if (!ai.configured()) return bad(res, 503, 'OPENAI_API_KEY no configurada');
        if (!store.available()) return bad(res, 503, 'El motor necesita Vercel KV');
        return res.status(200).json(await engine.step());
      }
      case 'engine-enrich': {
        if (!ai.configured()) return bad(res, 503, 'OPENAI_API_KEY no configurada en Vercel');
        if (!store.available()) return bad(res, 503, 'El motor necesita Vercel KV');
        // Una empresa por llamada: cada investigación tarda 1-3 min y Vercel corta a los 300 s.
        return res.status(200).json(await engine.enrichCompanies({ provinciaId: String(body.provinciaId || ''), sectorId: String(body.sectorId || ''), limit: 1, ids: Array.isArray(body.ids) ? body.ids.slice(0, 1) : null, manual: true }));
      }
      case 'engine-search': {
        if (!ai.configured()) return bad(res, 503, 'OPENAI_API_KEY no configurada en Vercel');
        if (!store.available()) return bad(res, 503, 'El motor necesita Vercel KV');
        return res.status(200).json(await engine.searchArea(String(body.provinciaId || ''), String(body.sectorId || '')));
      }
      case 'engine-harvest': {
        if (!ai.configured()) return bad(res, 503, 'OPENAI_API_KEY no configurada');
        if (!store.available()) return bad(res, 503, 'El motor necesita Vercel KV');
        return res.status(200).json(await engine.harvestSegment(String(body.segmentId || '')));
      }
      case 'engine-verify': {
        if (!ai.configured()) return bad(res, 503, 'OPENAI_API_KEY no configurada');
        if (!store.available()) return bad(res, 503, 'El motor necesita Vercel KV');
        return res.status(200).json(await engine.verifyPending((body.ids || []).slice(0, 12)));
      }
      case 'engine-watch': {
        if (!ai.configured()) return bad(res, 503, 'OPENAI_API_KEY no configurada');
        if (!store.available()) return bad(res, 503, 'El motor necesita Vercel KV');
        return res.status(200).json(await engine.watchCompanies((body.ids || []).slice(0, 5), { deadline: Date.now() + 240000 }));
      }
      case 'candidates-accept': {
        const ids = new Set((body.ids || []).slice(0, MAX_BATCH));
        const cands = (await store.listCandidates()).filter(k => ids.has(k.id));
        const overrides = body.overrides || {};
        const companies = cands.map(k => SRC.candidateToCompany(k, (overrides[k.id] || {}).sector, (overrides[k.id] || {}).provincia));
        await store.putCompanies(companies);
        cands.forEach(k => { k.estado = 'aceptada'; k.aceptadaEn = new Date().toISOString(); k.companyId = k.id; });
        await store.putCandidates(cands);
        return res.status(200).json({ ok: true, companies });
      }
      case 'candidates-reject': {
        const ids = new Set((body.ids || []).slice(0, MAX_BATCH));
        const cands = (await store.listCandidates()).filter(k => ids.has(k.id));
        // Se conservan como descartadas para que el motor no las vuelva a proponer.
        cands.forEach(k => { k.estado = 'descartada'; k.descartadaEn = new Date().toISOString(); });
        await store.putCandidates(cands);
        return res.status(200).json({ ok: true });
      }
      case 'engine-source': {
        const e = await store.getEngine();
        (e.fuentesDescubiertas || []).forEach(f => { if (f.url === body.url) f.activa = !!body.activa; });
        await store.setEngine(e);
        return res.status(200).json({ ok: true });
      }
      case 'find-contacts': {
        const cfg = contacts.configured();
        if (!cfg.hunter && !cfg.apollo) return bad(res, 503, 'Configura HUNTER_API_KEY y/o APOLLO_API_KEY');
        return res.status(200).json(await contacts.findContacts(body.company || {}));
      }
      case 'verify-email':
        return res.status(200).json(await contacts.hunterVerify(String(body.email || '')));
      case 'personalize': {
        if (!ai.configured()) return bad(res, 503, 'OPENAI_API_KEY no configurada');
        return res.status(200).json(await ai.personalize(body));
      }
      case 'send-email': {
        const to = String(body.to || '').trim();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return bad(res, 400, 'Email no válido');
        const suppressed = (await store.getSuppressed()).map(e => e.toLowerCase());
        if (suppressed.includes(to.toLowerCase())) return bad(res, 409, 'Este contacto pidió no recibir más comunicaciones');
        const r = await mail.send({ to, subject: String(body.subject || '').slice(0, 200), text: String(body.text || '').slice(0, 10000) });
        await store.appendLog({ tipo: 'email', companyId: body.companyId, to, asunto: body.subject, auto: false });
        return res.status(200).json({ ok: true, id: r.id });
      }
      default:
        return bad(res, 400, 'Acción desconocida');
    }
  } catch (err) {
    console.error('[argos]', a, err);
    return bad(res, 502, err.message || 'Error');
  }
}

module.exports = async function handler(req, res) {
  if (req.query && req.query.v === '2') return require('./_lib/argos2/handler')(req, res); // Argos 2.0 (ver ARGOS_V2_ARCHITECTURE.md §4.1)
  res.setHeader('Cache-Control', 'no-store');
  const action = (req.query && req.query.action) || '';
  if (req.method === 'GET' && action === 'tick') return tick(req, res);
  const session = getSessionSafe(req);
  if (req.method === 'GET' && action === 'status') {
    return res.status(200).json({
      authed: !!session,
      email: session ? session.email : null,
      connectors: session ? {
        kv: store.available(), anthropic: ai.configured(), ia: ai.configured(), provider: ai.PROVIDER, model: ai.MODEL,
        ...contacts.configured(), resend: mail.configured()
      } : null
    });
  }
  if (!session) return bad(res, 401, 'No autenticado');
  if (req.method === 'GET' && action === 'data') {
    const [companies, enrollments, settings, suppressed, log, candidates, engineState] = await Promise.all([
      store.listCompanies(), store.listEnrollments(), store.getSettings(), store.getSuppressed(), store.getLog(), store.listCandidates(), store.getEngine()
    ]);
    return res.status(200).json({ companies, enrollments, settings, suppressed, log: log.slice(0, 100), candidates, engine: engineState });
  }
  if (req.method === 'POST') return handlePost(req, res);
  return bad(res, 405, 'Método no permitido');
};

function getSessionSafe(req) {
  try { return getSession(req); } catch { return null; }
}
