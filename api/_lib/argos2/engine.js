// Motor de investigación: cola persistente en research_jobs.
//   discovery (un ángulo) → research (una organización) → stakeholders (si lo merece)
// tick() recoge lo terminado en OpenAI, decide lo siguiente y lanza. Se puede llamar
// las veces que haga falta y a la vez: las reservas y los cambios de estado son atómicos.
const core = require('../../../argos2/core.js');
const db = require('./db');
const ai = require('./ai');
const prompts = require('./prompts');
const { fail, uuid, text, clean, audit, pipelineRow, exclusionKey, usageRow, addUsage, changeStage, exclusionCheck } = require('./service');

const PARALLEL = 4, ATTEMPTS = 3, TIMEOUT = '30 minutes';
const PRE_RELATION = ['descubierta', 'por_cualificar'];
const NO_BUDGET = 'Presupuesto mensual agotado', LIVE = "('pendiente','lanzado','reintento')";

async function activeMission(q, pid) {
  const [m] = await q('select v.id, v.version, v.mission, v.brief from pipeline_missions m join pipeline_mission_versions v on v.pipeline_id=m.pipeline_id and v.id=m.active_version_id where m.pipeline_id=$1', [pid]);
  if (!m) throw fail(409, 'Aprueba una misión antes de investigar'); return m;
}
// Orden de bloqueo en todo el motor: pipeline → ejecución → trabajos (evita interbloqueos).
const lockPipe = (q, pid) => q('select 1 from pipelines where id=$1 for update', [pid]);
const enqueue = (q, pid, runId, kind, target, accountId, input) => q(`insert into research_jobs (pipeline_id, run_id, account_id, kind, idempotency_key, input) values ($1,$2,$3,$4,$5,$6) on conflict (pipeline_id, idempotency_key) do nothing`,
  [pid, runId, accountId, kind, `${runId}:${kind}:${target}`, JSON.stringify(input || {})]);

// --- Iniciar y cancelar ---------------------------------------------------------
async function newRun(q, actor, b, kind) {
  if (!ai.configured()) throw fail(503, 'La investigación necesita OPENAI_API_KEY en Vercel');
  const p = await pipelineRow(q, b.pipelineId, true), key = text(b.key, 80, 'la clave de la petición');
  const [same] = await q('select id from research_runs where pipeline_id=$1 and idempotency_key=$2', [p.id, key]); if (same) return { p, run: same, repeated: true };
  if (p.status !== 'activo') throw fail(409, 'El pipeline debe estar activo para investigar');
  if ((await q("select 1 from research_runs where pipeline_id=$1 and status='en_curso'", [p.id])).length) throw fail(409, 'Ya hay una investigación en curso en este pipeline');
  const m = await activeMission(q, p.id);
  if (!core.budgetAllows(m.mission.presupuesto, await usageRow(q, p.id), [], kind)) throw fail(429, 'Este pipeline ha agotado su presupuesto de investigación del mes');
  const [run] = await q("insert into research_runs (pipeline_id, mission_version_id, trigger, idempotency_key) values ($1,$2,'manual',$3) returning id", [p.id, m.id, key]);
  return { p, m, run };
}
const start = (actor, b) => db.tx(async q => {
  const { p, m, run, repeated } = await newRun(q, actor, b, 'discovery'); if (repeated) return { runId: run.id };
  const plan = core.runPlan(m.mission), used = Object.fromEntries((await q("select input->>'angulo' a, max(created_at) at from research_jobs where pipeline_id=$1 and kind='discovery' group by 1", [p.id])).map(r => [r.a, +r.at]));
  // Primero los ángulos que llevan más tiempo sin usarse.
  const angles = m.mission.estrategiaBusqueda.map((e, i) => ({ ...e, i })).sort((x, y) => (used[x.angulo] || 0) - (used[y.angulo] || 0) || x.i - y.i).slice(0, plan.angulos);
  for (const e of angles) await enqueue(q, p.id, run.id, 'discovery', e.i, null, { angulo: e.angulo, consultas: e.consultas, limite: Math.min(10, Math.ceil(plan.investigar / angles.length) + 2) });
  await q('update research_runs set summary=$2 where id=$1', [run.id, JSON.stringify({ plan, tipo: 'completa' })]);
  await audit(q, actor, p.id, 'investigacion.iniciar', `Investigación iniciada con la misión v${m.version}: ${angles.length} ${angles.length === 1 ? 'ángulo' : 'ángulos'} de búsqueda`, run.id);
  return { runId: run.id };
});
// Una sola organización, a petición: investigarla o localizar a sus decisores.
const startOne = (actor, b) => db.tx(async q => {
  if (!['research', 'stakeholders'].includes(b.kind)) throw fail(400, 'Tipo de investigación no válido');
  const { p, run, repeated } = await newRun(q, actor, b, b.kind); if (repeated) return { runId: run.id };
  const [a] = await q('select id, name from accounts where pipeline_id=$1 and id=$2', [p.id, uuid(b.accountId)]); if (!a) throw fail(404, 'Organización no encontrada');
  const [o] = await q('select id from opportunities where pipeline_id=$1 and account_id=$2 order by (stage not in (\'ganada\',\'perdida\',\'descartada\')) desc, created_at desc limit 1', [p.id, a.id]);
  if (!o) { if (b.kind === 'stakeholders') throw fail(409, 'Investiga antes la organización'); await q("insert into opportunities (pipeline_id, account_id, stage, origin) values ($1,$2,'descubierta','motor')", [p.id, a.id]); }
  await enqueue(q, p.id, run.id, b.kind, a.id, a.id);
  await q('update research_runs set summary=$2 where id=$1', [run.id, JSON.stringify({ tipo: 'individual', nombre: a.name, seleccion: 1, plan: { decisores: 1 } })]);
  await audit(q, actor, p.id, 'investigacion.iniciar', `${b.kind === 'research' ? 'Investigación' : 'Búsqueda de decisores'} de ${a.name}`, run.id);
  return { runId: run.id };
});
async function cancel(actor, b) {
  const refs = await db.tx(async q => {
    const p = await pipelineRow(q, b.pipelineId, true), [r] = await q("select id from research_runs where pipeline_id=$1 and id=$2 and status='en_curso' for update", [p.id, uuid(b.runId)]);
    if (!r) throw fail(409, 'Esta investigación ya ha terminado');
    const jobs = await q(`update research_jobs set status='cancelado', error='Cancelada por ti', finished_at=now() where run_id=$1 and status in ${LIVE} returning provider_ref`, [r.id]);
    await q("update research_runs set status='cancelada', finished_at=now() where id=$1", [r.id]);
    await audit(q, actor, p.id, 'investigacion.cancelar', 'Investigación cancelada; se conserva lo ya encontrado', r.id);
    return jobs.map(j => j.provider_ref).filter(Boolean);
  });
  await Promise.allSettled(refs.map(r => ai.cancel(r))); return { ok: true };
}

