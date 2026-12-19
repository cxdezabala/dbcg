// Argos — motor de selección y scoring de PyMEs.
// Archivo UMD sin dependencias: lo carga argos.html con <script src> (expone
// window.ArgosScoring) y lo importan los tests de Node (module.exports).
//
// Modelo (valores por defecto = criterios definidos por DBCG):
//   Selección (filtro duro): antigüedad >= 20 años, 7,5M€ < ventas < 20M€,
//   12 <= empleados <= 50.
//   Scoring (0-100), lineal dentro del rango de cada criterio:
//     ventas      35 pts máx · 15 pts al cumplir el mínimo -> 35 pts en el tope
//     trayectoria 20 pts máx · desde 20 años (puntosMin) hasta el tope (cap)
//     empleados   45 pts máx · desde 12 (puntosMin) hasta 50
//   Señales (opcional, peso 0 por defecto): sucesión no resuelta, edad del
//   propietario, empresa familiar, señales en prensa/BORME.
//   El total se normaliza a 100 sobre la suma de pesos activos, de modo que
//   cambiar pesos nunca produce puntuaciones > 100.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ArgosScoring = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CURRENT_YEAR = new Date().getFullYear();

  var DEFAULT_CONFIG = {
    version: 1,
    criteria: {
      ventas: { label: 'Ventas', unit: '€', min: 7500000, max: 20000000, peso: 35, puntosMin: 15, direccion: 'asc', minInclusive: false, maxInclusive: false },
      antiguedad: { label: 'Trayectoria', unit: 'años', min: 20, max: null, cap: 50, peso: 20, puntosMin: 0, direccion: 'asc', minInclusive: true },
      empleados: { label: 'Empleados', unit: 'pers.', min: 12, max: 50, peso: 45, puntosMin: 0, direccion: 'asc', minInclusive: true, maxInclusive: true }
    },
    signals: {
      peso: 0,
      items: {
        sinSucesor: { label: 'Sin sucesión identificada', puntos: 40 },
        propietarioSenior: { label: 'Propietario/a con 60+ años', puntos: 25 },
        familiar: { label: 'Empresa familiar', puntos: 10 },
        senalPrensa: { label: 'Señal en prensa / BORME (venta, relevo, crisis, expansión)', puntos: 25 }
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
    var items = cfg.signals.items;
    var pts = 0, max = 0, hits = [];
    function add(key, on) {
      max += items[key].puntos;
      if (on) { pts += items[key].puntos; hits.push(items[key].label); }
    }
    add('sinSucesor', s.sucesion === 'sin_sucesor');
    add('propietarioSenior', s.edadPropietario != null && s.edadPropietario >= 60);
    add('familiar', !!s.familiar);
    add('senalPrensa', Array.isArray(s.noticias) && s.noticias.length > 0);
    return { ratio: max ? pts / max : 0, hits: hits };
  }

  // Devuelve { eligible, score, tier, breakdown[], fails[], signals[] }.
  function scoreCompany(company, config, opts) {
    var cfg = config || DEFAULT_CONFIG;
    var year = opts && opts.year;
    var breakdown = [], fails = [], total = 0, pesoTotal = 0;
    Object.keys(cfg.criteria).forEach(function (key) {
      var c = cfg.criteria[key];
      var v = valueOf(key, company, year);
      var ok = inRange(v, c);
      if (!ok) fails.push(key);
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
      breakdown.push({ key: 'signals', label: 'Señales', value: sig.hits.length, points: spts, max: sp, ok: true });
    }
    var score = pesoTotal > 0 ? (total / pesoTotal) * 100 : 0;
    score = Math.round(score * 10) / 10;
    var eligible = fails.length === 0;
    var tier = !eligible ? null : score >= cfg.tiers.A ? 'A' : score >= cfg.tiers.B ? 'B' : 'C';
    return { eligible: eligible, score: score, tier: tier, breakdown: breakdown, fails: fails, signals: sig.hits };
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

  return {
    DEFAULT_CONFIG: DEFAULT_CONFIG,
    CURRENT_YEAR: CURRENT_YEAR,
    mergeConfig: mergeConfig,
    scoreCompany: scoreCompany,
    criterionPoints: criterionPoints,
    inRange: inRange,
    antiguedadDe: antiguedadDe,
    contactPlan: contactPlan,
    renderTemplate: renderTemplate
  };
});
