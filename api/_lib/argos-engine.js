// Motor de búsqueda de Argos: orquesta cosecha, verificación y vigilancia
// sobre KV. Lo usan las acciones manuales de /api/argos y el cron diario.
//   harvestSegment(id)  busca candidatas de un segmento en las fuentes activas
//   verifyPending(ids)  contrasta cifras y clasifica con los criterios vigentes
//   watchCompanies(ids) revisa BORME/prensa desde la última vigilancia
//   runScheduled(deadline) lo que toque hoy, dentro del tiempo disponible

const crypto = require('crypto');
const store = require('./argos-store');
const ai = require('./argos-ai');
const SRC = require('../../argos/sources.js');
const SCORING = require('../../argos/scoring.js');
const CATALOG = require('../../argos/catalog.js');
const DIRCE = require('../../argos/data/dirce.json');
const GEO = require('../../argos/data/provinces.json');

// Plan automático: todas las provincias por tamaño de mercado (INE) y,
// en las mayores, cada sector. Ver SRC.autoPlan.
const planFor = motor => SRC.autoPlan(DIRCE, GEO.provinces, CATALOG.SECTORS, motor);

// Provincia por nombre (para búsquedas de ámbito nacional).
const plain = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/g, '');
const PROV_ALIAS = { coruna: '15', lacoruna: '15', acoruna: '15', bizkaia: '48', gipuzkoa: '20', araba: '01', alava: '01', arabaalava: '01', balears: '07', illesbalears: '07', baleares: '07', alacant: '03', castello: '12', girona: '17', lleida: '25', ourense: '32' };
function provinceIdOf(name) {
  const n = plain(String(name).split(/[\/(,]/)[0]);
  const p = GEO.provinces.find(x => plain(x.name) === n);
  return p ? p.id : (PROV_ALIAS[n] || '');
}

const now = () => new Date().toISOString();
const hash = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);

async function context() {
  const [settings, engine] = await Promise.all([store.getSettings(), store.getEngine()]);
  const s = settings || {};
  engine.segmentos = engine.segmentos || {};
  engine.fuentesDescubiertas = engine.fuentesDescubiertas || [];
  engine.pasadas = engine.pasadas || [];
  return { motor: SRC.mergeMotor(s.motor), config: SCORING.mergeConfig(s.config), engine };
}

function criteriosDe(config) {
  const c = config.criteria;
  return { ventasMin: c.ventas.min / 1e6, ventasMax: c.ventas.max / 1e6, empMin: c.empleados.min, empMax: c.empleados.max, antigMin: c.antiguedad.min };
}

function recordRun(engine, run) {
  engine.pasadas.unshift({ at: now(), ...run });
  engine.pasadas = engine.pasadas.slice(0, 60);
}

// Búsqueda de una zona concreta (la que el usuario mira en el mapa): usa la
// unidad del plan si existe y, si no, una equivalente con el mismo id, de
// modo que el plan la da por hecha y no la repite.
function unitFor(motor, provinciaId, sectorId) {
  const id = 'auto-' + (provinciaId || 'es') + '-' + (sectorId || 'todos');
  const found = planFor(motor).find(u => u.id === id);
  if (found) return found;
  const p = GEO.provinces.find(x => x.id === provinciaId);
  const sc = CATALOG.SECTORS.find(x => x.id === sectorId);
  if (provinciaId && !p) throw new Error('Provincia desconocida');
  if (sectorId && !sc) throw new Error('Sector desconocido');
  return { id, provinciaId: p ? p.id : '', provinciaNombre: p ? p.name : '', ccaa: p ? p.ccaa : '', sectorId: sc ? sc.id : '', sectorNombre: sc ? sc.label : '', universo: p ? SRC.universoDe(DIRCE, p.id) : 0, frecuenciaDias: Number(motor.repetirDias) || 120, activo: true, fase: 3 };
}