// --- Tick -----------------------------------------------------------------------
async function tick() {
  if (!ai.configured()) throw fail(503, 'La investigación necesita OPENAI_API_KEY en Vercel');
  const due = await db.tx(q => q(`update research_jobs set locked_until=now() + interval '90 seconds' where id in (
    select id from research_jobs where status='lanzado' and (locked_until is null or locked_until < now()) order by launched_at limit 6 for update skip locked)
    returning *, launched_at < now() - interval '${TIMEOUT}' as late`));
  const done = (await Promise.all(due.map(collect))).filter(Boolean).length;
  await advanceAll();
  const launched = (await Promise.all((await claim()).map(launch))).filter(Boolean).length;
  await advanceAll(); // por si un lanzamiento ha fallado y era lo último
  const [r] = await db.tx(q => q("select count(*)::int n from research_runs where status='en_curso'"));
  return { cambios: done > 0 || launched > 0 || r.n === 0, enCurso: r.n };
}

// Un fallo no se convierte en «sin resultados»: se reintenta y, si persiste, queda como fallo.
const failJob = (q, job, message, fatal) => q(`update research_jobs set status=case when $3 or attempts >= ${ATTEMPTS} then 'fallido' else 'reintento' end, error=$2, provider_ref=null, locked_until=null,
  run_after=now() + attempts * interval '45 seconds', finished_at=case when $3 or attempts >= ${ATTEMPTS} then now() end where id=$1 and status='lanzado'`, [job.id, message, !!fatal]);
// Clave o saldo: no tiene sentido seguir con el resto de la investigación.
const stopRun = (q, job, message) => q("update research_jobs set status='cancelado', error=$2, finished_at=now() where run_id=$1 and status in ('pendiente','reintento')", [job.run_id, message]);

