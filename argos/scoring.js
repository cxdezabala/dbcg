// Argos — motor de selección y scoring de PyMEs.
// Archivo UMD sin dependencias: lo carga argos.html con <script src> (expone
// window.ArgosScoring) y lo importan los tests de Node (module.exports).
//
// Modelo (valores por defecto = criterios definidos por DBCG, versión 2):
//   Selección (filtro duro): 20-49 empleados, 7,5M€ < ventas < 20M€ y al
//   menos 20 años. Si el año de fundación aún no consta, la empresa entra
//   como «antigüedad por verificar» (la investigación lo completa).
//   Scoring (0-100):
//     empleados    25 pts · lineal de 20 a 49
//     ventas       35 pts · 15 pts al cumplir el mínimo -> 35 en el tope
//     información pública 40 pts · sucesión, señales de venta o relevo,
//                  transformación y cambios recientes (BORME, prensa)
//   La antigüedad es requisito, no puntúa (peso 0). El total se normaliza
//   a 100 sobre la suma de pesos activos.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ArgosScoring = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CURRENT_YEAR = new Date().getFullYear();

  var CONFIG_VERSION = 2;
  var DEFAULT_CONFIG = {
    version: CONFIG_VERSION,
    criteria: {
      empleados: { label: 'Empleados', unit: 'pers.', min: 20, max: 49, peso: 25, puntosMin: 0, direccion: 'asc', minInclusive: true, maxInclusive: true },
      ventas: { label: 'Ventas', unit: '€', min: 7500000, max: 20000000, peso: 35, puntosMin: 15, direccion: 'asc', minInclusive: false, maxInclusive: false },
      antiguedad: { label: 'Antigüedad', unit: 'años', min: 20, max: null, cap: 50, peso: 0, puntosMin: 0, direccion: 'asc', minInclusive: true, permitirDesconocido: true }
    },
    signals: {
      peso: 40,
      label: 'Información pública',
      items: {
        sucesion: { label: 'Sucesión sin resolver', puntos: 40 },
        senalVenta: { label: 'Señal de venta, relevo o búsqueda de socio', puntos: 20 },
        transformacion: { label: 'Retos de transformación (procesos, digitalización, modelo)', puntos: 20 },
        cambios: { label: 'Cambios recientes (BORME, prensa, vigilancia)', puntos: 20 }
      }
    },
    tiers: { A: 70, B: 50 }
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  // Mezcla profunda de una configuración guardada sobre la por defecto, para
  // que añadir criterios nuevos en el futuro no rompa configuraciones viejas.
  function mergeConfig(saved) {
    var base = clone(DEFAULT_CONFIG);
    if (!saved || typeof saved !== 'object') return base;
    // Configuraciones de un modelo anterior: se adopta el nuevo modelo.
    if ((saved.version || 1) < CONFIG_VERSION) return base;
    (function merge(dst, src) {
      Object.keys(src).forEach(function (k) {
        if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k]) && dst[k] && typeof dst[k] === 'object') merge(dst[k], src[k]);
        else if (src[k] !== undefined) dst[k] = src[k];
      });
    })(base, saved);
    return base;
  }

  function antiguedadDe(company, year) {
    if (company.fundacion == null) return null;
    return (year || CURRENT_YEAR) - Number(company.fundacion);
  }

  function valueOf(key, company, year) {
    if (key === 'antiguedad') return antiguedadDe(company, year);
    var v = company[key];
    return v == null || v === '' ? null : Number(v);
  }

  function inRange(value, c) {
    if (value == null || isNaN(value)) return false;
    if (c.min != null && (c.minInclusive === false ? value <= c.min : value < c.min)) return false;
    if (c.max != null && (c.maxInclusive === false ? value >= c.max : value > c.max)) return false;
    return true;
  }

  // Puntos de un criterio. Lineal entre puntosMin (en el límite inferior) y
  // peso (en el tope). El tope es `max` o, si no hay máximo, `cap`.
  // direccion 'desc' invierte la escala (más puntos cuanto más cerca del mínimo).
  function criterionPoints(value, c) {
    if (value == null || isNaN(value)) return 0;
    var lo = c.min != null ? c.min : 0;
    var hi = c.max != null ? c.max : (c.cap != null ? c.cap : lo);
    var t = hi > lo ? (value - lo) / (hi - lo) : 1;
    t = Math.max(0, Math.min(1, t));
    if (c.direccion === 'desc') t = 1 - t;
    var pmin = Math.max(0, Math.min(Number(c.puntosMin) || 0, Number(c.peso) || 0));
    return pmin + ((Number(c.peso) || 0) - pmin) * t;
  }

  function signalPoints(company, cfg) {
    var s = company.signals || {};
    var suc = assessSuccession(s).estado;
    var items = cfg.signals.items || {};
    var pts = 0, max = 0, hits = [];
    function add(key, frac) {
      if (!items[key]) return;
      var p = Number(items[key].puntos) || 0;
      max += p;
      if (frac > 0) { pts += p * frac; hits.push(items[key].label); }
    }
    var cambios = (Array.isArray(s.noticias) && s.noticias.length > 0) || (Number(s.nombramientosUltimos5) || 0) > 0 ||
      (company.eventos || []).some(function (e) { return e && e.tipo && e.tipo !== 'otro'; });
    add('sucesion', suc === 'sin_sucesor' ? 1 : suc === 'riesgo_moderado' ? 0.5 : 0);
    add('senalVenta', s.senalVenta ? 1 : 0);
    add('transformacion', (Array.isArray(s.debilidades) && s.debilidades.length > 0) || (Array.isArray(s.oportunidades) && s.oportunidades.length > 0) ? 1 : 0);
    add('cambios', cambios ? 1 : 0);
    return { ratio: max ? pts / max : 0, hits: hits };
  }

  // Devuelve { eligible, score, tier, breakdown[], fails[], signals[] }.
  function scoreCompany(company, config, opts) {
    var cfg = config || DEFAULT_CONFIG;
    var year = opts && opts.year;
    var breakdown = [], fails = [], pendientes = [], total = 0, pesoTotal = 0;
    Object.keys(cfg.criteria).forEach(function (key) {
      var c = cfg.criteria[key];
      var v = valueOf(key, company, year);
      var unknown = v == null || isNaN(v);
      var ok = inRange(v, c) || (unknown && !!c.permitirDesconocido);
      if (!ok) fails.push(key);
      if (unknown && c.permitirDesconocido) pendientes.push(key);
      var pts = ok ? criterionPoints(v, c) : 0;
      pesoTotal += Number(c.peso) || 0;
      total += pts;
      breakdown.push({ key: key, label: c.label, value: v, points: pts, max: Number(c.peso) || 0, ok: ok });
    });
    var sig = signalPoints(company, cfg);
    var sp = Number(cfg.signals.peso) || 0;
    if (sp > 0) {
      var spts = sig.ratio * sp;
      total += spts; pesoTotal += sp;
      breakdown.push({ key: 'signals', label: cfg.signals.label || 'Información pública', value: sig.hits.length, points: spts, max: sp, ok: true });
    }
    var score = pesoTotal > 0 ? (total / pesoTotal) * 100 : 0;
    score = Math.round(score * 10) / 10;
    var eligible = fails.length === 0;
    var tier = !eligible ? null : score >= cfg.tiers.A ? 'A' : score >= cfg.tiers.B ? 'B' : 'C';
    return { eligible: eligible, score: score, tier: tier, breakdown: breakdown, fails: fails, pendientes: pendientes, signals: sig.hits };
  }

  // Canal recomendado para el primer contacto, por orden de fiabilidad.
  function contactPlan(company) {
    var dms = company.decisionMakers || [];
    var verified = dms.filter(function (d) { return d.email && (d.emailStatus === 'verificado' || d.emailStatus === 'publicado'); });
    if (verified.length) return { canal: 'email', label: 'Email directo al decisor', contacto: verified[0], confianza: 'alta' };
    var li = dms.filter(function (d) { return d.linkedin; });
    if (li.length) return { canal: 'linkedin', label: 'LinkedIn al decisor', contacto: li[0], confianza: 'media' };
    var probable = dms.filter(function (d) { return d.email && d.emailStatus === 'probable'; });
    if (probable.length) return { canal: 'email', label: 'Email probable (verificar antes)', contacto: probable[0], confianza: 'baja' };
    if (company.telefono) return { canal: 'telefono', label: 'Llamada + email genérico', contacto: null, confianza: 'genérico' };
    if (company.emailGenerico) return { canal: 'email_generico', label: 'Email genérico', contacto: null, confianza: 'genérico' };
    return { canal: 'investigar', label: 'Sin contacto: investigar', contacto: null, confianza: 'ninguna' };
  }

  // Sustituye {{variable}} en una plantilla. Variables desconocidas quedan
  // visibles como [variable] para que nunca salga un mensaje con huecos ocultos.
  function renderTemplate(text, vars) {
    return String(text || '').replace(/\{\{\s*([\w.]+)\s*\}\}/g, function (_, k) {
      var v = vars[k];
      return v == null || v === '' ? '[' + k + ']' : String(v);
    });
  }


  // ---------- Sucesión ----------
  // Ningún registro público dice «esta empresa no tiene sucesor». Lo que sí es
  // observable son hechos: quién administra, desde cuándo (BORME), su edad, si
  // hay una segunda generación o un directivo profesional en la dirección, si
  // hubo nombramientos recientes, si se anuncia una venta. La regla convierte
  // esos hechos en un estado con su riesgo, su confianza y la lista de
  // evidencias que lo explican. «Sin sucesión identificada» significa «no hay
  // ninguna evidencia pública de relevo y sí hay señales de riesgo»; nunca es
  // una certeza hasta que la propiedad lo confirma.
  //
  // Hechos (company.signals), null = no verificado:
  //   edadPropietario, edadFuente ('publicada'|'estimada'), organo
  //   ('administrador_unico'|'solidarios'|'mancomunados'|'consejo'),
  //   anioNombramiento (año en que el administrador principal accedió al cargo),
  //   segundaGeneracion (bool), directivoExterno (bool),
  //   nombramientosUltimos5 (nº de nombramientos/apoderamientos de personas
  //   nuevas en BORME en 5 años), senalVenta, protocoloFamiliar,
  //   operacionCapital (bool), sucesionConfirmada (estado confirmado por la empresa)
  var SUCESION_LABELS = {
    sin_sucesor: 'Sin sucesión identificada',
    riesgo_moderado: 'Riesgo moderado',
    riesgo_bajo: 'Sin señales de riesgo',
    en_curso: 'Relevo en curso',
    resuelta: 'Resuelta',
    desconocido: 'Datos insuficientes'
  };

  function assessSuccession(sig, year) {
    var s = sig || {};
    var y = year || CURRENT_YEAR;
    var ev = [], riesgo = 0, relevo = 0, conocidos = 0;
    function add(tipo, puntos, texto) { ev.push({ tipo: tipo, puntos: puntos, texto: texto }); if (tipo === 'riesgo') riesgo += puntos; else if (tipo === 'relevo') relevo += puntos; }
    if (s.sucesionConfirmada && SUCESION_LABELS[s.sucesionConfirmada]) {
      return { estado: s.sucesionConfirmada, label: SUCESION_LABELS[s.sucesionConfirmada], riesgo: null, confianza: 'confirmada', evidencias: [{ tipo: 'confirmado', puntos: 0, texto: 'Confirmado por la empresa' + (s.sucesionConfirmadaNota ? ': ' + s.sucesionConfirmadaNota : '') }], faltan: [] };
    }
    var faltan = [];
    // 1. Edad de la propiedad (dato más predictivo).
    if (s.edadPropietario != null) {
      conocidos++;
      var e = s.edadPropietario, est = s.edadFuente === 'estimada' ? ' (estimada)' : '';
      if (e >= 65) add('riesgo', 30, 'Propietario/a principal con ' + e + ' años' + est);
      else if (e >= 60) add('riesgo', 20, 'Propietario/a principal con ' + e + ' años' + est);
      else if (e >= 55) add('riesgo', 10, 'Propietario/a principal con ' + e + ' años' + est);
      else add('neutro', 0, 'Propietario/a principal con ' + e + ' años' + est + ': relevo no inminente');
    } else faltan.push('edad de la propiedad');
    // 2. Permanencia del administrador principal (BORME).
    if (s.anioNombramiento != null) {
      conocidos++;
      var anios = y - s.anioNombramiento;
      if (anios >= 25) add('riesgo', 25, 'Mismo administrador principal desde ' + s.anioNombramiento + ' (' + anios + ' años)');
      else if (anios >= 15) add('riesgo', 15, 'Mismo administrador principal desde ' + s.anioNombramiento + ' (' + anios + ' años)');
      else if (anios <= 5) add('relevo', 15, 'Administrador principal nombrado en ' + s.anioNombramiento + ': cambio reciente');
    } else faltan.push('año de nombramiento del administrador (BORME)');
    // 3. Órgano de administración.
    if (s.organo) {
      conocidos++;
      if (s.organo === 'administrador_unico') add('riesgo', 10, 'Administrador único: decisión y conocimiento concentrados en una persona');
      else if (s.organo === 'consejo') add('neutro', 0, 'Consejo de administración');
    } else faltan.push('órgano de administración');
    // 4. Siguiente generación o dirección profesional.
    if (s.segundaGeneracion === true) { conocidos++; add('relevo', 35, 'Segunda generación con cargo directivo o de administración'); }
    if (s.directivoExterno === true) { conocidos++; add('relevo', 25, 'Director general o CEO profesional, no propietario'); }
    if (s.segundaGeneracion === false && s.directivoExterno === false) { conocidos++; add('riesgo', 15, 'Ni segunda generación ni dirección profesional visibles en la dirección'); }
    if (s.segundaGeneracion == null && s.directivoExterno == null) faltan.push('quién dirige además de la propiedad');
    // 5. Movimientos recientes en BORME.
    if (s.nombramientosUltimos5 != null) {
      conocidos++;
      if (s.nombramientosUltimos5 === 0) add('riesgo', 10, 'Sin nombramientos ni apoderamientos nuevos en BORME en 5 años');
      else add('relevo', 10, s.nombramientosUltimos5 + ' nombramiento(s) o apoderamiento(s) nuevos en BORME en 5 años');
    } else faltan.push('nombramientos recientes en BORME');
    // 6. Señales explícitas.
    if (s.senalVenta) add('riesgo', 25, 'Señal pública de venta o búsqueda de relevo/socio');
    if (s.protocoloFamiliar) add('relevo', 15, 'Protocolo familiar publicado');
    if (s.operacionCapital) add('resuelta', 0, 'Entrada de socio/inversor o venta de la empresa ya realizada');

    var neto = Math.max(0, Math.min(100, riesgo - relevo));
    var confianza = conocidos >= 4 ? 'alta' : conocidos >= 2 ? 'media' : 'baja';
    var estado;
    if (s.operacionCapital) estado = 'resuelta';
    else if (relevo >= 25) estado = 'en_curso';
    else if (conocidos < 2 && !s.senalVenta) estado = 'desconocido';
    else if (neto >= 50) estado = 'sin_sucesor';
    else if (neto >= 25) estado = 'riesgo_moderado';
    else estado = 'riesgo_bajo';
    return { estado: estado, label: SUCESION_LABELS[estado], riesgo: neto, confianza: confianza, evidencias: ev, faltan: faltan };
  }

  return {
    DEFAULT_CONFIG: DEFAULT_CONFIG,
    CONFIG_VERSION: CONFIG_VERSION,
    CURRENT_YEAR: CURRENT_YEAR,
    mergeConfig: mergeConfig,
    scoreCompany: scoreCompany,
    criterionPoints: criterionPoints,
    inRange: inRange,
    antiguedadDe: antiguedadDe,
    contactPlan: contactPlan,
    renderTemplate: renderTemplate,
    assessSuccession: assessSuccession,
    SUCESION_LABELS: SUCESION_LABELS
  };
});