// --- 1. Cosecha ---------------------------------------------------------------
async function harvestSegment(segIdOrUnit) {
  const { motor, config, engine } = await context();
  const seg = typeof segIdOrUnit === 'object' ? segIdOrUnit : planFor(motor).find(s => s.id === segIdOrUnit);
  if (!seg) throw new Error('Segmento no encontrado');
  const [companies, candidates] = await Promise.all([store.listCompanies(), store.listCandidates()]);
  const idx = SRC.buildIndex([companies]);
  const candByKey = {};
  candidates.forEach(k => { candByKey[SRC.keyOf(k)] = k; candByKey['n:' + SRC.normName(k.nombre)] = k; });
  const plan = SRC.harvestPlan(seg, motor, engine.fuentesDescubiertas);
  const excluir = companies.filter(c => !seg.provinciaId || c.provincia === seg.provinciaId).map(c => c.name)
    .concat(candidates.filter(k => k.segmento === seg.id).map(k => k.nombre));

  let res;
  try {
    res = await ai.harvest({ segmento: seg, plan, criterios: criteriosDe(config), excluir });
  } catch (err) {
    engine.segmentos[seg.id] = { ...(engine.segmentos[seg.id] || {}), ultima: now(), error: err.message };
    recordRun(engine, { tipo: 'cosecha', segmento: seg.id, error: err.message });
    await store.setEngine(engine);
    throw err;
  }

  const nuevas = [], actualizadas = [];
  for (const x of res.candidatas || []) {
    if (!x.nombre) continue;
    const probe = { name: x.nombre, cif: x.cif };
    if (SRC.isKnown(idx, probe)) continue; // ya está en el radar
    const origen = { ...x.origen, detectado: now() };
    const prev = candByKey[SRC.keyOf(probe)] || candByKey['n:' + SRC.normName(x.nombre)];
    if (prev) {
      // Otra fuente que la menciona: más evidencia, no una candidata nueva.
      if (!(prev.origenes || []).some(o => o.url === origen.url)) {
        prev.origenes = [...(prev.origenes || []), origen].slice(0, 12);
        actualizadas.push(prev);
      }
      continue;
    }
    const k = {
      id: SRC.idFor(probe), nombre: x.nombre, cif: x.cif || '', web: x.web || '', municipio: x.municipio || '', provincia: x.provincia || seg.provinciaNombre || '',
      actividad: x.actividad || '', fundacion: x.fundacion, ventas: x.ventas, ventasAnio: x.ventasAnio, empleados: x.empleados, datosUrl: x.datosUrl || '',
      origenes: [origen], segmento: seg.id, sectorId: seg.sectorId || '', provinciaId: seg.provinciaId || '',
      estado: 'pendiente', creada: now()
    };
    candByKey[SRC.keyOf(k)] = k; candByKey['n:' + SRC.normName(k.nombre)] = k;
    nuevas.push(k);
  }
  await store.putCandidates([...nuevas, ...actualizadas]);

  // Las fuentes que encuentre el modelo se guardan para la próxima pasada.
  const known = new Set(engine.fuentesDescubiertas.map(f => f.url));
  let fuentesNuevas = 0;
  (res.fuentesDescubiertas || []).forEach(f => {
    if (!f.url || known.has(f.url)) return;
    known.add(f.url); fuentesNuevas++;
    engine.fuentesDescubiertas.push({ ...f, segmento: seg.id, activa: true, descubierta: now() });
  });
  engine.fuentesDescubiertas = engine.fuentesDescubiertas.slice(-300);
  engine.segmentos[seg.id] = { ultima: now(), encontradas: (res.candidatas || []).length, nuevas: nuevas.length, fuentesNuevas, error: null };
  recordRun(engine, { tipo: 'cosecha', segmento: seg.id, encontradas: (res.candidatas || []).length, nuevas: nuevas.length, masEvidencia: actualizadas.length, fuentesNuevas, consultas: (res.consultas || []).slice(0, 20), urls: (res.fuentesConsultadas || []).length });
  await store.setEngine(engine);
  await store.appendLog({ tipo: 'motor', detalle: `Cosecha ${seg.sectorNombre || ''} · ${seg.provinciaNombre || 'España'}: ${nuevas.length} nuevas` });
  return { nuevas: nuevas.length, masEvidencia: actualizadas.length, fuentesNuevas, encontradas: (res.candidatas || []).length, ids: nuevas.map(k => k.id), advertencias: res.advertencias || [] };
}

async function searchArea(provinciaId, sectorId) {
  const { motor } = await context();
  const u = unitFor(motor, provinciaId, sectorId);
  const r = await harvestSegment(u);
  // También las candidatas de esta zona que quedaron pendientes en pasadas anteriores.
  const pend = (await store.listCandidates()).filter(k => k.estado === 'pendiente' && k.segmento === u.id).map(k => k.id);
  return { ...r, segmento: u.id, provincia: u.provinciaNombre, sector: u.sectorNombre, pendientes: [...new Set([...r.ids, ...pend])] };
}