async function collect(job) {
  // Sin referencia: la función se interrumpió justo al lanzar.
  if (!job.provider_ref) { await db.tx(q => failJob(q, job, 'El lanzamiento se interrumpió')); return true; }
  let r;
  try { r = await ai.collect(job.provider_ref); }
  catch (e) {
    console.error('[argos2] recoger', e.status || '', e.message);
    await db.tx(async q => { await lockPipe(q, job.pipeline_id); if (ai.fatal(e) || job.late) await failJob(q, job, ai.explain(e), ai.fatal(e)); if (ai.fatal(e)) await stopRun(q, job, ai.explain(e)); }); return ai.fatal(e) || job.late;
  }
  if (r.state === 'pendiente') {
    if (!job.late) { await db.tx(q => q("update research_jobs set locked_until=now() + interval '6 seconds' where id=$1 and status='lanzado'", [job.id])); return false; }
    await ai.cancel(job.provider_ref).catch(() => {}); await db.tx(q => failJob(q, job, 'OpenAI tardó más de 30 minutos')); return true;
  }
  // Si contestó sin buscar en internet, no es una investigación.
  if (r.state === 'hecho' && !r.searches && !(r.consulted || []).length) r = { ...r, state: 'error', error: 'La IA respondió sin consultar internet' };
  const spend = async q => { await addUsage(q, job.pipeline_id, job.kind, r.searches, r.usage); await q('update research_jobs set searches=searches+$2, tokens=tokens+$3 where id=$1', [job.id, r.searches, r.usage.input + r.usage.output]); };
  try {
    await db.tx(async q => {
      await lockPipe(q, job.pipeline_id);
      const [mine] = await q("select id from research_jobs where id=$1 and status='lanzado' and provider_ref=$2 for update", [job.id, job.provider_ref]); if (!mine) return;
      await spend(q);
      if (r.state === 'error') { await failJob(q, job, r.error, r.fatal); if (r.fatal) await stopRun(q, job, r.error); return; }
      const [m] = await q('select v.id, v.mission from research_runs r join pipeline_mission_versions v on v.pipeline_id=r.pipeline_id and v.id=r.mission_version_id where r.id=$1', [job.run_id]);
      const result = await APPLY[job.kind](q, job, clean(r.data), r.consulted || [], m);
      await q("update research_jobs set status='hecho', result=$2, error=null, finished_at=now() where id=$1", [job.id, JSON.stringify({ ...result, fuentesConsultadas: (r.consulted || []).length, modelo: r.model, prompt: prompts[job.kind].version })]);
    });
  } catch (e) {
    // El resultado sigue en OpenAI: se volverá a intentar guardar hasta agotar el plazo.
    console.error('[argos2] guardar', job.kind, e.code || '', e.message);
    if (job.late) await db.tx(async q => { await spend(q); await failJob(q, job, 'No se pudo guardar el resultado', true); }); return !!job.late;
  }
  await ai.remove(job.provider_ref).catch(() => {}); // no se deja copia en OpenAI
  return true;
}

// Reserva trabajos respetando paralelismo y presupuesto. El bloqueo hace la cuenta exacta.
const claim = () => db.tx(async q => {
  await q("select pg_advisory_xact_lock(hashtext('argos2_cola'))");
  const [f] = await q("select count(*)::int n from research_jobs where status='lanzado'"), out = [];
  const jobs = f.n >= PARALLEL ? [] : await q(`select j.* from research_jobs j join research_runs r on r.id=j.run_id and r.status='en_curso' join pipelines p on p.id=j.pipeline_id and p.status='activo'
    where j.status in ('pendiente','reintento') and j.run_after <= now() order by j.created_at, j.id limit $1 for update of j skip locked`, [PARALLEL - f.n]);
  for (const j of jobs) {
    const [m] = await q('select v.mission, v.brief from research_runs r join pipeline_mission_versions v on v.pipeline_id=r.pipeline_id and v.id=r.mission_version_id where r.id=$1', [j.run_id]);
    // El límite vigente es el de la misión activa: si lo bajas a mitad, se respeta.
    const now = await activeMission(q, j.pipeline_id), flying = (await q("select kind from research_jobs where pipeline_id=$1 and status='lanzado'", [j.pipeline_id])).map(x => x.kind);
    if (!core.budgetAllows(now.mission.presupuesto, await usageRow(q, j.pipeline_id), flying, j.kind)) { await q("update research_jobs set status='cancelado', error=$2, finished_at=now() where id=$1", [j.id, NO_BUDGET]); continue; }
    await q("update research_jobs set status='lanzado', attempts=attempts+1, launched_at=now(), provider_ref=null, locked_until=now() + interval '2 minutes' where id=$1", [j.id]);
    out.push({ ...j, attempts: j.attempts + 1, input: await buildInput(q, j, m) });
  }
  return out;
});
async function buildInput(q, j, m) {
  if (j.kind === 'discovery') {
    // Solo nombres que encontró el propio motor: la cartera importada o añadida por ti no se envía.
    const known = await q("select name from accounts where pipeline_id=$1 and origin='discovery' order by created_at desc limit 80", [j.pipeline_id]);
    return { ...m, ...j.input, conocidas: known.map(a => a.name) };
  }
  const [a] = await q('select name nombre, website web, country pais, location ubicacion, sector from accounts where pipeline_id=$1 and id=$2', [j.pipeline_id, j.account_id]);
  const [o] = await q('select discovery from opportunities where pipeline_id=$1 and account_id=$2 order by created_at desc limit 1', [j.pipeline_id, j.account_id]);
  return { ...m, cuenta: a, senal: ((o || {}).discovery || {}).senal || null };
}
async function launch(job) {
  const p = prompts[job.kind]; let ref;
  try { ({ ref } = await ai.launch({ ...p.build(job.input), schema: p.schema, effort: p.effort, maxCalls: core.JOB_COST[job.kind].busquedas })); }
  catch (e) {
    console.error('[argos2] lanzar', job.kind, e.status || '', e.message);
    await db.tx(async q => { await lockPipe(q, job.pipeline_id); await failJob(q, job, ai.explain(e), ai.fatal(e)); if (ai.fatal(e)) await stopRun(q, job, ai.explain(e)); }); return true;
  }
  const kept = await db.tx(q => q("update research_jobs set provider_ref=$2, locked_until=now() + interval '6 seconds' where id=$1 and status='lanzado' and provider_ref is null and attempts=$3 returning id", [job.id, ref, job.attempts]));
  if (!kept.length) await ai.cancel(ref).catch(() => {}); // se canceló mientras se lanzaba
  return true;
}

