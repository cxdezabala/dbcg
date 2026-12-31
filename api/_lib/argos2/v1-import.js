// Migración controlada desde Argos v1 (Vercel KV). KV solo se LEE.
// Los errores de lectura se propagan: una lectura fallida nunca parece «vacío».
const core = require('../../../argos2/core.js');
const db = require('./db');
const S = require('./service');

const KEYS = { empresas: 'argos:companies', secuencias: 'argos:enrollments', candidatas: 'argos:candidates' };
const JSONS = { ajustes: 'argos:settings', bajas: 'argos:suppressed', registro: 'argos:log', motor: 'argos:engine' };
const PAGE = 100, REUSE_DAYS = 180;
let testKv;
function kv() {
  if (testKv) return testKv;
  if (!process.env.KV_REST_API_URL) throw S.fail(503, 'Argos original no tiene datos accesibles desde este entorno (falta Vercel KV)');
  return require('@vercel/kv').kv;
}
const hash = async key => Object.values((await kv().hgetall(key)) || {}).map(v => typeof v === 'string' ? JSON.parse(v) : v);
const byId = (a, b) => String(a.id || a.companyId) < String(b.id || b.companyId) ? -1 : 1;

// Copia de seguridad por páginas (Vercel limita cada respuesta a unos 4,5 MB).
async function backup(part, offset) {
  if (JSONS[part]) return { datos: await kv().get(JSONS[part]), siguiente: null };
  if (!KEYS[part]) throw S.fail(400, 'Parte desconocida');
  const all = (await hash(KEYS[part])).sort(byId), off = Math.max(0, parseInt(offset, 10) || 0);
  return { datos: all.slice(off, off + PAGE), total: all.length, siguiente: off + PAGE < all.length ? off + PAGE : null };
}
const PARTS = [...Object.keys(KEYS), ...Object.keys(JSONS)];

// Etapa v1 -> v2. Solo una relación comercial real se convierte en oportunidad.
const STAGE = { contactada: 'aproximacion', conversacion: 'conversacion', reunion: 'reunion', propuesta: 'propuesta', ganada: 'ganada' };
function stageOf(c, en) {
  const s = c.pipeline && c.pipeline.stage; if (STAGE[s]) return STAGE[s];
  if (s === 'descartada') return null;
  if (en && en.replied) return 'conversacion';
  return en && (en.steps || []).some(x => ['enviado', 'hecho'].includes(x.status)) ? 'aproximacion' : null;
}
const n = v => { const x = Number(v); return v == null || v === '' || !Number.isFinite(x) || x < 0 ? null : x; };
const int = v => { const x = n(v); return x == null || x > 2e9 ? null : Math.round(x); };
const date = v => { const d = new Date(v || NaN); return isNaN(d) ? null : d.toISOString(); };
const web = v => core.safeUrl(/^https?:/i.test(v || '') ? v : v ? 'https://' + v : '');
function domainKey(c) { const k = core.orgKeys({ nombre: c.name, web: web(c.web) }).find(x => x.startsWith('d:')); return k ? k.slice(2) : null; }
const taxId = v => { const s = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return /^[A-Z]\d{7}[0-9A-J]$/.test(s) ? s : null; };

async function preview() {
  const [empresas, secuencias, bajas] = await Promise.all([hash(KEYS.empresas), hash(KEYS.secuencias), kv().get(JSONS.bajas)]);
  const en = Object.fromEntries(secuencias.map(e => [e.companyId, e]));
  return { empresas: empresas.length, conRelacion: empresas.filter(c => stageOf(c, en[c.id])).length, descartadas: empresas.filter(c => (c.pipeline || {}).stage === 'descartada').length, investigadas: empresas.filter(c => c.research).length, bajas: (bajas || []).length };
}