// --- 2. Verificación ---------------------------------------------------------
const pickNum = (v, fallback) => (v && v.valor != null ? v.valor : fallback);

async function verifyPending(ids) {
  const { motor, config, engine } = await context();
  const all = await store.listCandidates();
  let batch = ids && ids.length ? all.filter(k => ids.includes(k.id)) : all.filter(k => k.estado === 'pendiente');
  batch = batch.sort((a, b) => (b.origenes || []).length - (a.origenes || []).length).slice(0, Math.max(1, Number(motor.maxVerificarPorPasada) || 6));
  if (!batch.length) return { verificadas: 0, aptas: 0, altas: 0 };

  const res = await ai.verify(batch);
  const byRef = {};
  (res.empresas || []).forEach(e => { byRef[e.ref] = e; });
  const altas = [], updated = [];
  let aptas = 0;
  batch.forEach((k, i) => {
    const v = byRef[i];
    k.verificadaEn = now();
    if (!v) { k.estado = 'incompleta'; k.motivo = 'Sin resultados en la verificación'; updated.push(k); return; }
    k.verificacion = { fundacion: v.fundacion, ventas: v.ventas, empleados: v.empleados, administrador: v.administrador, situacion: v.situacion, grupo: v.grupo, notas: v.notas };
    if (v.razonSocial) k.razonSocial = v.razonSocial;
    if (v.cif) k.cif = v.cif;
    ['web', 'municipio', 'cnae', 'telefono'].forEach(f => { if (v[f]) k[f] = v[f]; });
    // Las cifras verificadas (con URL) prevalecen sobre las de la cosecha.
    k.fundacion = pickNum(v.fundacion, k.fundacion);
    k.ventas = pickNum(v.ventas, k.ventas);
    k.ventasAnio = (v.ventas && v.ventas.anio) || k.ventasAnio;
    k.empleados = pickNum(v.empleados, k.empleados);
    if (v.administrador && v.administrador.nombre) k.administrador = v.administrador.nombre;
    const cl = SRC.classify(k, config);
    k.criterios = cl.criterios;
    if (v.situacion && ['extinguida', 'concurso', 'absorbida'].includes(v.situacion)) { k.estado = 'fuera'; k.motivo = 'Situación: ' + v.situacion; }
    else { k.estado = cl.estado; k.motivo = v.grupo ? 'Pertenece a un grupo: ' + v.grupo : ''; }
    if (k.estado === 'apta') {
      aptas++;
      if (motor.autoAlta && !v.grupo) {
        if (!k.provinciaId && k.provincia) k.provinciaId = provinceIdOf(k.provincia);
        altas.push(SRC.candidateToCompany(k));
        k.estado = 'aceptada'; k.aceptadaEn = now(); k.companyId = k.id;
      }
    }
    updated.push(k);
  });
  await store.putCandidates(updated);
  if (altas.length) await store.putCompanies(altas);
  recordRun(engine, { tipo: 'verificacion', verificadas: batch.length, aptas, altas: altas.length });
  await store.setEngine(engine);
  await store.appendLog({ tipo: 'motor', detalle: `Verificación: ${batch.length} revisadas, ${aptas} cumplen, ${altas.length} al radar` });
  return { verificadas: batch.length, aptas, altas: altas.length, empresas: altas.map(c => ({ id: c.id, name: c.name, cif: c.cif, web: c.web, municipio: c.municipio, provinciaNombre: c.provinciaNombre, sectorNombre: c.sectorNombre })), advertencias: res.advertencias || [] };
}