// --- Avance de cada ejecución -----------------------------------------------------
async function advanceAll() { for (const r of await db.tx(q => q("select id, pipeline_id from research_runs where status='en_curso'"))) await db.tx(async q => { await lockPipe(q, r.pipeline_id); await advance(q, r.id); }); }
async function advance(q, id) {
  const [run] = await q("select * from research_runs where id=$1 and status='en_curso' for update", [id]); if (!run) return;
  const count = async cond => (await q(`select count(*)::int n from research_jobs where run_id=$1 and ${cond}`, [id]))[0].n, pid = run.pipeline_id, sum = run.summary;
  if (await count(`status in ${LIVE} and kind='discovery'`)) return;
  if (sum.seleccion == null) {
    // Lo mejor de lo encontrado, incluido lo que quedó pendiente de otras veces.
    const ok = await count("kind='discovery' and status='hecho'"), pick = ok ? await q("select account_id from opportunities where pipeline_id=$1 and stage='descubierta' and origin='motor' and researched_at is null order by coalesce((discovery->>'orden')::int,0) desc, created_at desc limit $2", [pid, sum.plan.investigar]) : [];
    for (const o of pick) await enqueue(q, pid, id, 'research', o.account_id, o.account_id);
    sum.seleccion = pick.length; await q('update research_runs set summary=$2 where id=$1', [id, JSON.stringify(sum)]);
  }
  if (await count(`status in ${LIVE}`)) return;
  const st = Object.fromEntries((await q('select status, count(*)::int n from research_jobs where run_id=$1 group by 1', [id])).map(r => [r.status, r.n])), ok = st.hecho || 0, ko = (st.fallido || 0) + (st.cancelado || 0);
  const status = !ko ? 'completada' : ok ? 'parcial' : 'fallida', errors = (await q("select distinct error from research_jobs where run_id=$1 and status in ('fallido','cancelado') and error is not null", [id])).map(r => r.error);
  const res = await q("select result->>'prioridad' p, count(*)::int n from research_jobs where run_id=$1 and kind='research' and status='hecho' group by 1", [id]), by = Object.fromEntries(res.map(r => [r.p, r.n]));
  const good = (by.prioritaria || 0) + (by.interesante || 0), all = res.reduce((a, r) => a + r.n, 0);
  Object.assign(sum, { hechos: ok, fallidos: ko, investigadas: all, relevantes: good, descartadas: by.no_elegible || 0 });
  await q('update research_runs set status=$2, summary=$3, error=$4, finished_at=now() where id=$1', [id, status, JSON.stringify(sum), errors.join('. ') || null]);
  const what = `${all} ${all === 1 ? 'organización investigada' : 'organizaciones investigadas'}, ${good} ${good === 1 ? 'relevante' : 'relevantes'}`;
  await audit(q, 'motor', pid, 'investigacion.' + status, status === 'fallida' ? 'Investigación fallida: ' + errors.join('. ') : `Investigación ${status}: ${what}${ko ? '. ' + errors.join('. ') : ''}`, id);
}

// --- Guardar resultados -----------------------------------------------------------
const site = w => core.safeUrl(/^https?:/i.test(w || '') ? w : w ? 'https://' + w : '');
const keys = (name, web) => { const k = core.orgKeys({ nombre: name, web }); return { name: (k.find(x => x.startsWith('n:')) || '').slice(2), domain: (k.find(x => x.startsWith('d:')) || '').slice(2) || null }; };
const orNull = (v, n) => text(v, n) || null;

