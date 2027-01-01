// Argos 2.0 — reglas de negocio puras (sin red ni almacenamiento).
// UMD: lo usan el servidor (require), la interfaz (window.Argos2) y los tests.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Argos2 = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // --- Etapas del CRM -------------------------------------------------------
  const STAGES = [
    ['descubierta', 'Descubierta'], ['por_cualificar', 'Pendiente de cualificar'], ['cualificada', 'Cualificada'],
    ['stakeholders', 'Stakeholders identificados'], ['aproximacion', 'En aproximación'], ['contacto', 'Contacto establecido'],
    ['conversacion', 'En conversación'], ['reunion', 'Reunión'], ['propuesta', 'Propuesta'], ['ganada', 'Ganada'],
    ['perdida', 'Perdida'], ['nurturing', 'Nurturing'], ['descartada', 'Descartada']
  ].map(([id, label]) => ({ id, label, visible: true }));
  const STAGE_IDS = STAGES.map(s => s.id);
  const CLOSED = ['ganada', 'perdida', 'descartada'];
  const ACTIVE_RELATION = ['aproximacion', 'contacto', 'conversacion', 'reunion', 'propuesta'];
  // Etapas previas al trato personal: el motor puede moverlas; el resto, solo el usuario.
  const ENGINE_STAGES = ['descubierta', 'por_cualificar', 'cualificada', 'stakeholders'];

  // --- Scoring ----------------------------------------------------------------
  const DIMENSIONS = [
    { id: 'encaje', label: 'Encaje con la propuesta de valor', peso: 25 },
    { id: 'necesidad', label: 'Evidencia de necesidad', peso: 25 },
    { id: 'momento', label: 'Momento comercial', peso: 20 },
    { id: 'accesibilidad', label: 'Accesibilidad a decisores', peso: 15 },
    { id: 'potencial', label: 'Potencial económico', peso: 10 },
    { id: 'fiabilidad', label: 'Fiabilidad de la información', peso: 5 }
  ];
  const DEFAULT_WEIGHTS = Object.fromEntries(DIMENSIONS.map(d => [d.id, d.peso]));
  const ROLES = {
    comprador_economico: 'Comprador económico', decisor_funcional: 'Decisor funcional', sponsor: 'Sponsor interno',
    influenciador: 'Influenciador', validador_tecnico: 'Validador técnico', gatekeeper: 'Gatekeeper'
  };
  const FREQUENCIES = { semanal: 7, quincenal: 14, mensual: 30 };
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const round5 = n => Math.round(n / 5) * 5;

  // --- URLs y trazabilidad ----------------------------------------------------
  function safeUrl(u) {
    try { const x = new URL(String(u || '').trim()); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; }
  }
  function urlKey(u) {
    const s = safeUrl(u); if (!s) return '';
    const x = new URL(s);
    [...x.searchParams.keys()].forEach(k => { if (/^(utm_|gclid|fbclid)/i.test(k)) x.searchParams.delete(k); });
    return x.hostname.replace(/^www\./, '').toLowerCase() + x.pathname.replace(/\/+$/, '') + (x.search || '');
  }
  function domainOf(u) { const s = safeUrl(u); return s ? new URL(s).hostname.replace(/^www\./, '').toLowerCase() : ''; }
  // ¿El buscador consultó de verdad la fuente que cita el modelo?
  //   'consultada' misma URL · 'dominio' mismo sitio, otra página · 'no_contrastada'
  function traceUrl(url, consulted) {
    const k = urlKey(url); if (!k) return 'no_contrastada';
    if (consulted.some(c => urlKey(c) === k)) return 'consultada';
    const d = domainOf(url);
    return consulted.some(c => domainOf(c) === d) ? 'dominio' : 'no_contrastada';
  }
  // Un hecho solo queda «verificado» si el modelo lo da por publicado Y la
  // página citada figura entre las que abrió o devolvió el buscador.
  function traceEvidence(list, consulted) {
    return (list || []).map(e => {
      const traza = traceUrl(e.url, consulted || []);
      const tipo = e.tipo === 'verificado' && traza !== 'consultada' ? 'estimacion' : e.tipo;
      return { ...e, url: safeUrl(e.url), traza, tipo };
    });
  }

  // --- Deduplicación (siempre dentro de un pipeline) --------------------------
  const LEGAL = /\b(s\.?\s?l\.?\s?u?|s\.?\s?a\.?\s?u?|ltd|limited|inc|llc|gmbh|plc|s\.?c\.?p\.?|sociedad limitada|sociedad anonima)\b\.?/g;
  function normName(s) {
    const base = String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[,;]/g, ' ');
    const clean = t => t.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    return clean(base.replace(LEGAL, ' ')) || clean(base);
  }
  // Sitios que alojan páginas de terceros: su dominio no identifica a la empresa.
  const SHARED_HOSTS = /(^|\.)(linkedin|facebook|instagram|twitter|x|youtube|google|wordpress|blogspot|wixsite|einforma|infoempresa|axesor|eleconomista|expansion|wikipedia)\.[a-z.]+$/;
  function orgKeys(o) {
    const out = [], n = normName(o.nombre), d = domainOf(/^https?:/i.test(o.web || '') ? o.web : o.web ? 'https://' + o.web : '');
    if (n) out.push('n:' + n);
    if (d && !SHARED_HOSTS.test(d)) out.push('d:' + d);
    return out;
  }

  // --- Elegibilidad · Confianza · Opportunity Score ---------------------------
  // Tres conceptos separados: cumplir requisitos, fiabilidad de las pruebas y atractivo.
  function eligibility(criterios, evaluacion) {
    const byId = Object.fromEntries((evaluacion || []).map(e => [e.id, e]));
    const items = (criterios || []).map(c => {
      const e = byId[c.id] || {};
      const estado = ['cumple', 'no_cumple'].includes(e.estado) ? e.estado : 'por_confirmar';
      return { id: c.id, texto: c.texto, tipo: c.tipo, estado, motivo: e.motivo || '', url: safeUrl(e.url) };
    });
    // Requisito: falla si no se cumple. Exclusión: «no_cumple» significa que la empresa incurre en ella.
    const fallos = items.filter(i => i.estado === 'no_cumple');
    const dudas = items.filter(i => i.estado === 'por_confirmar');
    return { estado: fallos.length ? 'no_elegible' : dudas.length ? 'por_confirmar' : 'elegible', items, fallos: fallos.length, dudas: dudas.length };
  }

  // Fiabilidad: calidad y diversidad de las pruebas, no su cantidad. A partir de
  // tres sitios distintos publicar más no suma nada.
  function confidence(evidencias, elig) {
    const ev = evidencias || [];
    if (!ev.length) return { valor: 0, banda: 'baja', motivos: ['Sin evidencias con fuente'] };
    const ver = ev.filter(e => e.tipo === 'verificado');
    const ratio = ver.length / ev.length;
    const doms = new Set(ver.map(e => domainOf(e.url)).filter(Boolean)).size;
    const total = elig ? elig.items.length : 0;
    const resuelto = total ? (total - elig.dudas) / total : 1;
    // Con un solo sitio, por buenas que sean las pruebas, la confianza no llega a «alta».
    const valor = round5(clamp(45 * ratio + 30 * Math.min(doms, 3) / 3 + 25 * resuelto, 0, doms < 2 ? 65 : 100));
    const motivos = [`${ver.length} de ${ev.length} datos con fuente consultada`, `${doms} ${doms === 1 ? 'sitio distinto' : 'sitios distintos'}`];
    if (elig && elig.dudas) motivos.push(`${elig.dudas} ${elig.dudas === 1 ? 'requisito' : 'requisitos'} por confirmar`);
    return { valor, banda: valor >= 70 ? 'alta' : valor >= 40 ? 'media' : 'baja', motivos };
  }

  // Accesibilidad: se calcula con los decisores realmente localizados.
  function accessibility(stakeholders) {
    const ok = (stakeholders || []).filter(s => s.verificado);
    if (!ok.length) return { nivel: null, motivo: 'Decisores todavía sin identificar' };
    const deciden = ok.filter(s => ['comprador_economico', 'decisor_funcional'].includes(s.rol));
    const conPerfil = ok.filter(s => s.perfilUrl);
    const nivel = clamp(1 + Math.min(deciden.length, 2) + (conPerfil.length ? 1 : 0) + (ok.length >= 3 ? 1 : 0), 0, 5);
    return { nivel, motivo: `${ok.length} con cargo contrastado, ${deciden.length} con capacidad de decisión, ${conPerfil.length} con perfil localizado` };
  }

  // dims: { encaje:{nivel 0-5|null, motivo}, necesidad, momento, potencial }
  function opportunityScore({ dims, pesos, evidencias, stakeholders, elig }) {
    const w = { ...DEFAULT_WEIGHTS, ...(pesos || {}) }, conf = confidence(evidencias, elig), d = dims || {};
    const conPrueba = tema => (evidencias || []).some(e => e.dimension === tema && e.tipo === 'verificado');
    const items = DIMENSIONS.map(def => {
      let nivel = null, motivo = '';
      if (def.id === 'accesibilidad') ({ nivel, motivo } = accessibility(stakeholders));
      else if (def.id === 'fiabilidad') { nivel = conf.valor / 20; motivo = conf.motivos.join(' · '); }
      else if (d[def.id]) {
        nivel = Number.isFinite(d[def.id].nivel) ? clamp(d[def.id].nivel, 0, 5) : null; motivo = d[def.id].motivo || '';
        // Sin una prueba contrastada, la necesidad y el momento son hipótesis: tope 2 de 5.
        if (nivel > 2 && (def.id === 'necesidad' || def.id === 'momento') && !conPrueba(def.id)) { nivel = 2; motivo += ' (hipótesis sin prueba contrastada: puntuación limitada)'; }
      }
      return { id: def.id, label: def.label, peso: Number(w[def.id]) || 0, nivel, motivo };
    });
    // Lo desconocido no suma ni resta: se excluye del cálculo y se avisa.
    const known = items.filter(i => i.nivel != null && i.peso > 0), sum = known.reduce((a, i) => a + i.peso, 0);
    const all = items.reduce((a, i) => a + i.peso, 0);
    const analizada = ['encaje', 'necesidad', 'momento'].some(k => items.find(i => i.id === k).nivel != null);
    const valor = analizada && sum ? round5(known.reduce((a, i) => a + i.peso * i.nivel / 5, 0) / sum * 100) : null;
    return { valor, cobertura: all ? Math.round(sum / all * 100) : 0, pendientes: items.filter(i => i.nivel == null && i.peso > 0).map(i => i.label), items, confianza: conf };
  }

  function priority(score, elig, umbrales) {
    const u = { ...DEFAULT_THRESHOLDS, ...(umbrales || {}) };
    if (elig && elig.estado === 'no_elegible') return 'no_elegible';
    if (!score || score.valor == null) return 'sin_analizar';
    if (score.valor >= u.prioritaria && score.confianza.valor >= u.confianzaMin) return 'prioritaria';
    return score.valor >= u.cualificada ? 'interesante' : 'baja';
  }
  const DEFAULT_THRESHOLDS = { prioritaria: 70, cualificada: 50, confianzaMin: 40 };

  // Recalcula todo lo derivado de una oportunidad con la misión vigente.
  function evaluate(opp, mission) {
    const m = mission || {}, elig = eligibility(criteriaOf(m), opp.evaluacion);
    const score = opportunityScore({ dims: opp.dimensiones, pesos: m.scoring, evidencias: opp.evidencias, stakeholders: opp.stakeholders, elig });
    return { ...opp, elegibilidad: elig, score, prioridad: opp.dimensiones ? priority(score, elig, m.umbrales) : 'sin_analizar' };
  }
  function criteriaOf(m) {
    return [...(m.elegibilidad || []).map((t, i) => ({ id: 'req' + (i + 1), texto: t, tipo: 'requisito' })),
      ...(m.exclusion || []).map((t, i) => ({ id: 'exc' + (i + 1), texto: t, tipo: 'exclusion' }))];
  }

  // --- Commercial Intelligence Mission -----------------------------------------
  const DEFAULT_BUDGET = { busquedasMes: 300, tokensMes: 3000000 };
  const EMPTY_BRIEF = {
    nombre: '', producto: '', propuestaValor: '', problemas: '', clienteIdeal: '', mercados: '',
    tiposOrganizacion: '', sectores: '', requisitos: '', deseables: '', exclusiones: '', stakeholders: '', senales: '',
    fuentes: '', frecuencia: 'semanal', oportunidadesPorCiclo: 5, documentacion: '', aclaraciones: ''
  };
  const BRIEF_REQUIRED = { nombre: 'Nombre de la iniciativa', producto: 'Producto o servicio', propuestaValor: 'Propuesta de valor', problemas: 'Problemas que resuelve', clienteIdeal: 'Cliente ideal', mercados: 'Mercados' };
  const briefMissing = b => Object.keys(BRIEF_REQUIRED).filter(k => !String((b || {})[k] || '').trim());

  const strs = (v, max = 20) => (Array.isArray(v) ? v : []).map(x => String(x || '').trim().slice(0, 600)).filter(Boolean).slice(0, max);
  const txt = (v, n = 2000) => String(v == null ? '' : v).trim().slice(0, n);
  const num = (v, d, a, b) => { const n = Number(v); return v === '' || v == null || !Number.isFinite(n) ? d : clamp(Math.round(n), a, b); };
  function normalizeMission(m) {
    m = m || {}; const icp = m.icp || {}, ap = m.aproximacion || {}, ca = m.cadencia || {}, pr = m.presupuesto || {}, um = m.umbrales || {};
    return {
      resumen: txt(m.resumen),
      icp: { descripcion: txt(icp.descripcion), tiposOrganizacion: strs(icp.tiposOrganizacion), sectores: strs(icp.sectores), geografias: strs(icp.geografias), deseables: strs(icp.deseables) },
      elegibilidad: strs(m.elegibilidad), exclusion: strs(m.exclusion), hipotesis: strs(m.hipotesis), buyingSignals: strs(m.buyingSignals), fuentes: strs(m.fuentes),
      estrategiaBusqueda: (Array.isArray(m.estrategiaBusqueda) ? m.estrategiaBusqueda : []).slice(0, 12).map(e => ({ angulo: txt(e.angulo, 300), consultas: strs(e.consultas, 6) })).filter(e => e.angulo),
      stakeholders: (Array.isArray(m.stakeholders) ? m.stakeholders : []).slice(0, 12).map(s => ({ rol: ROLES[s.rol] ? s.rol : 'influenciador', cargos: strs(s.cargos, 12), motivo: txt(s.motivo, 400) })).filter(s => s.cargos.length),
      scoring: Object.fromEntries(DIMENSIONS.map(d => [d.id, num((m.scoring || {})[d.id], d.peso, 0, 100)])),
      umbrales: { prioritaria: num(um.prioritaria, 70, 0, 100), cualificada: num(um.cualificada, 50, 0, 100), confianzaMin: num(um.confianzaMin, 40, 0, 100) },
      aproximacion: { enfoque: txt(ap.enfoque), tono: txt(ap.tono, 400), primerMensaje: txt(ap.primerMensaje, 600), evitar: strs(ap.evitar) },
      cadencia: { frecuencia: FREQUENCIES[ca.frecuencia] ? ca.frecuencia : 'semanal', oportunidadesPorCiclo: num(ca.oportunidadesPorCiclo, 5, 1, 20), dia: num(ca.dia, 1, 1, 7), hora: num(ca.hora, 8, 0, 23) },
      presupuesto: { busquedasMes: num(pr.busquedasMes, DEFAULT_BUDGET.busquedasMes, 0, 100000), tokensMes: num(pr.tokensMes, DEFAULT_BUDGET.tokensMes, 0, 1e9) },
      supuestos: strs(m.supuestos)
    };
  }
  // Lo mínimo para poder activar una misión. Devuelve los problemas en lenguaje claro.
  function missionProblems(m) {
    const n = normalizeMission(m), out = [];
    if (!n.icp.descripcion) out.push('Falta describir el cliente ideal');
    if (!n.icp.geografias.length) out.push('Falta al menos un mercado geográfico');
    if (!n.estrategiaBusqueda.length) out.push('Falta al menos un ángulo de búsqueda');
    if (!n.buyingSignals.length) out.push('Falta al menos una señal de oportunidad');
    if (!n.stakeholders.length) out.push('Falta al menos un perfil de decisor');
    if (Object.values(n.scoring).reduce((a, b) => a + b, 0) !== 100) out.push('Los pesos del scoring deben sumar 100');
    if (n.umbrales.cualificada > n.umbrales.prioritaria) out.push('El umbral de cualificada no puede superar al de prioritaria');
    if (!n.presupuesto.busquedasMes || !n.presupuesto.tokensMes) out.push('El presupuesto de investigación está a cero');
    return out;
  }

  // --- Presupuesto ------------------------------------------------------------
  // Coste previsto de cada función, para no lanzar lo que no cabe en el límite mensual.
  const JOB_COST = { discovery: { busquedas: 14, tokens: 120000 }, research: { busquedas: 10, tokens: 90000 }, stakeholders: { busquedas: 8, tokens: 60000 }, monitoring: { busquedas: 5, tokens: 40000 } };
  // Tamaño máximo de una investigación completa. Se investiga algo más de lo
  // pedido porque parte de lo encontrado se cae al comprobarlo.
  function runPlan(mission) {
    const m = mission || {}, n = clamp(((m.cadencia || {}).oportunidadesPorCiclo) || 5, 1, 20);
    const p = { objetivo: n, angulos: Math.min(Math.ceil(n / 3), 4, (m.estrategiaBusqueda || []).length), investigar: Math.ceil(n * 1.5), decisores: n };
    const t = k => p.angulos * JOB_COST.discovery[k] + p.investigar * JOB_COST.research[k] + p.decisores * JOB_COST.stakeholders[k];
    return { ...p, busquedas: t('busquedas'), tokens: t('tokens') };
  }
  function budgetAllows(presupuesto, uso, enCurso, tipo) {
    const p = { ...DEFAULT_BUDGET, ...(presupuesto || {}) }, u = uso || {};
    const res = (enCurso || []).reduce((a, t) => ({ b: a.b + JOB_COST[t].busquedas, t: a.t + JOB_COST[t].tokens }), { b: 0, t: 0 });
    return (Number(u.busquedas) || 0) + res.b + JOB_COST[tipo].busquedas <= p.busquedasMes && (Number(u.tokens) || 0) + res.t + JOB_COST[tipo].tokens <= p.tokensMes;
  }

  // --- Siguiente mejor acción (reglas transparentes, sin IA) --------------------
  const DAY = 86400000;
  const daysSince = (iso, now) => iso ? Math.floor(((now || Date.now()) - new Date(iso).getTime()) / DAY) : null;
  function nextAction(o, now) {
    now = now || Date.now();
    const A = (accion, motivo, urgencia, mensaje) => ({ accion, motivo, urgencia, mensaje: mensaje || null });
    if (CLOSED.includes(o.etapa)) return null;
    const venc = (o.tareas || []).filter(t => !t.hecha && t.fecha && new Date(t.fecha + 'T00:00:00').getTime() <= now).sort((a, b) => a.fecha < b.fecha ? -1 : 1)[0];
    if (venc) return { ...A(venc.texto, 'Tarea programada para el ' + venc.fecha.split('-').reverse().join('/'), 3), tareaId: venc.id };
    if (o.seguimiento && new Date(o.seguimiento + 'T00:00:00').getTime() <= now) return A('Hacer el seguimiento previsto', 'Lo fijaste para el ' + o.seguimiento.split('-').reverse().join('/'), 3, 'seguimiento');
    if (o.seguimiento && ACTIVE_RELATION.includes(o.etapa)) return null;
    const ult = daysSince(o.ultimaInteraccion, now);
    const senal = (o.senales || []).find(s => s.nueva && s.relevante);
    if (senal && ACTIVE_RELATION.concat('nurturing').includes(o.etapa)) return A('Retomar el contacto con esta novedad: ' + senal.titulo, 'Señal reciente detectada en la vigilancia', 2, 'valor');
    const contacto = (o.stakeholders || []).find(s => s.verificado && ['comprador_economico', 'decisor_funcional', 'sponsor'].includes(s.rol)) || (o.stakeholders || []).find(s => s.verificado);
    const quien = contacto ? contacto.nombre : 'el decisor';
    switch (o.etapa) {
      case 'descubierta': return null; // trabaja el motor
      case 'por_cualificar': return A('Decidir si merece la pena', o.elegibilidad && o.elegibilidad.dudas ? `Quedan ${o.elegibilidad.dudas} requisitos por confirmar` : 'Análisis terminado, falta tu criterio', o.prioridad === 'prioritaria' ? 2 : 1);
      case 'cualificada': return contacto ? A(`Invitar a ${quien} a conectar`, 'Ya hay un decisor identificado', 2, 'invitacion') : A('Localizar a los decisores', 'Cualificada, pero sin interlocutor contrastado', 1);
      case 'stakeholders': return A(`Invitar a ${quien} a conectar`, 'Decisores identificados y sin primer contacto', o.prioridad === 'prioritaria' ? 3 : 2, 'invitacion');
      case 'aproximacion': return ult == null || ult >= 7 ? A(`Comprobar si ${quien} ha respondido`, ult == null ? 'Sin interacción registrada' : `Han pasado ${ult} días`, 2, 'seguimiento') : null;
      case 'contacto': return ult == null || ult >= 2 ? A(`Escribir a ${quien} tras la conexión`, 'Contacto establecido, falta abrir conversación', 2, 'post_conexion') : null;
      case 'conversacion': return ult == null || ult >= 5 ? A(`Proponer una reunión a ${quien}`, ult == null ? 'Conversación sin fecha registrada' : `${ult} días desde la última interacción`, 2, 'reunion') : null;
      case 'reunion': return ult == null || ult >= 3 ? A('Cerrar los siguientes pasos de la reunión', 'Anota el resultado y decide si procede una propuesta', 2, 'seguimiento') : null;
      case 'propuesta': return ult == null || ult >= 6 ? A('Hacer seguimiento de la propuesta', ult == null ? 'Sin interacción registrada' : `${ult} días sin novedades`, 3, 'seguimiento') : null;
      case 'nurturing': return ult == null || ult >= 45 ? A('Reactivar la relación con algo útil', ult == null ? 'Sin contacto registrado' : `${ult} días sin contacto`, 1, 'reactivacion') : null;
    }
    return null;
  }

  // --- Mensajes ----------------------------------------------------------------
  const MESSAGE_TYPES = {
    invitacion: { label: 'Invitación de LinkedIn', max: 200 }, post_conexion: { label: 'Tras conectar', max: 600 }, seguimiento: { label: 'Seguimiento', max: 600 },
    reunion: { label: 'Solicitud de reunión', max: 700 }, introduccion: { label: 'Petición de introducción', max: 700 }, reactivacion: { label: 'Reactivar relación', max: 600 }, valor: { label: 'Aportar contenido de valor', max: 700 }
  };
  const CHANNELS = { linkedin: 'LinkedIn', email: 'Email', llamada: 'Llamada', reunion: 'Reunión', nota: 'Nota' };
  const LANGUAGES = { es: 'Español', en: 'Inglés', pt: 'Portugués', fr: 'Francés', it: 'Italiano', de: 'Alemán', ca: 'Catalán' };
  // Etapa a la que lleva un hecho ya ocurrido. Nunca retrocede ni salta a reunión o propuesta.
  function stageAfter(stage, event) {
    if (event === 'enviado') return ENGINE_STAGES.includes(stage) || stage === 'nurturing' ? 'aproximacion' : stage;
    if (event === 'conexion') return ENGINE_STAGES.concat('aproximacion', 'nurturing').includes(stage) ? 'contacto' : stage;
    if (event === 'respuesta') return ENGINE_STAGES.concat('aproximacion', 'contacto', 'nurturing').includes(stage) ? 'conversacion' : stage;
    return stage;
  }
  const DELICATE = /\b(edad|jubila\p{L}*|sucesi[oó]n|sucesor\p{L}*|relevo generacional|herencia|heredero\p{L}*|deudas?|endeudamiento|p[eé]rdidas|insolven\p{L}*|concurso de acreedores|dificultades (?:financieras|econ[oó]micas)|despidos?|retire(?:ment|d)?|succession|heirs?|insolven\p{L}*|financial (?:difficult|trouble)\p{L}*|layoffs?)(?![\p{L}])/iu;
  const SPAMMY = /\b(oferta exclusiva|sin compromiso|l[ií]der(?:es)? del sector|soluciones? innovadoras?|revoluci[oó]n\p{L}*|incre[ií]ble|no pierda|game.?chang\p{L}*|cutting.?edge|limited time)(?![\p{L}])/iu;
  function reviewMessage(tipo, texto) {
    const max = (MESSAGE_TYPES[tipo] || {}).max || 700, out = [], d = DELICATE.exec(texto || ''), s = SPAMMY.exec(texto || '');
    if ((texto || '').length > max) out.push(`Supera ${max} caracteres (${texto.length})`);
    if (d) out.push(`Menciona un asunto delicado: «${d[0]}»`);
    if (s) out.push(`Suena a publicidad: «${s[0]}»`);
    if (/[\[{<][^\]}>]{2,30}[\]}>]/.test(texto || '')) out.push('Queda un hueco sin rellenar');
    return out;
  }

  // --- Resúmenes ------------------------------------------------------------------
  const PRIO_ORDER = { prioritaria: 0, interesante: 1, sin_analizar: 2, baja: 3, no_elegible: 4 };
  const byPriority = (a, b) => (PRIO_ORDER[a.prioridad] ?? 9) - (PRIO_ORDER[b.prioridad] ?? 9) || ((b.score || {}).valor || 0) - ((a.score || {}).valor || 0) || String(a.id).localeCompare(String(b.id));
  // Brief semanal: pocas oportunidades y solo si están suficientemente investigadas.
  function weeklyBrief(opps, mission, now) {
    now = now || Date.now(); const max = Math.min(5, ((mission || {}).cadencia || {}).oportunidadesPorCiclo || 5);
    const abiertas = opps.filter(o => !CLOSED.includes(o.etapa));
    return {
      destacadas: abiertas.filter(o => ['prioritaria', 'interesante'].includes(o.prioridad) && ENGINE_STAGES.includes(o.etapa) && o.investigadaEn).sort(byPriority).slice(0, max).map(o => o.id),
      seguimientos: abiertas.filter(o => ACTIVE_RELATION.concat('nurturing').includes(o.etapa) && nextAction(o, now)).map(o => o.id),
      senales: abiertas.flatMap(o => (o.senales || []).filter(s => s.relevante && s.origen === 'vigilancia' && daysSince(s.detectada, now) <= 7).map(s => ({ oppId: o.id, titulo: s.titulo }))).slice(0, 8),
      nuevas: opps.filter(o => daysSince(o.creada, now) < 7).length,
      descartadas: opps.filter(o => o.etapa === 'descartada' && daysSince(o.actualizada, now) < 7).length
    };
  }
  function kpis(opps) {
    const n = f => opps.filter(f).length, alcanzo = id => n(o => (o.etapasAlcanzadas || []).includes(id) || o.etapa === id);
    const motivos = {}; opps.filter(o => ['descartada', 'perdida'].includes(o.etapa)).forEach(o => { const k = o.motivoCierre || 'Sin motivo'; motivos[k] = (motivos[k] || 0) + 1; });
    return {
      total: opps.length, porCualificar: n(o => o.etapa === 'por_cualificar'), prioritarias: n(o => o.prioridad === 'prioritaria' && !CLOSED.includes(o.etapa)),
      relaciones: n(o => ACTIVE_RELATION.includes(o.etapa)), reuniones: n(o => o.etapa === 'reunion'), ganadas: n(o => o.etapa === 'ganada'),
      embudo: ['cualificada', 'aproximacion', 'contacto', 'conversacion', 'reunion', 'propuesta', 'ganada'].map(id => ({ id, n: alcanzo(id) })),
      motivos,
      valorAbierto: opps.filter(o => !CLOSED.includes(o.etapa)).reduce((a, o) => a + (Number(o.valorEstimado) || 0), 0)
    };
  }

  const FEEDBACK = { excelente: 'Excelente encaje', interesante: 'Interesante', investigar_mas: 'Necesita más investigación', no_encaja: 'No encaja', no_es_momento: 'No es el momento', info_incorrecta: 'Información incorrecta' };
  const DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

  // Misión a partir de lo escrito, sin IA: reparte el texto del usuario en los
  // apartados y no añade nada propio. Lo que falte lo señala missionProblems().
  const split = t => String(t || '').split(/\n|;|,(?!\d)/).map(x => x.replace(/^[\s·•\-*]+/, '').trim()).filter(Boolean);
  function missionFromBrief(b) {
    b = { ...EMPTY_BRIEF, ...(b || {}) };
    const senales = split(b.senales), tipos = split(b.tiposOrganizacion), mercados = split(b.mercados), cargos = split(b.stakeholders);
    return normalizeMission({
      resumen: b.propuestaValor, icp: { descripcion: b.clienteIdeal, tiposOrganizacion: tipos, sectores: split(b.sectores), geografias: mercados, deseables: split(b.deseables) },
      elegibilidad: split(b.requisitos), exclusion: split(b.exclusiones), hipotesis: split(b.problemas), buyingSignals: senales, fuentes: split(b.fuentes),
      estrategiaBusqueda: senales.slice(0, 6).map(s => ({ angulo: [tipos.join(' / ') || b.clienteIdeal, s, mercados.join(', ')].filter(Boolean).join(' · '), consultas: [] })),
      stakeholders: cargos.length ? [{ rol: 'decisor_funcional', cargos, motivo: 'Indicado por ti; ajusta el rol de cada cargo' }] : [],
      cadencia: { frecuencia: b.frecuencia, oportunidadesPorCiclo: b.oportunidadesPorCiclo }
    });
  }
  const cleanBrief = b => Object.fromEntries(Object.keys(EMPTY_BRIEF).map(k => [k, k === 'oportunidadesPorCiclo' ? num((b || {})[k], 5, 1, 20) : k === 'frecuencia' ? (FREQUENCIES[(b || {})[k]] ? b[k] : 'semanal') : txt((b || {})[k], k === 'documentacion' ? 12000 : 3000)]));

  return {
    STAGES, STAGE_IDS, CLOSED, ACTIVE_RELATION, ENGINE_STAGES, DIMENSIONS, DEFAULT_WEIGHTS, DEFAULT_THRESHOLDS, ROLES, FREQUENCIES, DEFAULT_BUDGET, JOB_COST, EMPTY_BRIEF, BRIEF_REQUIRED, MESSAGE_TYPES, CHANNELS, LANGUAGES, stageAfter, FEEDBACK, DAYS,
    safeUrl, urlKey, domainOf, traceUrl, traceEvidence, normName, orgKeys, eligibility, confidence, accessibility, opportunityScore, priority, evaluate, criteriaOf,
    briefMissing, cleanBrief, missionFromBrief, normalizeMission, missionProblems, budgetAllows, runPlan, daysSince, nextAction, reviewMessage, byPriority, weeklyBrief, kpis
  };
});