// --- 3. Vigilancia -------------------------------------------------------------
function applyWatch(c, r) {
  const out = { ...c, vigiladoEn: r.revisadoEn, vigilancia: { revisadoEn: r.revisadoEn, resumen: r.resumen, advertencias: r.advertencias || [] } };
  const existing = new Set((c.eventos || []).map(e => e.id));
  const nuevos = (r.eventos || []).filter(e => e.url).map(e => ({ ...e, id: hash(e.tipo + '|' + (e.fecha || '') + '|' + e.url), detectado: r.revisadoEn, nuevo: true }))
    .filter(e => !existing.has(e.id));
  out.eventos = [...nuevos, ...(c.eventos || [])].slice(0, 100);

  // Los hechos nuevos completan la ficha; nunca borran lo que ya consta.
  const h = r.hechos || {};
  const sig = { ...(c.signals || {}) };
  let changed = false;
  const set = (k, v) => { if (v !== undefined && v !== null && v !== '' && sig[k] !== v) { sig[k] = v; changed = true; } };
  const cambioAdmin = nuevos.some(e => e.tipo === 'cambio_administrador' || e.tipo === 'relevo');
  if (h.administradorPrincipal && (cambioAdmin || !sig.administradorPrincipal)) set('administradorPrincipal', h.administradorPrincipal);
  if (h.anioNombramiento && (cambioAdmin || sig.anioNombramiento == null)) set('anioNombramiento', h.anioNombramiento);
  if (h.nombramientosNuevos != null && h.nombramientosNuevos > 0) set('nombramientosUltimos5', Math.max(Number(sig.nombramientosUltimos5) || 0, h.nombramientosNuevos));
  if (h.segundaGeneracion === 'si' || h.segundaGeneracion === 'no') { if (sig.segundaGeneracion == null || h.segundaGeneracion === 'si') set('segundaGeneracion', h.segundaGeneracion === 'si'); }
  if (h.directivoExterno === 'si' || h.directivoExterno === 'no') { if (sig.directivoExterno == null || h.directivoExterno === 'si') set('directivoExterno', h.directivoExterno === 'si'); }
  if (h.senalVenta) set('senalVenta', true);
  if (h.operacionCapital) set('operacionCapital', true);
  if (changed) { out.signals = sig; out.signalsAt = r.revisadoEn; }
  // Cuentas más recientes que las de la ficha.
  if (h.ventasAnio && h.ventas != null && (!c.ventasAnio || h.ventasAnio > c.ventasAnio)) {
    out.ventas = h.ventas; out.ventasAnio = h.ventasAnio;
    if (h.empleados != null) out.empleados = h.empleados;
  }
  return { company: out, nuevos: nuevos.length, cambios: changed };
}

async function watchCompanies(ids, { deadline } = {}) {
  const { motor, engine } = await context();
  const companies = await store.listCompanies();
  let list = ids && ids.length ? companies.filter(c => ids.includes(c.id)) : SRC.dueForWatch(companies, motor);
  list = list.slice(0, ids && ids.length ? 5 : Math.max(1, Number(motor.maxVigilarPorPasada) || 2));
  const out = [];
  for (const c of list) {
    if (deadline && Date.now() > deadline) break;
    try {
      const r = await ai.monitor(c, c.vigiladoEn || (c.research && c.research.investigadoEn) || null);
      const a = applyWatch(c, r);
      await store.putCompanies([a.company]);
      out.push({ id: c.id, nombre: c.name, eventos: a.nuevos, cambios: a.cambios });
    } catch (err) {
      out.push({ id: c.id, nombre: c.name, error: err.message });
    }
  }
  if (out.length) {
    recordRun(engine, { tipo: 'vigilancia', revisadas: out.length, eventos: out.reduce((n, x) => n + (x.eventos || 0), 0), detalle: out });
    await store.setEngine(engine);
    await store.appendLog({ tipo: 'motor', detalle: `Vigilancia: ${out.length} empresas, ${out.reduce((n, x) => n + (x.eventos || 0), 0)} eventos nuevos` });
  }
  return { revisadas: out };
}

// --- 3b. Investigación automática de la base -----------------------------------
// Las empresas importadas que cumplen los criterios se investigan solas (web,
// decisor, sucesión, cambios) y pasan a «Investigada» en el pipeline. Con tope
// diario para controlar el coste.
const today = () => new Date().toISOString().slice(0, 10);
// Errores que no se arreglan reintentando con otra empresa (clave, saldo, modelo).
const FATAL = /\b(401|403|404|429)\b|quota|billing|credit|deprecated|api key|OPENAI_API_KEY/i;
function quotaLeft(engine, motor) {
  const q = engine.investigacion && engine.investigacion.fecha === today() ? engine.investigacion.n : 0;
  return Math.max(0, (Number(motor.maxInvestigarDia) || 0) - q);
}
const sectorNombre = id => (CATALOG.SECTORS.find(s => s.id === id) || {}).label || '';
const provNombre = id => (GEO.provinces.find(p => p.id === id) || {}).name || '';