async function applyDiscovery(q, job, data, consulted) {
  const pid = job.pipeline_id, out = { encontradas: 0, nuevas: 0, conocidas: 0, sinSenal: 0 };
  const blocked = new Set((await q("select value_key from contact_exclusions where kind='dominio'")).map(r => r.value_key));
  for (const c of (data.organizaciones || []).slice(0, 15)) {
    const name = text(c.nombre, 200), web = site(c.web), k = keys(name, web), s = c.senal || {}; if (!k.name) continue; out.encontradas++;
    if (!text(s.hecho, 600) || !core.safeUrl(s.url)) { out.sinSenal++; continue; }
    if (k.domain && blocked.has(k.domain)) { out.conocidas++; continue; }
    const [acc] = await q('select id, dismissed from accounts where pipeline_id=$1 and (domain=$2 or (name_key=$3 and (domain is null or $2::text is null))) order by (domain=$2) desc nulls last limit 1', [pid, k.domain, k.name]);
    if (acc && (acc.dismissed || (await q('select 1 from opportunities where pipeline_id=$1 and account_id=$2', [pid, acc.id])).length)) { out.conocidas++; continue; }
    const traza = core.traceUrl(s.url, consulted), orden = Math.max(0, Math.min(5, Number(c.encaje) || 0)) + (traza === 'consultada' ? 3 : traza === 'dominio' ? 1 : 0);
    const id = acc ? acc.id : (await q("insert into accounts (pipeline_id, name, name_key, domain, website, country, location, sector, origin) values ($1,$2,$3,$4,$5,$6,$7,$8,'discovery') returning id", [pid, name, k.name, k.domain, web || null, orNull(c.pais, 100), orNull(c.ubicacion, 200), orNull(c.sector, 200)]))[0].id;
    await q("insert into opportunities (pipeline_id, account_id, stage, origin, discovery) values ($1,$2,'descubierta','motor',$3)", [pid, id, JSON.stringify({ orden, motivo: text(c.motivo, 600), angulo: job.input.angulo, senal: { hecho: text(s.hecho, 600), fecha: text(s.fecha, 40), url: core.safeUrl(s.url), traza } })]);
    out.nuevas++;
  }
  return out;
}

const oppOf = async (q, job) => (await q("select * from opportunities where pipeline_id=$1 and account_id=$2 order by (stage not in ('ganada','perdida','descartada')) desc, created_at desc limit 1 for update", [job.pipeline_id, job.account_id]))[0];
async function applyResearch(q, job, d, consulted, m) {
  const pid = job.pipeline_id, aid = job.account_id, opp = await oppOf(q, job);
  if (!d.identificada) {
    if (PRE_RELATION.includes(opp.stage)) await q("update opportunities set stage='descartada', close_reason='No se pudo identificar la organización con seguridad', researched_at=now(), rev=rev+1, updated_at=now() where id=$1", [opp.id]);
    return { prioridad: 'no_identificada' };
  }
  const org = d.organizacion || {}, seen = u => core.traceUrl(u, consulted) !== 'no_contrastada', fig = x => x && Number(x.valor) > 0 && seen(x.url) ? Math.round(Number(x.valor)) : null;
  // Solo completa huecos: no pisa datos importados ni corregidos por ti.
  const web = site(org.web), dom = keys('x', web).domain, taken = dom && (await q('select 1 from accounts where pipeline_id=$1 and domain=$2 and id<>$3', [pid, dom, aid])).length;
  await q('update accounts set website=coalesce(website,$3), domain=coalesce(domain,$4), country=coalesce(country,$5), location=coalesce(location,$6), sector=coalesce(sector,$7), employees=coalesce(employees,$8), revenue_eur=coalesce(revenue_eur,$9), updated_at=now() where pipeline_id=$1 and id=$2',
    [pid, aid, web || null, taken ? null : dom, orNull(org.pais, 100), orNull(org.ubicacion, 200), orNull(org.sector, 200), Math.min(fig(org.empleados) || 0, 5e6) || null, fig(org.ventasEur)]);
  const ev = core.traceEvidence((d.evidencias || []).slice(0, 14).filter(e => text(e.dato, 600)), consulted).map(e => ({ ...e, tipo: e.url ? e.tipo : 'hipotesis' }));
  // Un requisito solo se da por resuelto si la página que lo prueba se consultó de verdad.
  const kind = Object.fromEntries(core.criteriaOf(m.mission).map(c => [c.id, c.tipo]));
  const evaluacion = (d.criterios || []).filter(c => kind[c.id]).map(c => (c.estado === 'no_cumple' || (c.estado === 'cumple' && kind[c.id] === 'requisito')) && !seen(c.url) ? { ...c, estado: 'por_confirmar', motivo: text(c.motivo, 500) + ' (sin fuente contrastada)' } : c);
  await q('update evidence_sources set current=false where pipeline_id=$1 and account_id=$2 and current', [pid, aid]);
  await q("delete from opportunity_signals where pipeline_id=$1 and opportunity_id=$2 and origin='investigacion'", [pid, opp.id]);
  for (const e of ev) {
    const [r] = await q('insert into evidence_sources (pipeline_id, account_id, claim, kind, dimension, url, title, trace, published_on) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id', [pid, aid, text(e.dato, 600), e.tipo, e.dimension, e.url || null, orNull(e.titulo, 300), e.traza, orNull(e.fecha, 40)]);
    if (e.dimension === 'momento' && e.url) await q("insert into opportunity_signals (pipeline_id, opportunity_id, evidence_id, kind, title, occurred_on, seen, origin) values ($1,$2,$3,'momento',$4,$5,true,'investigacion')", [pid, opp.id, r.id, text(e.dato, 600), orNull(e.fecha, 40)]);
  }
  await q("insert into account_research (pipeline_id, account_id, run_id, origin, payload, researched_at) values ($1,$2,$3,'motor',$4,now())", [pid, aid, job.run_id, JSON.stringify({ dimensiones: d.dimensiones, evaluacion, original: d })]);
  const proven = ev.some(e => e.dimension === 'momento' && e.tipo === 'verificado'), why = text(d.porQueAhora, 600);
  await q('update opportunities set need_hypothesis=$2, why_now=$3, proposed_solution=$4, open_questions=$5, researched_at=now() where id=$1', [opp.id, orNull(d.hipotesisNecesidad, 1000), why ? (proven ? why : 'Por confirmar: ' + why) : null, orNull(d.solucion, 1000), JSON.stringify((d.dudas || []).slice(0, 8).map(x => text(x, 300)).filter(Boolean))]);
  const s = await rescore(q, opp, m);
  if (PRE_RELATION.includes(opp.stage)) {
    const bad = s.elegibilidad.items.filter(i => i.estado === 'no_cumple').map(i => i.texto);
    if (s.prioridad === 'no_elegible') await q("update opportunities set stage='descartada', close_reason=$2 where id=$1", [opp.id, 'No cumple: ' + bad.join('; ')]);
    else await q("update opportunities set stage='por_cualificar' where id=$1", [opp.id]);
  }
  // Los decisores solo se buscan donde merece la pena, y con el tope previsto.
  const [run] = await q('select summary from research_runs where id=$1', [job.run_id]), [n] = await q("select count(*)::int n from research_jobs where run_id=$1 and kind='stakeholders'", [job.run_id]);
  const has = (await q('select 1 from stakeholders where pipeline_id=$1 and account_id=$2 and verified', [pid, aid])).length;
  if (['prioritaria', 'interesante'].includes(s.prioridad) && !has && n.n < run.summary.plan.decisores) await enqueue(q, pid, job.run_id, 'stakeholders', aid, aid);
  return { prioridad: s.prioridad, score: s.score.valor, confianza: s.score.confianza.valor, sinFuentes: !consulted.length };
}