async function start(actor, b) {
  const p = await preview();
  return db.tx(async q => {
    const pl = await S.pipelineRow(q, b.pipelineId, true);
    const [open] = await q("select id from migration_batches where pipeline_id=$1 and source='argos_v1' and status='en_curso'", [pl.id]);
    if (open) return { batchId: open.id, total: p.empresas, reanudada: true };
    const [m] = await q("insert into migration_batches (pipeline_id, source, created_by) values ($1,'argos_v1',$2) returning id", [pl.id, actor]);
    await S.audit(q, actor, pl.id, 'migracion.iniciar', `Importación desde Argos original iniciada (${p.empresas} empresas)`, m.id);
    return { batchId: m.id, total: p.empresas };
  });
}

// Un lote de empresas. Repetirlo no duplica nada: legacy_id es único por pipeline.
async function step(actor, b) {
  const pid = S.uuid(b.pipelineId), off = Math.max(0, parseInt(b.offset, 10) || 0);
  const [all, secuencias, bajas] = await Promise.all([hash(KEYS.empresas), hash(KEYS.secuencias), kv().get(JSONS.bajas)]);
  all.sort(byId); const page = S.clean(all.slice(off, off + PAGE)), en = Object.fromEntries(S.clean(secuencias).map(e => [e.companyId, e]));
  const last = off + PAGE >= all.length;
  return db.tx(async q => {
    const [batch] = await q('select id, status, stats from migration_batches where pipeline_id=$1 and id=$2 for update', [pid, S.uuid(b.batchId)]);
    if (!batch) throw S.fail(404, 'Importación no encontrada');
    if (batch.status !== 'en_curso') throw S.fail(409, 'Esta importación ya no está en curso');
    const st = { cuentas: 0, oportunidades: 0, duplicadas: [], sinNombre: [], ...batch.stats };
    const note = (list, x) => { if (list.length < 500 && !list.includes(x)) list.push(x); };
    for (const c of page) {
      if (!core.normName(c.name)) { note(st.sinNombre, String(c.id)); continue; }
      const e = en[c.id], stage = stageOf(c, e);
      const insert = async (domain, tax) => (await q(`insert into accounts (pipeline_id, name, name_key, domain, tax_id, website, country, location, sector, employees, revenue_eur, founded_year, origin, legacy_id, legacy, batch_id, dismissed)
        values ($1,$2,$3,$4,$5,$6,'España',$7,$8,$9,$10,$11,'argos_v1',$12,$13,$14,$15) on conflict do nothing returning id`,
        [pid, S.text(c.name, 300), core.normName(c.name), domain, tax, web(c.web) || null, [c.municipio, c.provinciaNombre].filter(Boolean).join(', ') || null, c.actividad ? S.text(c.actividad, 300) : c.sectorOrigen || null, int(c.empleados), n(c.ventas), int(c.fundacion), String(c.id), JSON.stringify(c), batch.id, (c.pipeline || {}).stage === 'descartada']))[0];
      let a = await insert(domainKey(c), taxId(c.cif));
      if (!a) {
        if ((await q('select 1 from accounts where pipeline_id=$1 and legacy_id=$2', [pid, String(c.id)])).length) continue; // ya importada
        // Misma web o CIF que otra cuenta: se omite, salvo que tenga relación comercial, que nunca se pierde.
        if (stage) a = await insert(null, null);
        if (!a) { note(st.duplicadas, S.text(c.name, 120)); continue; }
      }
      st.cuentas++;
      const rAt = c.research && date(c.research.investigadoEn);
      if (rAt && core.daysSince(rAt) < REUSE_DAYS) await q("insert into account_research (pipeline_id, account_id, origin, payload, researched_at) values ($1,$2,'argos_v1',$3,$4)", [pid, a.id, JSON.stringify(c.research), rAt]);
      // Las personas de v1 entran sin verificar: v1 no comprobaba la fuente.
      for (const d of (c.decisionMakers || []).slice(0, 20)) {
        if (!String(d.nombre || '').trim()) continue;
        const [s] = await q("insert into stakeholders (pipeline_id, account_id, name, title, profile_url, email, phone, origin) values ($1,$2,$3,$4,$5,$6,$7,'argos_v1') on conflict do nothing returning id", [pid, a.id, S.text(d.nombre, 200), S.text(d.cargo, 200) || null, web(d.linkedin) || null, S.text(d.email, 200) || null, S.text(d.telefono, 60) || null]);
        if (s && d.fuente) await q("insert into stakeholder_sources (pipeline_id, stakeholder_id, description, url, trace) values ($1,$2,$3,$4,'heredada')", [pid, s.id, S.text(d.fuente, 500), core.safeUrl((/https?:\/\/\S+/.exec(d.fuente) || [])[0]) || null]);
      }
      if (!stage) continue;
      const hist = [
        ...(c.notas || []).filter(x => x && x.txt).map(x => ['nota', null, x.txt, date(x.at)]),
        ...((e && e.steps) || []).filter(x => ['enviado', 'hecho'].includes(x.status)).map(x => [S.text(x.canal, 40) || 'mensaje', 'saliente', x.asunto || x.nombre || 'Mensaje enviado desde Argos original', date(x.sentAt || x.doneAt)])
      ];
      const contacts = hist.filter(h => h[1] && h[3]).map(h => h[3]).sort();
      const [o] = await q("insert into opportunities (pipeline_id, account_id, stage, origin, last_interaction_at) values ($1,$2,$3,'argos_v1',$4) returning id", [pid, a.id, stage, contacts.pop() || null]);
      st.oportunidades++;
      for (const h of hist) await q('insert into relationship_interactions (pipeline_id, opportunity_id, kind, direction, body, occurred_at, created_by) values ($1,$2,$3,$4,$5,coalesce($6,now()),$7)', [pid, o.id, h[0], h[1], S.text(h[2], 5000) + (h[3] ? '' : ' (fecha no registrada en Argos original)'), h[3], actor]);
    }
    if (last) {
      for (const m of bajas || []) { let k; try { k = S.exclusionKey('email', m); } catch { continue; } await q("insert into contact_exclusions (kind, value_key, reason) values ('email',$1,'Baja registrada en Argos original') on conflict do nothing", [k]); }
      await S.audit(q, actor, pid, 'migracion.completar', `Importación completada: ${st.cuentas} cuentas y ${st.oportunidades} relaciones activas`, batch.id);
    }
    await q(`update migration_batches set stats=$3, status=$4, finished_at=${last ? 'now()' : 'null'} where pipeline_id=$1 and id=$2`, [pid, batch.id, JSON.stringify(st), last ? 'completada' : 'en_curso']);
    return { siguiente: last ? null : off + PAGE, total: all.length, stats: st };
  });
}