async function enrichCompanies({ provinciaId = '', sectorId = '', limit = 3, ids = null, deadline = 0, manual = false } = {}) {
  const { motor, config, engine } = await context();
  const companies = await store.listCompanies();
  let due = ids && ids.length ? companies.filter(c => ids.includes(c.id))
    : SRC.dueForResearch(companies, SCORING, config, motor, { provinciaId, sectorId });
  const pendientes = due.length;
  const cupo = manual ? limit : Math.min(limit, quotaLeft(engine, motor));
  due = due.slice(0, cupo);
  const hechas = [];
  for (const c of due) {
    if (deadline && Date.now() > deadline) break;
    try {
      const r = await ai.research({ ...c, provinciaNombre: c.provinciaNombre || provNombre(c.provincia), sectorNombre: sectorNombre(c.sector) });
      const patch = SRC.applyResearch(c, r, { scoring: SCORING, config });
      const out = { ...c, ...patch };
      delete out.researchError;
      if (!patch.motivoDescarte) delete out.motivoDescarte;
      await store.putCompanies([out]);
      hechas.push({ id: c.id, nombre: c.name, decisores: (out.decisionMakers || []).length, descartada: !!patch.motivoDescarte });
    } catch (err) {
      await store.putCompanies([{ ...c, researchError: { at: now(), message: err.message } }]);
      hechas.push({ id: c.id, nombre: c.name, error: err.message });
      if (FATAL.test(err.message)) break;
    }
  }
  if (hechas.length) {
    const q = engine.investigacion && engine.investigacion.fecha === today() ? engine.investigacion.n : 0;
    engine.investigacion = { fecha: today(), n: q + hechas.length };
    recordRun(engine, { tipo: 'investigacion', investigadas: hechas.length, detalle: hechas });
    await store.setEngine(engine);
    await store.appendLog({ tipo: 'motor', detalle: `Investigación automática: ${hechas.filter(h => !h.error).length} empresas investigadas` });
  }
  return { investigadas: hechas.filter(h => !h.error).length, descartadas: hechas.filter(h => h.descartada).length, errores: hechas.filter(h => h.error), empresas: hechas, pendientes: Math.max(0, pendientes - hechas.length), cupoRestante: quotaLeft(engine, motor) };
}

// --- 4. Programación (cron) --------------------------------------------------
// Una pasada al día con presupuesto de tiempo: verificar lo pendiente o
// cosechar un segmento vencido, y vigilar empresas si queda margen.
const STEP_MS = 140000; // margen para una llamada de investigación con herramientas web

// Un paso del motor: verificar candidatas pendientes o, si no hay, cosechar
// la siguiente búsqueda del plan. Devuelve qué hizo (o nada si está al día).
async function step() {
  const { motor, config, engine } = await context();
  // 1. Investigar las empresas de la base que cumplen (con tope diario).
  if (motor.investigarBase && quotaLeft(engine, motor) > 0) {
    const due = SRC.dueForResearch(await store.listCompanies(), SCORING, config, motor);
    if (due.length) {
      const r = await enrichCompanies({ limit: 1 });
      const fatal = r.errores.find(e => FATAL.test(e.error));
      if (r.investigadas || r.errores.length) return { tipo: 'investigacion', ...r, ...(fatal ? { error: fatal.error } : {}) };
    }
  }
  // 2. Descubrir empresas nuevas en la web (opcional: más caro).
  if (!motor.cosechaWeb) return { tipo: 'al_dia' };
  const pending = (await store.listCandidates()).filter(k => k.estado === 'pendiente');
  if (pending.length) return { tipo: 'verificacion', ...(await verifyPending()) };
  const due = SRC.dueSegments(planFor(motor), engine);
  if (due.length) {
    const u = due[0];
    const r = await harvestSegment(u.id).catch(e => ({ error: e.message }));
    return { tipo: 'cosecha', segmento: u.id, provincia: u.provinciaNombre, sector: u.sectorNombre, ...r };
  }
  return { tipo: 'al_dia' };
}

// Cron: tantos pasos como quepan en el tiempo de la función, y vigilancia
// de empresas del radar con el margen que quede.
async function runScheduled(deadline) {
  const { motor } = await context();
  if (!motor.activo) return { activo: false };
  const done = [];
  const left = () => deadline - Date.now();
  while (left() > STEP_MS) {
    const r = await step();
    done.push(r);
    if (r.tipo === 'al_dia' || r.error) break;
  }
  if (left() > STEP_MS) done.push({ vigilancia: await watchCompanies(null, { deadline: deadline - STEP_MS }) });
  return { activo: true, done };
}

module.exports = { enrichCompanies, searchArea, unitFor, harvestSegment, verifyPending, watchCompanies, runScheduled, step, applyWatch, planFor };