async function applyStakeholders(q, job, d, consulted, m) {
  const pid = job.pipeline_id, aid = job.account_id, out = { verificados: 0, porVerificar: 0 };
  const blocked = new Set((await q("select value_key from contact_exclusions where kind='perfil'")).map(r => r.value_key)), [acc] = await q('select domain from accounts where pipeline_id=$1 and id=$2', [pid, aid]);
  for (const x of (d.personas || []).slice(0, 8)) {
    const name = text(x.nombre, 160), title = text(x.cargo, 200), src = core.safeUrl(x.fuenteUrl), trace = core.traceUrl(src, consulted); if (!name || !title || !src || x.vigente === 'no') continue;
    // El perfil solo se guarda si apareció en la búsqueda: nunca uno deducido.
    const profile = core.traceUrl(x.perfilUrl, consulted) === 'consultada' ? core.safeUrl(x.perfilUrl) : null;
    if (profile) { let k = null; try { k = exclusionKey('perfil', profile); } catch { /* no es LinkedIn */ } if (k && blocked.has(k)) continue; }
    const ok = trace === 'consultada', conf = ok ? (acc.domain && core.domainOf(src) === acc.domain && x.vigente === 'si' ? 'alta' : 'media') : 'baja';
    const [s] = await q(`insert into stakeholders (pipeline_id, account_id, name, title, role, profile_url, verified, verified_at, confidence, origin) values ($1,$2,$3,$4,$5,$6,$7,case when $7 then now() end,$8,'motor')
      on conflict (pipeline_id, account_id, lower(name)) do update set title=case when excluded.verified and stakeholders.origin <> 'usuario' then excluded.title else stakeholders.title end, role=coalesce(stakeholders.role, excluded.role), profile_url=coalesce(stakeholders.profile_url, excluded.profile_url),
        verified=stakeholders.verified or excluded.verified, verified_at=coalesce(excluded.verified_at, stakeholders.verified_at), confidence=case when excluded.verified then excluded.confidence else stakeholders.confidence end, updated_at=now() returning id`,
      [pid, aid, name, title, core.ROLES[x.rol] ? x.rol : 'influenciador', profile, ok, conf]);
    await q('insert into stakeholder_sources (pipeline_id, stakeholder_id, description, url, trace) values ($1,$2,$3,$4,$5)', [pid, s.id, text(x.queDiceLaFuente, 500), src, trace]);
    out[ok ? 'verificados' : 'porVerificar']++;
  }
  const opp = await oppOf(q, job); if (!opp) return out;
  const s = await rescore(q, opp, m);
  if (opp.stage === 'cualificada' && out.verificados) await q("update opportunities set stage='stakeholders' where id=$1", [opp.id]);
  return { ...out, prioridad: s && s.prioridad };
}
const APPLY = { discovery: applyDiscovery, research: applyResearch, stakeholders: applyStakeholders };

