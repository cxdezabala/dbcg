// Argos — motor de búsqueda: catálogo de fuentes públicas y lógica pura del
// motor (planificación de búsquedas, deduplicación, clasificación de
// candidatas, calendario de vigilancia). UMD: window.ArgosSources en el
// navegador, module.exports en Node (lo usan api/_lib/argos-engine.js y los tests).
//
// Cómo trabaja el motor (ver ARGOS.md, «Motor de búsqueda»):
//   1. Plan automático (autoPlan): el motor recorre España solo, provincia a
//      provincia por tamaño del universo del INE (empresas de 10 a 49
//      asalariados); primero cada provincia completa y después provincia ×
//      sector en las provincias con más mercado. Nadie tiene que definir zonas.
//   2. Cosecha: para cada segmento, la IA busca en las familias de fuentes
//      activas (asociaciones y sus publicaciones, cámaras, empresa familiar,
//      premios, rankings con datos del Registro Mercantil, BORME, bolsas de
//      transmisión, prensa, contratación pública) y devuelve empresas con la
//      URL donde aparecen. También devuelve las fuentes que ha encontrado
//      (p. ej. el directorio de socios de una asociación sectorial), que se
//      guardan y se vuelven a consultar en la siguiente pasada.
//   3. Verificación: cada candidata nueva se contrasta en rankings/BORME
//      (ventas, empleados, año de constitución, con URL y ejercicio).
//   4. Clasificación con los criterios de Criterios y scoring: apta,
//      incompleta (falta algún dato) o fuera de criterios.
//   5. Vigilancia: las empresas del radar se revisan periódicamente
//      (BORME y prensa desde la última revisión); los cambios quedan como
//      eventos con URL y alimentan los hechos de sucesión.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./catalog.js'));
  else root.ArgosSources = factory(root.ArgosCatalog);
})(typeof self !== 'undefined' ? self : this, function (CATALOG) {
  var sectorDeCnae = function (c) { return c && CATALOG && CATALOG.sectorOfCnae ? CATALOG.sectorOfCnae(c) : null; };
  'use strict';

  // aporta: candidatas (empresas nuevas) · cifras (ventas, empleados, año) ·
  // administradores (órgano, nombramientos) · senales (sucesión, venta,
  // relevo, crisis) · contexto (mercado, no empresas concretas).
  var FAMILIES = [
    {
      id: 'asociaciones', label: 'Asociaciones empresariales y sus publicaciones', aporta: ['candidatas', 'senales'], defecto: true,
      porque: 'Las PyMEs consolidadas suelen estar asociadas a su patronal sectorial o territorial. Los directorios de socios, juntas directivas, memorias anuales y boletines dan nombres de empresas y de sus propietarios.',
      fuentes: [
        { nombre: 'CEPYME y sus organizaciones territoriales y sectoriales', dominio: 'cepyme.es' },
        { nombre: 'CEOE y organizaciones territoriales', dominio: 'ceoe.es' },
        { nombre: 'Asociaciones sectoriales del segmento (las descubre el motor)', dominio: '' },
        { nombre: 'Clústeres y Agrupaciones Empresariales Innovadoras (AEI)', dominio: '' }
      ],
      consultas: [
        'asociación empresarios {sector} {provincia} socios',
        'federación {sector} {provincia} directorio de empresas asociadas',
        'junta directiva asociación {sector} {provincia} presidente empresa',
        'memoria anual asociación {sector} {provincia} empresas',
        'clúster {sector} {region} empresas miembros'
      ]
    },
    {
      id: 'camaras', label: 'Cámaras de Comercio', aporta: ['candidatas', 'senales'], defecto: true,
      porque: 'Directorios, programas y premios de las cámaras territoriales. Los Premios Pyme del Año reconocen a PyMEs consolidadas por provincia.',
      fuentes: [
        { nombre: 'Cámara de Comercio de España', dominio: 'camara.es' },
        { nombre: 'Premios Pyme del Año (Cámara de Comercio de España y Banco Santander)', dominio: 'camara.es' },
        { nombre: 'Cámara de comercio territorial de la provincia', dominio: '' }
      ],
      consultas: [
        'Premios Pyme del Año {provincia} finalistas',
        'Cámara de Comercio de {provincia} premio empresa {sector}',
        'Cámara de Comercio {provincia} programa relevo generacional empresas'
      ]
    },
    {
      id: 'empresa_familiar', label: 'Empresa familiar', aporta: ['candidatas', 'senales'], defecto: true,
      porque: 'Las asociaciones territoriales de empresa familiar y las cátedras universitarias publican socios, casos, premios y jornadas sobre relevo generacional: identifican propiedad familiar y generación al mando.',
      fuentes: [
        { nombre: 'Instituto de la Empresa Familiar y su red de asociaciones territoriales', dominio: 'iefamiliar.com' },
        { nombre: 'Asociación de empresa familiar de la comunidad autónoma', dominio: '' },
        { nombre: 'Cátedras de Empresa Familiar (universidades)', dominio: '' }
      ],
      consultas: [
        'asociación empresa familiar {region} socios {sector}',
        'premio empresa familiar {provincia}',
        'cátedra empresa familiar {region} caso empresa {sector} segunda generación'
      ]
    },
    {
      id: 'premios', label: 'Premios y listados de PyMEs', aporta: ['candidatas'], defecto: true,
      porque: 'Listados públicos de PyMEs destacadas: dan candidatas con nombre, provincia y a menudo cifras.',
      fuentes: [
        { nombre: 'CEPYME500 (empresas líderes en crecimiento)', dominio: 'cepyme500.com' },
        { nombre: 'Premios CEPYME', dominio: 'cepyme.es' },
        { nombre: 'Premios empresariales de prensa regional, diputaciones y ayuntamientos', dominio: '' }
      ],
      consultas: [
        'CEPYME500 {provincia} {sector}',
        'premios empresariales {provincia} {anio} pyme {sector}',
        'empresa {provincia} {sector} 25 aniversario OR 50 aniversario'
      ]
    },
    {
      id: 'rankings', label: 'Rankings con datos del Registro Mercantil', aporta: ['candidatas', 'cifras'], defecto: true,
      porque: 'Publican ventas y empleados de las cuentas depositadas en el Registro Mercantil, por provincia y sector. Es la fuente principal para verificar cifras.',
      fuentes: [
        { nombre: 'elEconomista Ranking de Empresas', dominio: 'ranking-empresas.eleconomista.es' },
        { nombre: 'Infoempresa', dominio: 'infoempresa.com' },
        { nombre: 'Expansión (rankings y directorio)', dominio: 'expansion.com' }
      ],
      consultas: [
        'ranking empresas {sector} {provincia} facturación',
        'ranking-empresas.eleconomista.es {sector} {provincia}'
      ]
    },
    {
      id: 'registro', label: 'Registro Mercantil (BORME)', aporta: ['cifras', 'administradores', 'senales'], defecto: true,
      porque: 'Fecha de constitución, administradores, nombramientos, ceses, apoderamientos, ampliaciones, fusiones, disoluciones. Base de los hechos de sucesión.',
      fuentes: [
        { nombre: 'BORME (Boletín Oficial del Registro Mercantil)', dominio: 'boe.es' },
        { nombre: 'libreBORME (índice de actos por empresa y persona)', dominio: 'librebor.me' }
      ],
      consultas: [
        '"{empresa}" BORME nombramientos',
        '"{empresa}" administrador único constitución'
      ]
    },
    {
      id: 'transmision', label: 'Bolsas de transmisión de empresas', aporta: ['senales'], defecto: true,
      porque: 'Empresas que buscan comprador o relevo. Suelen estar anonimizadas, pero sector, provincia, tamaño y antigüedad permiten cruzarlas y son la señal más directa de sucesión no resuelta.',
      fuentes: [
        { nombre: 'Reempresa (Cataluña)', dominio: 'reempresa.org' },
        { nombre: 'Programas de transmisión de empresas de cámaras y gobiernos autonómicos', dominio: '' }
      ],
      consultas: [
        'transmisión de empresas {provincia} {sector} se vende empresa jubilación',
        'relevo generacional empresa {sector} {provincia} sin sucesor'
      ]
    },
    {
      id: 'prensa', label: 'Prensa económica y regional', aporta: ['candidatas', 'senales'], defecto: true,
      porque: 'Entrevistas a fundadores, aniversarios, relevos, ventas, entradas de inversores, expansión o dificultades. Dan propietarios, edad y contexto.',
      fuentes: [
        { nombre: 'Expansión, Cinco Días, elEconomista', dominio: '' },
        { nombre: 'Prensa regional y suplementos económicos', dominio: '' }
      ],
      consultas: [
        'empresa familiar {provincia} {sector} fundador entrevista',
        '{sector} {provincia} relevo generacional empresa',
        '{sector} {provincia} venta empresa fondo adquiere pyme'
      ]
    },
    {
      id: 'contratacion', label: 'Contratación pública y subvenciones', aporta: ['candidatas'], defecto: false,
      porque: 'Adjudicatarias de contratos y beneficiarias de ayudas: útil en sectores que trabajan con la Administración (construcción, servicios, sanidad).',
      fuentes: [
        { nombre: 'Plataforma de Contratación del Sector Público', dominio: 'contrataciondelestado.es' },
        { nombre: 'Sistema Nacional de Publicidad de Subvenciones (BDNS)', dominio: 'infosubvenciones.es' }
      ],
      consultas: [
        'adjudicataria contrato {sector} {provincia} empresa'
      ]
    }
  ];

  // Fuentes de contexto de mercado (no dan empresas concretas): las cita el
  // informe de DBCG y sirven para dimensionar el universo por provincia.
  var CONTEXT_SOURCES = [
    { nombre: 'INE · Directorio Central de Empresas (DIRCE)', dominio: 'ine.es', uso: 'Empresas por provincia, sector y estrato de asalariados' },
    { nombre: 'Ministerio de Industria · Retrato de la PYME', dominio: 'industria.gob.es', uso: 'Estructura y evolución de la PYME en España' },
    { nombre: 'CEPYME · informes sobre relevo generacional', dominio: 'cepyme.es', uso: 'Planes de sucesión en la PYME' }
  ];

  var FAMILY = {};
  FAMILIES.forEach(function (f) { FAMILY[f.id] = f; });

  var DEFAULT_MOTOR = {
    activo: true,                  // el cron diario ejecuta el motor
    autoAlta: true,                // las candidatas «aptas» entran solas al radar
    fuentes: (function () { var o = {}; FAMILIES.forEach(function (f) { o[f.id] = f.defecto; }); return o; })(),
    segmentos: [],                 // segmentos adicionales a mano (opcional; el plan es automático)
    repetirDias: 120,              // volver a recorrer cada búsqueda del plan
    minUniversoSector: 1000,       // provincias con al menos este universo se recorren también por sector
    vigilanciaDias: 30,            // revisar BORME y prensa de cada empresa del radar
    reinvestigarDias: 180,         // investigación completa de nuevo
    maxVerificarPorPasada: 6,
    maxVigilarPorPasada: 2,
    investigarBase: true,          // investigar solas las empresas de la base que cumplen
    maxInvestigarDia: 15,          // tope diario de investigaciones automáticas (coste)
    cosechaWeb: false              // descubrir empresas nuevas buscando en la web (más caro)
  };

  // Empresas de la base que toca investigar: cumplen los criterios, aún sin
  // investigación (o caducada) y, opcionalmente, de una zona. Mejor score primero.
  function dueForResearch(companies, scoring, config, motor, zone) {
    var m = motor || DEFAULT_MOTOR, z = zone || {}, dias = Number(m.reinvestigarDias) || 180;
    return companies.filter(function (c) {
      if (z.provinciaId && c.provincia !== z.provinciaId) return false;
      if (z.sectorId && c.sector !== z.sectorId) return false;
      if (c.descartada || (c.pipeline && c.pipeline.stage === 'descartada')) return false;
      if (c.research && daysSince(c.research.investigadoEn) < dias) return false;
      if (c.researchError && daysSince(c.researchError.at) < 7) return false;
      return scoring.scoreCompany(c, config).eligible;
    }).map(function (c) { return { c: c, s: scoring.scoreCompany(c, config).score }; })
      .sort(function (a, b) { return b.s - a.s; }).map(function (x) { return x.c; });
  }

  function mergeMotor(saved) {
    var m = JSON.parse(JSON.stringify(DEFAULT_MOTOR));
    if (!saved || typeof saved !== 'object') return m;
    Object.keys(saved).forEach(function (k) {
      if (k === 'fuentes' && saved.fuentes && typeof saved.fuentes === 'object') Object.keys(saved.fuentes).forEach(function (f) { m.fuentes[f] = !!saved.fuentes[f]; });
      else if (saved[k] !== undefined) m[k] = saved[k];
    });
    if (!Array.isArray(m.segmentos)) m.segmentos = [];
    return m;
  }

  // --- Identidad de empresa y deduplicación ---------------------------------
  var LEGAL = /\b(s\.?\s?l\.?\s?u?\.?|s\.?\s?a\.?\s?u?\.?|s\.?\s?l\.?\s?l\.?|s\.?\s?coop\.?|sociedad (limitada|anonima)( unipersonal| laboral)?|sociedad cooperativa|slu|sau|sll|coop)\b\.?/g;
  function normName(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/&/g, ' y ').replace(LEGAL, ' ').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
  }
  function normCif(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function validCifShape(s) { return /^[ABCDEFGHJNPQRSUVW]\d{7}[0-9A-J]$/.test(normCif(s)); }
  function keyOf(c) {
    var cif = normCif(c.cif);
    if (validCifShape(cif)) return 'cif:' + cif;
    return 'n:' + normName(c.name || c.nombre);
  }
  function idFor(c) {
    var cif = normCif(c.cif);
    return 'mt-' + (validCifShape(cif) ? cif.toLowerCase() : normName(c.name || c.nombre).replace(/ /g, '-').slice(0, 48));
  }
  // Índice de lo ya conocido (radar + candidatas, incluidas las descartadas)
  // para no proponer dos veces la misma empresa.
  function buildIndex(lists) {
    var idx = {};
    lists.forEach(function (list) {
      (list || []).forEach(function (c) {
        var k1 = 'n:' + normName(c.name || c.nombre);
        idx[k1] = c.id || true;
        var cif = normCif(c.cif); if (validCifShape(cif)) idx['cif:' + cif] = c.id || true;
      });
    });
    return idx;
  }
  function isKnown(idx, c) {
    var cif = normCif(c.cif);
    if (validCifShape(cif) && idx['cif:' + cif]) return true;
    return !!idx['n:' + normName(c.name || c.nombre)];
  }

  // --- Plan de búsqueda de un segmento --------------------------------------
  function fillQuery(q, seg, year) {
    return q.replace(/\{sector\}/g, seg.sectorNombre || '')
      .replace(/\{provincia\}/g, seg.provinciaNombre || 'España')
      .replace(/\{region\}/g, seg.ccaa || seg.provinciaNombre || 'España')
      .replace(/\{anio\}/g, String(year || new Date().getFullYear()))
      .replace(/\s+/g, ' ').trim();
  }
  // seg: {sectorNombre, provinciaNombre, ccaa}; motor: mergeMotor(...)
  // fuentesDescubiertas: [{nombre, url, tipo, segmento, activa}]
  function harvestPlan(seg, motor, fuentesDescubiertas, year) {
    var fams = FAMILIES.filter(function (f) { return motor.fuentes[f.id] && (f.aporta.indexOf('candidatas') >= 0 || f.id === 'transmision'); });
    var conocidas = (fuentesDescubiertas || []).filter(function (s) { return s.activa !== false && (!s.segmento || s.segmento === seg.id); });
    return {
      familias: fams.map(function (f) {
        return {
          id: f.id, label: f.label, porque: f.porque,
          fuentes: f.fuentes.map(function (s) { return s.nombre + (s.dominio ? ' (' + s.dominio + ')' : ''); }),
          consultas: f.consultas.filter(function (q) { return q.indexOf('{empresa}') < 0; }).map(function (q) { return fillQuery(q, seg, year); })
        };
      }),
      fuentesConocidas: conocidas.map(function (s) { return { nombre: s.nombre, url: s.url, tipo: s.tipo }; })
    };
  }

  // --- Clasificación de una candidata con los criterios vigentes ------------
  function checkCriterion(value, c) {
    if (value == null || value === '' || isNaN(Number(value))) return 'desconocido';
    var v = Number(value);
    if (c.min != null && (c.minInclusive === false ? v <= c.min : v < c.min)) return 'fuera';
    if (c.max != null && (c.maxInclusive === false ? v >= c.max : v > c.max)) return 'fuera';
    return 'ok';
  }
  // c: {ventas, empleados, fundacion}; config: ArgosScoring config
  function classify(c, config, year) {
    var cr = config.criteria;
    var y = year || new Date().getFullYear();
    var res = {
      ventas: checkCriterion(c.ventas, cr.ventas),
      empleados: checkCriterion(c.empleados, cr.empleados),
      antiguedad: checkCriterion(c.fundacion == null || c.fundacion === '' ? null : y - Number(c.fundacion), cr.antiguedad)
    };
    var vals = [res.ventas, res.empleados, res.antiguedad];
    var estado = vals.indexOf('fuera') >= 0 ? 'fuera' : (vals.indexOf('desconocido') >= 0 ? 'incompleta' : 'apta');
    return { estado: estado, criterios: res };
  }
  var CAND_LABELS = { apta: 'Cumple criterios', incompleta: 'Faltan datos', fuera: 'Fuera de criterios', pendiente: 'Por verificar', aceptada: 'En el radar', descartada: 'Descartada' };

  // --- Calendario ------------------------------------------------------------
  var DAY = 86400000;
  function daysSince(iso, now) { return iso ? ((now || Date.now()) - new Date(iso).getTime()) / DAY : Infinity; }
  // Plan automático de búsqueda. provinces: [{id,name,ccaa}] del mapa;
  // dirce: argos/data/dirce.json; sectors: ArgosCatalog.SECTORS.
  function universoDe(dirce, id) {
    var d = dirce && dirce.provincias && dirce.provincias[id];
    return d ? d.e20_49 : 0;
  }
  function autoPlan(dirce, provinces, sectors, motor) {
    if (!dirce || !provinces) return [];
    var m = motor || DEFAULT_MOTOR;
    var rep = Number(m.repetirDias) || 120, minU = Number(m.minUniversoSector) || 1000;
    var provs = provinces.map(function (p) { return { p: p, u: universoDe(dirce, p.id) }; })
      .filter(function (x) { return x.u > 0; }).sort(function (a, b) { return b.u - a.u; });
    var base = function (x) { return { provinciaId: x.p.id, provinciaNombre: x.p.name, ccaa: x.p.ccaa, universo: x.u, frecuenciaDias: rep, activo: true }; };
    var units = provs.map(function (x) { return Object.assign(base(x), { id: 'auto-' + x.p.id + '-todos', sectorId: '', sectorNombre: '', fase: 1 }); });
    // Fase 2: provincia × sector en las provincias grandes. Con los locales
    // del INE por sector (dirce.sectores) se ordena por tamaño del sector en
    // la provincia y se omiten los cruces sin ningún local de 10 a 49.
    var secData = dirce.sectores && dirce.sectores.provincias;
    var f2 = [];
    provs.filter(function (x) { return x.u >= minU; }).forEach(function (x) {
      var ps = secData ? (secData[x.p.id] || {}) : null;
      (sectors || []).forEach(function (sc) {
        var us = ps ? ((ps[sc.id] || {}).e20_49 || 0) : null;
        if (ps && !us) return;
        f2.push(Object.assign(base(x), { id: 'auto-' + x.p.id + '-' + sc.id, sectorId: sc.id, sectorNombre: sc.label, universoSector: us, fase: 2 }));
      });
    });
    if (secData) f2.sort(function (a, b) { return b.universoSector - a.universoSector; });
    units = units.concat(f2);
    return units.concat((m.segmentos || []).filter(function (s) { return s.activo !== false; }));
  }
  // Progreso del plan por provincia: búsquedas hechas / totales.
  function planProgress(plan, estado) {
    var st = (estado && estado.segmentos) || {};
    var out = { total: plan.length, hechas: 0, porProvincia: {} };
    plan.forEach(function (u) {
      var done = !!(st[u.id] && st[u.id].ultima && !st[u.id].error);
      if (done) out.hechas++;
      var p = out.porProvincia[u.provinciaId] || (out.porProvincia[u.provinciaId] = { total: 0, hechas: 0, ultima: null, nuevas: 0 });
      p.total++; if (done) { p.hechas++; p.nuevas += st[u.id].nuevas || 0; if (!p.ultima || st[u.id].ultima > p.ultima) p.ultima = st[u.id].ultima; }
    });
    return out;
  }
  // Búsquedas cuyo plazo venció: las nunca hechas en el orden del plan
  // (mayor mercado primero) y después las más antiguas. Acepta el plan o,
  // por compatibilidad, un objeto motor con `segmentos`.
  function dueSegments(planOrMotor, estado, now) {
    var st = (estado && estado.segmentos) || {};
    var list = Array.isArray(planOrMotor) ? planOrMotor : (planOrMotor.segmentos || []);
    return list.filter(function (s) {
      if (s.activo === false) return false;
      var e = st[s.id] || {};
      return daysSince(e.ultima, now) >= (Number(s.frecuenciaDias) || 30);
    }).sort(function (a, b) {
      var ea = (st[a.id] || {}).ultima || '', eb = (st[b.id] || {}).ultima || '';
      return ea < eb ? -1 : ea > eb ? 1 : 0;
    });
  }
  // Empresas del radar que toca vigilar: las que nunca se revisaron primero,
  // y antes las de mejor score (el llamador puede ordenar por score).
  function dueForWatch(companies, motor, now) {
    return (companies || []).filter(function (c) {
      if (c.archivada || (c.pipeline && (c.pipeline.stage === 'descartada' || c.pipeline.stage === 'ganada'))) return false;
      var last = c.vigiladoEn || (c.research && c.research.investigadoEn) || null;
      return daysSince(last, now) >= (Number(motor.vigilanciaDias) || 30);
    }).sort(function (a, b) {
      var la = a.vigiladoEn || (a.research && a.research.investigadoEn) || '', lb = b.vigiladoEn || (b.research && b.research.investigadoEn) || '';
      return la < lb ? -1 : la > lb ? 1 : 0;
    });
  }

  // --- Fusión servidor/cliente de una empresa -------------------------------
  // El cron añade eventos de vigilancia en el servidor mientras el navegador
  // puede tener una copia anterior: al guardar, no se pierden eventos ni la
  // fecha de última vigilancia.
  function mergeCompany(stored, incoming) {
    if (!stored) return incoming;
    var out = Object.assign({}, incoming);
    var ev = {};
    (stored.eventos || []).forEach(function (e) { ev[e.id] = e; });
    (incoming.eventos || []).forEach(function (e) { ev[e.id] = Object.assign({}, ev[e.id] || {}, e); });
    var list = Object.keys(ev).map(function (k) { return ev[k]; });
    if (list.length) out.eventos = list.sort(function (a, b) { return (b.fecha || b.detectado || '') < (a.fecha || a.detectado || '') ? -1 : 1; }).slice(0, 100);
    if (stored.vigiladoEn && (!incoming.vigiladoEn || stored.vigiladoEn > incoming.vigiladoEn)) out.vigiladoEn = stored.vigiladoEn;
    if (stored.signalsAt && (!incoming.signalsAt || stored.signalsAt > incoming.signalsAt)) { out.signals = stored.signals; out.signalsAt = stored.signalsAt; }
    if (stored.ventasAnio && (!incoming.ventasAnio || stored.ventasAnio > incoming.ventasAnio)) { out.ventas = stored.ventas; out.ventasAnio = stored.ventasAnio; if (stored.empleados != null) out.empleados = stored.empleados; }
    if (stored.research && (!incoming.research || (stored.research.investigadoEn || '') > (incoming.research.investigadoEn || ''))) out.research = stored.research;
    return out;
  }

  // Convierte una candidata verificada en empresa del radar.
  function candidateToCompany(k, sectorId, provinciaId) {
    var v = k.verificacion || {};
    var fuentes = [];
    (k.origenes || []).forEach(function (o) { fuentes.push({ tipo: (FAMILY[o.tipo] || {}).label || 'Fuente pública', detalle: o.contexto || o.fuente || '', url: o.url || '' }); });
    ['ventas', 'empleados', 'fundacion'].forEach(function (f) {
      if (v[f] && v[f].url) fuentes.push({ tipo: 'Verificación: ' + f, detalle: (v[f].valor != null ? v[f].valor : '') + (v[f].anio ? ' (' + v[f].anio + ')' : ''), url: v[f].url });
    });
    return {
      id: k.id, name: k.nombre, cif: k.cif || '', web: k.web || '', municipio: k.municipio || '',
      provincia: provinciaId || k.provinciaId || '', provinciaNombre: k.provincia || '', sector: sectorId || k.sectorId || sectorDeCnae(k.cnae) || 'servicios_empresa', cnae: k.cnae || '', actividad: k.actividad || '',
      fundacion: k.fundacion != null ? k.fundacion : null, ventas: k.ventas != null ? k.ventas : null, ventasAnio: k.ventasAnio || null, empleados: k.empleados != null ? k.empleados : null,
      telefono: k.telefono || '', signals: k.administrador ? { administradorPrincipal: k.administrador } : {}, decisionMakers: [],
      fuentes: fuentes, origen: 'motor', segmento: k.segmento || null, altaEn: new Date().toISOString()
    };
  }

  // --- Importación de listados (Excel/CSV) ----------------------------------
  // Convierte filas (primera fila = cabecera) en empresas de Argos. Reconoce
  // las columnas de la base CEPYME 500 y nombres habituales de otras bases
  // (SABI, Informa, Camerdata). provinceIdOf(nombre) -> id INE o ''.
  var IMPORT_COLS = {
    nombre: ['empresa', 'nombre', 'razon social', 'denominacion', 'name', 'company'],
    cif: ['cif', 'nif', 'cif nif', 'vat'],
    web: ['pagina web', 'web', 'website', 'url web', 'sitio web'],
    descripcion: ['descripcion limpia', 'descripcion', 'actividad', 'objeto social', 'description'],
    anio: ['actualizacion anio', 'ejercicio', 'anio', 'ano', 'year', 'ultimo ejercicio'],
    empleados: ['empleados', 'n empleados', 'numero de empleados', 'plantilla', 'employees'],
    ventas: ['ventas eur', 'ventas', 'ingresos de explotacion', 'importe neto cifra de negocios', 'cifra de negocios', 'facturacion', 'revenue'],
    sector: ['sector', 'sector actividad'],
    cnae: ['cnae', 'codigo cnae', 'cnae 2009'],
    provincia: ['ubicacion', 'provincia', 'province'],
    municipio: ['municipio', 'localidad', 'poblacion', 'ciudad'],
    fundacion: ['fundacion', 'ano de constitucion', 'anio constitucion', 'fecha constitucion', 'constitucion'],
    telefono: ['telefono', 'tel', 'phone'],
    fuenteUrl: ['cepyme500 url', 'url ficha', 'ficha'],
    crecimiento: ['crecimiento pct', 'crecimiento'],
    rentabilidad: ['rentabilidad roa pct', 'rentabilidad', 'roa']
  };
  var SECTOR_NAMES = [
    ['industria manufacturera', 'industria'], ['distribucion comercial', 'mayorista'], ['construccion', 'construccion'],
    ['servicios empresariales', 'servicios_empresa'], ['transporte', 'logistica'], ['economia digital', 'tic'],
    ['primario', 'agro'], ['agroalimentario', 'agro'], ['hosteleria', 'hosteleria'], ['energia', 'energia'], ['sanidad', 'sanidad'], ['otros', '']
  ];
  function plainKey(s) { return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function numOf(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var t = String(v).trim().replace(/[€\s]/g, '');
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
    else t = t.replace(',', '.');
    var n = parseFloat(t);
    return isFinite(n) ? n : null;
  }
  // «fundada en 1963», «nació en 1985», «desde 1972», «constituida en 1990»…
  var FUND_RE = /(fundad[oa]s?|naci[oó]|nace|cread[oa]|constituid[oa]|inici[oó] su actividad|comenz[oó]|empez[oó]|or[ií]gen(?:es)?|fundaci[oó]n)\D{0,30}?((?:18|19|20)\d\d)/i;
  var DESDE_RE = /\b(?:desde|en)\s+(?:el\s+a[nñ]o\s+)?((?:18|19|20)\d\d)\s*,?\s*(?:la empresa|la compa[nñ][ií]a|se dedica|ofrece|opera|trabaja|est[aá] dedicad)/i;
  function fundacionDe(texto, anioDato) {
    var t = String(texto || ''), m = FUND_RE.exec(t);
    if (!m) { var d = DESDE_RE.exec(t); if (d) m = [d[0], '', d[1]]; }
    if (!m) {
      // «más de 40 años de experiencia/historia/trayectoria»: cota de antigüedad.
      var a = /m[aá]s de (\d{2,3}) a[nñ]os (?:de|en el|en la|en|dedicad|trabajando|ofreciendo|al servicio)/i.exec(t);
      if (a && +a[1] >= 10 && +a[1] <= 200) return (anioDato || new Date().getFullYear()) - (+a[1]);
    }
    if (!m) return null;
    var y = +m[2], top = (anioDato || new Date().getFullYear());
    return y >= 1800 && y <= top ? y : null;
  }
  function sectorDeTexto(raw) {
    var k = plainKey(raw);
    for (var i = 0; i < SECTOR_NAMES.length; i++) {
      if (k.indexOf(SECTOR_NAMES[i][0]) === 0) return { id: SECTOR_NAMES[i][1], resto: raw ? String(raw).slice(SECTOR_NAMES[i][0].length).trim() : '' };
    }
    return { id: '', resto: '' };
  }
  function cleanWeb(w) {
    var t = String(w || '').trim();
    t = t.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    // Sólo dominios: algunas bases mezclan texto en esta columna.
    return /^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(t) && t.length <= 100 ? t : '';
  }

  function importRows(rows, opts) {
    var o = opts || {};
    var provOf = o.provinceIdOf || function () { return ''; };
    var head = (rows[0] || []).map(plainKey), col = {};
    Object.keys(IMPORT_COLS).forEach(function (f) {
      var names = IMPORT_COLS[f];
      for (var i = 0; i < names.length; i++) { var j = head.indexOf(names[i]); if (j >= 0) { col[f] = j; return; } }
    });
    if (col.nombre == null) throw new Error('No encuentro la columna con el nombre de la empresa (empresa, nombre o razón social).');
    var out = [], seen = {}, stats = { filas: rows.length - 1, importables: 0, sinNombre: 0, duplicadas: 0, conFundacion: 0, columnas: Object.keys(col) };
    var fuente = o.fuente || 'Listado importado';
    for (var r = 1; r < rows.length; r++) {
      var row = rows[r] || [], g = function (f) { return col[f] == null ? null : row[col[f]]; };
      var name = String(g('nombre') || '').trim();
      if (!name) { stats.sinNombre++; continue; }
      var cif = normCif(g('cif'));
      var key = validCifShape(cif) ? 'cif:' + cif : 'n:' + normName(name);
      if (seen[key]) { stats.duplicadas++; continue; }
      seen[key] = 1;
      var anio = numOf(g('anio'));
      var sec = sectorDeTexto(g('sector'));
      var provRaw = String(g('provincia') || '').trim() || sec.resto;
      var desc = String(g('descripcion') || '').trim();
      var fund = numOf(g('fundacion'));
      if (fund != null && fund > 3000) fund = null;
      if (fund == null) fund = fundacionDe(desc, anio);
      if (fund != null) stats.conFundacion++;
      var cnae = String(g('cnae') || '').trim();
      var fuenteUrl = String(g('fuenteUrl') || '').trim();
      out.push({
        id: 'imp-' + (validCifShape(cif) ? cif : normName(name).replace(/ /g, '-').slice(0, 60)),
        name: name, cif: cif, web: cleanWeb(g('web')), municipio: String(g('municipio') || '').trim(),
        provincia: provRaw ? provOf(provRaw) : '', provinciaNombre: provRaw,
        sector: sec.id || (cnae ? sectorDeCnae(cnae) : '') || 'servicios_empresa', sectorOrigen: String(g('sector') || '').trim(), cnae: cnae,
        actividad: desc.length > 400 ? desc.slice(0, 397) + '…' : desc,
        fundacion: fund, fundacionFuente: fund != null ? (numOf(g('fundacion')) != null ? 'listado' : 'descripción del listado') : '',
        ventas: numOf(g('ventas')), ventasAnio: anio, empleados: numOf(g('empleados')),
        telefono: String(g('telefono') || '').trim(),
        crecimiento: numOf(g('crecimiento')), rentabilidad: numOf(g('rentabilidad')),
        signals: {}, decisionMakers: [],
        fuentes: [{ tipo: fuente, detalle: 'Ficha' + (anio ? ' (datos ' + anio + ')' : ''), url: fuenteUrl }],
        origen: 'importada', importadaEn: new Date().toISOString()
      });
    }
    stats.importables = out.length;
    return { companies: out, stats: stats };
  }

  // --- Resultados de investigación -> ficha de empresa ---------------------
  function successionFacts(h, prev) {
  if (!h) return {};
  const tri = v => v === 'si' ? true : v === 'no' ? false : null;
  return {
    administradorPrincipal: h.administradorPrincipal || prev.administradorPrincipal || '',
    organo: h.organo && h.organo !== 'no_verificado' ? h.organo : (prev.organo || null),
    anioNombramiento: h.anioNombramiento ?? prev.anioNombramiento ?? null,
    edadPropietario: h.edadPropietario ?? prev.edadPropietario ?? null,
    edadFuente: h.edadPropietario != null ? h.edadFuente : (prev.edadFuente || null),
    segundaGeneracion: tri(h.segundaGeneracion) ?? prev.segundaGeneracion ?? null,
    directivoExterno: tri(h.directivoExterno) ?? prev.directivoExterno ?? null,
    nombramientosUltimos5: h.nombramientosUltimos5 ?? prev.nombramientosUltimos5 ?? null,
    senalVenta: !!h.senalVenta, protocoloFamiliar: !!h.protocoloFamiliar, operacionCapital: !!h.operacionCapital,
    sucesionEvidencias: h.evidencias || []
  };
}

  // La investigación actualiza los datos de la empresa (no se quedan sólo en
  // la ficha de investigación). Antes guarda los datos de origen (p. ej. el
  // listado CEPYME) y registra qué cambió. Con opts.scoring y opts.config, si
  // tras actualizar la empresa ya no cumple los criterios, la descarta.
  function applyResearch(c, r, opts) {
  const d = r.datos || {};
  const patch = { research: r, verificar: false };
  const ok = v => v != null && v !== '' && !(typeof v === 'number' && isNaN(v));
  const setIf = (k, v) => { if (ok(v)) patch[k] = v; };
  if (!c.datosOrigen) patch.datosOrigen = { ventas: c.ventas, ventasAnio: c.ventasAnio, empleados: c.empleados, fundacion: c.fundacion, fuente: ((c.fuentes || [])[0] || {}).tipo || c.origen || '' };
  const cambios = [];
  const track = (k, v, anio) => { if (ok(v) && v !== c[k]) cambios.push({ campo: k, antes: c[k] == null ? null : c[k], despues: v, anio: anio || null }); };
  // CIF: se conserva el que ya hay si es válido; si no, el primero con forma válida.
  if (!validCifShape(normCif(c.cif))) { const m = String(d.cif || '').toUpperCase().replace(/[\s.-]/g, '').match(/[A-HJNP-SUVW]\d{7}[0-9A-J]/); if (m) patch.cif = m[0]; }
  setIf('web', d.web); setIf('telefono', d.telefono); setIf('emailGenerico', d.emailGenerico); setIf('municipio', d.municipio);
  if (ok(d.fundacion)) { track('fundacion', d.fundacion); patch.fundacion = d.fundacion; patch.fundacionFuente = 'investigación'; }
  // Ventas y empleados: sólo si el dato es igual o más reciente que el que había.
  const anioR = Number(d.ventasAnio) || null, anioC = Number(c.ventasAnio) || null;
  if (!anioC || !anioR || anioR >= anioC) {
    if (ok(d.ventas)) { track('ventas', d.ventas, anioR); patch.ventas = d.ventas; patch.ventasAnio = anioR || c.ventasAnio; patch.ventasFuente = 'investigación'; }
    if (ok(d.empleados)) { track('empleados', d.empleados, anioR); patch.empleados = d.empleados; patch.empleadosFuente = 'investigación'; }
  }
  patch.cambiosInvestigacion = cambios;
  if (d.cnae && sectorDeCnae(d.cnae)) patch.sector = sectorDeCnae(d.cnae);
  const owner = (r.propietarios || [])[0];
  patch.signals = {
    ...(c.signals || {}),
    ...successionFacts(r.sucesion, c.signals || {}),
    familiar: r.familiar,
    propietario: owner ? owner.nombre : (c.signals || {}).propietario,
    debilidades: r.debilidades || [],
    oportunidades: r.oportunidades || [],
    noticias: (r.noticias || []).map(n => ({ titulo: n.titulo, fecha: n.fecha, url: n.url }))
  };
  const existing = c.decisionMakers || [];
  const newDms = (r.decisores || []).filter(x => x.nombre && !existing.some(e => normName(e.nombre) === normName(x.nombre))).map(x => ({
    nombre: x.nombre, cargo: x.cargo, email: x.email, emailStatus: x.email && x.emailOrigen === 'publicado' ? 'publicado' : '', linkedin: x.linkedin, telefono: x.telefono, fuente: 'IA · ' + x.fuente, confianza: { alta: 0.85, media: 0.6, baja: 0.35 }[x.confianza]
  }));
  patch.decisionMakers = [...existing, ...newDms];
  patch.fuentes = [...(c.fuentes || []).filter(f => f.tipo !== 'Investigación IA'), ...(r.fuentes || []).map(f => ({ tipo: 'Investigación IA', detalle: f.titulo, url: f.url }))];
  const early = !(c.pipeline && c.pipeline.stage) || c.pipeline.stage === 'identificada' || c.pipeline.stage === 'investigada';
  patch.pipeline = { ...(c.pipeline || {}), stage: early ? 'investigada' : c.pipeline.stage };
  patch.motivoDescarte = null;
  if (opts && opts.scoring && opts.config && early) {
    const sc = opts.scoring.scoreCompany({ ...c, ...patch }, opts.config);
    if (!sc.eligible) {
      const cfg = opts.config.criteria, f = sc.fails.map(function (k) { return (cfg[k] || {}).label || k; });
      patch.pipeline = { ...patch.pipeline, stage: 'descartada' };
      patch.motivoDescarte = 'Tras investigar ya no cumple: ' + f.join(', ');
    }
  }
  return patch;
}

  return {
    FAMILIES: FAMILIES, FAMILY: FAMILY, CONTEXT_SOURCES: CONTEXT_SOURCES, DEFAULT_MOTOR: DEFAULT_MOTOR, CAND_LABELS: CAND_LABELS,
    mergeMotor: mergeMotor, normName: normName, normCif: normCif, validCifShape: validCifShape, keyOf: keyOf, idFor: idFor,
    buildIndex: buildIndex, isKnown: isKnown, harvestPlan: harvestPlan, fillQuery: fillQuery, classify: classify,
    dueSegments: dueSegments, autoPlan: autoPlan, planProgress: planProgress, universoDe: universoDe, dueForWatch: dueForWatch, mergeCompany: mergeCompany, candidateToCompany: candidateToCompany, daysSince: daysSince, importRows: importRows, fundacionDe: fundacionDe, applyResearch: applyResearch, successionFacts: successionFacts, dueForResearch: dueForResearch
  };
});