// Deshacer borra solo lo que trajo el lote. Las bajas de contacto se conservan siempre.
const revert = (actor, b) => db.tx(async q => {
  const pid = S.uuid(b.pipelineId), [m] = await q("select id, status, created_at from migration_batches where pipeline_id=$1 and id=$2 for update", [pid, S.uuid(b.batchId)]);
  if (!m) throw S.fail(404, 'Importación no encontrada');
  if (m.status === 'revertida') throw S.fail(409, 'Esta importación ya se deshizo');
  const [w] = await q('select count(*)::int c from opportunities o join accounts a on a.pipeline_id=o.pipeline_id and a.id=o.account_id where a.pipeline_id=$1 and a.batch_id=$2 and (o.rev > 1 or o.origin <> $3)', [pid, m.id, 'argos_v1']);
  if (w.c && !b.force) return { confirmar: true, trabajadas: w.c };
  const gone = await q('delete from accounts where pipeline_id=$1 and batch_id=$2 returning id', [pid, m.id]);
  await q("update migration_batches set status='revertida', finished_at=now() where pipeline_id=$1 and id=$2", [pid, m.id]);
  await S.audit(q, actor, pid, 'migracion.revertir', `Importación deshecha: ${gone.length} cuentas retiradas`, m.id);
  return { ok: true, retiradas: gone.length };
});
module.exports = { PARTS, backup, preview, start, step, revert, stageOf, useKv: k => { testKv = k; } };