// Puntuación a partir de lo guardado; el cálculo es del servidor, no de la IA.
async function rescore(q, opp, m) {
  const pid = opp.pipeline_id, [r] = await q("select payload from account_research where pipeline_id=$1 and account_id=$2 and origin='motor' order by researched_at desc limit 1", [pid, opp.account_id]); if (!r) return null;
  const evidencias = await q('select claim dato, kind tipo, dimension, url from evidence_sources where pipeline_id=$1 and account_id=$2 and current', [pid, opp.account_id]);
  const stakeholders = await q('select name nombre, role rol, verified verificado, profile_url "perfilUrl" from stakeholders where pipeline_id=$1 and account_id=$2', [pid, opp.account_id]);
  const e = core.evaluate({ dimensiones: r.payload.dimensiones, evaluacion: r.payload.evaluacion, evidencias, stakeholders }, m.mission);
  await q('update opportunities set score=$2, confidence=$3, eligibility=$4, priority=$5, rev=rev+1, updated_at=now() where id=$1', [opp.id, e.score.valor, e.score.confianza.valor, e.elegibilidad.estado, e.prioridad]);
  await q('insert into opportunity_scores (pipeline_id, opportunity_id, mission_version_id, score, confidence, coverage, items) values ($1,$2,$3,$4,$5,$6,$7)', [pid, opp.id, m.id, e.score.valor, e.score.confianza.valor, e.score.cobertura, JSON.stringify({ dimensiones: e.score.items, pendientes: e.score.pendientes, confianza: e.score.confianza, elegibilidad: e.elegibilidad.items })]);
  return e;
}

// --- Decisiones del usuario y lecturas ------------------------------------------------
const DECISIONS = { cualificar: ['descubierta', 'por_cualificar'], descartar: ['descubierta', 'por_cualificar', 'cualificada', 'stakeholders'], recuperar: ['descartada'] };
const decide = (actor, b) => db.tx(async q => {
  const from = Object.hasOwn(DECISIONS, b.decision) && DECISIONS[b.decision]; if (!from) throw fail(400, 'Decisión no válida');
  const p = await pipelineRow(q, b.pipelineId, true), [o] = await q('select o.*, a.name from opportunities o join accounts a on a.id=o.account_id where o.pipeline_id=$1 and o.id=$2 for update of o', [p.id, uuid(b.id)]);
  if (!o) throw fail(404, 'Oportunidad no encontrada'); if (!from.includes(o.stage)) throw fail(409, 'La oportunidad ha cambiado de etapa. Recarga para verla.');
  const known = (await q('select 1 from stakeholders where pipeline_id=$1 and account_id=$2 and verified', [p.id, o.account_id])).length;
  const stage = b.decision === 'descartar' ? 'descartada' : b.decision === 'recuperar' ? 'por_cualificar' : known ? 'stakeholders' : 'cualificada', reason = b.decision === 'descartar' ? text(b.motivo, 400, 'el motivo') : null;
  await changeStage(q, actor, p, o, stage, reason);
  await audit(q, actor, p.id, 'oportunidad.' + b.decision, `${o.name}: ${{ cualificar: 'cualificada', descartar: 'descartada', recuperar: 'recuperada' }[b.decision]}`, o.id, reason ? { motivo: reason } : {});
  return { ok: true };
});
const getOpportunity = (pid, id) => db.tx(async q => {
  await pipelineRow(q, pid);
  const [o] = await q(`select o.id, o.account_id, o.stage etapa, o.priority prioridad, o.score, o.confidence confianza, o.eligibility elegible, o.need_hypothesis hipotesis, o.why_now "porQueAhora", o.proposed_solution solucion, o.open_questions dudas, o.close_reason "motivoCierre", o.researched_at "investigadaEn", o.origin origen, o.discovery descubrimiento, o.next_follow_up::text seguimiento, o.estimated_value_eur::float8 valor, o.last_interaction_at "ultimaInteraccion", a.domain dominio,
    a.name nombre, a.website web, a.country pais, a.location lugar, a.sector, a.employees empleados, a.revenue_eur::float8 ventas from opportunities o join accounts a on a.pipeline_id=o.pipeline_id and a.id=o.account_id where o.pipeline_id=$1 and o.id=$2`, [pid, uuid(id)]);
  if (!o) throw fail(404, 'Oportunidad no encontrada');
  const [s] = await q('select s.items, s.coverage cobertura, v.version from opportunity_scores s left join pipeline_mission_versions v on v.id=s.mission_version_id where s.pipeline_id=$1 and s.opportunity_id=$2 order by s.created_at desc limit 1', [pid, o.id]);
  const evidencias = await q('select id, claim dato, kind tipo, dimension, url, title titulo, trace traza, published_on fecha, checked_at from evidence_sources where pipeline_id=$1 and account_id=$2 and current order by (kind=\'verificado\') desc, (kind=\'estimacion\') desc', [pid, o.account_id]);
  const personas = await q(`select s.id, s.name nombre, s.title cargo, s.role rol, s.profile_url perfil, s.verified verificado, s.verified_at, s.confidence confianza, s.email, s.phone telefono, s.language idioma, s.origin origen, s.do_not_contact baja, f.url fuente, f.description detalle from stakeholders s
    left join lateral (select url, description from stakeholder_sources f where f.pipeline_id=s.pipeline_id and f.stakeholder_id=s.id order by checked_at desc limit 1) f on true where s.pipeline_id=$1 and s.account_id=$2 order by s.verified desc, s.name`, [pid, o.account_id]);
  const historial = await q(`select i.id, i.kind tipo, i.direction sentido, i.body texto, i.occurred_at fecha, s.name persona from relationship_interactions i left join stakeholders s on s.id=i.stakeholder_id where i.pipeline_id=$1 and i.opportunity_id=$2 order by i.occurred_at desc, i.created_at desc limit 200`, [pid, o.id]);
  const tareas = await q('select id, title texto, due_on::text fecha, (done_at is not null) hecha from commercial_tasks where pipeline_id=$1 and opportunity_id=$2 order by (done_at is not null), due_on nulls last, created_at limit 100', [pid, o.id]);
  const borradores = await q("select id, stakeholder_id persona, kind tipo, language idioma, body texto, instructions indicaciones, status estado, updated_at from message_drafts where pipeline_id=$1 and opportunity_id=$2 and status in ('borrador','copiado') order by updated_at desc limit 20", [pid, o.id]);
  const senales = await q('select title titulo, relevant relevante, not seen nueva from opportunity_signals where pipeline_id=$1 and opportunity_id=$2', [pid, o.id]);
  const out = await exclusionCheck(q), gente = personas.map(x => ({ ...x, excluida: out(x, o.dominio) }));
  const siguiente = core.nextAction({ ...o, tareas, senales, stakeholders: gente.filter(x => !x.excluida) });
  return { ...o, valoracion: s || null, evidencias, personas: gente, historial, tareas, borradores, siguiente };
});
const runs = pid => db.tx(async q => {
  if (pid) await pipelineRow(q, pid);
  const list = await q(`select r.id, r.pipeline_id, r.status, r.summary, r.error, r.started_at, r.finished_at, v.version, coalesce(sum(j.searches),0)::int busquedas, coalesce(sum(j.tokens),0)::float8 tokens from research_runs r left join research_jobs j on j.run_id=r.id left join pipeline_mission_versions v on v.id=r.mission_version_id ${pid ? 'where r.pipeline_id=$1' : ''} group by r.id, v.version order by r.started_at desc limit 20`, pid ? [pid] : []);
  const live = list.filter(r => r.status === 'en_curso').map(r => r.id);
  const jobs = live.length ? await q("select run_id, kind, status, error from research_jobs where run_id = any($1)", [live]) : [];
  const uso = await q(`select pipeline_id, kind, calls, searches, (input_tokens+output_tokens)::float8 tokens from usage_metrics where month=date_trunc('month', now() at time zone 'utc')::date ${pid ? 'and pipeline_id=$1' : ''}`, pid ? [pid] : []);
  const limites = await q(`select m.pipeline_id, v.mission->'presupuesto' presupuesto from pipeline_missions m join pipeline_mission_versions v on v.pipeline_id=m.pipeline_id and v.id=m.active_version_id ${pid ? 'where m.pipeline_id=$1' : ''}`, pid ? [pid] : []);
  return { ejecuciones: list.map(r => ({ ...r, trabajos: jobs.filter(j => j.run_id === r.id).map(({ run_id, ...j }) => j) })), uso, limites };
});
module.exports = { rescore, start, startOne, cancel, tick, decide, getOpportunity, runs };
