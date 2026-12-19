// Argos — catálogos: sectores, servicios DBCG, plantillas de secuencia,
// etapas del pipeline y generador de datos DEMO (sintéticos, marcados como
// tales). UMD: window.ArgosCatalog en el navegador, module.exports en Node.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ArgosCatalog = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Agrupación de CNAE-2009 en sectores legibles para el análisis.
  var SECTORS = [
    { id: 'industria', label: 'Industria manufacturera', cnae: 'C (13-33)', color: '#4b40d8' },
    { id: 'agro', label: 'Agroalimentario', cnae: 'A, C10-C11', color: '#2f9e6f' },
    { id: 'construccion', label: 'Construcción e instalaciones', cnae: 'F', color: '#c2791b' },
    { id: 'mayorista', label: 'Distribución mayorista', cnae: 'G46', color: '#d1345b' },
    { id: 'minorista', label: 'Comercio minorista y auto', cnae: 'G45, G47', color: '#e06c9f' },
    { id: 'logistica', label: 'Transporte y logística', cnae: 'H', color: '#1f8fbf' },
    { id: 'hosteleria', label: 'Hostelería y turismo', cnae: 'I, N79', color: '#e3a008' },
    { id: 'tic', label: 'Tecnología y telecom', cnae: 'J', color: '#7a5af8' },
    { id: 'profesionales', label: 'Servicios profesionales y técnicos', cnae: 'M', color: '#5b6178' },
    { id: 'servicios_empresa', label: 'Servicios a empresas', cnae: 'N', color: '#0e9384' },
    { id: 'sanidad', label: 'Salud y servicios sociales', cnae: 'Q, C21', color: '#dd2590' },
    { id: 'energia', label: 'Energía, agua y medio ambiente', cnae: 'D, E', color: '#669f2a' }
  ];

  var SERVICES = [
    { id: 'diagnostico', label: 'Diagnóstico de situación empresarial', corto: 'diagnóstico de situación', beneficio: 'una foto objetiva de dónde está la empresa y las 3-5 palancas con más impacto en los próximos 24 meses', entrada: true },
    { id: 'sucesion', label: 'Preparación para la sucesión + rediseño de procesos con IA', corto: 'preparación de la sucesión', beneficio: 'un relevo ordenado: la empresa deja de depender de una sola persona y los procesos clave quedan documentados y apoyados en IA' },
    { id: 'modelo_ia', label: 'Repensar el modelo de negocio con IA', corto: 'rediseño del modelo de negocio con IA', beneficio: 'identificar dónde la IA cambia la propuesta de valor, el coste de servir y los márgenes de su sector' },
    { id: 'procesos', label: 'Análisis de procesos comerciales, operativos y financieros + estrategia de crecimiento sostenible', corto: 'análisis de procesos y estrategia de crecimiento', beneficio: 'detectar fugas de margen y caja, y un plan de crecimiento que no dependa de más estructura' },
    { id: 'ma', label: 'Merger & Acquisition', corto: 'operaciones de M&A', beneficio: 'valorar opciones de compra, venta o integración con un proceso confidencial y bien preparado' },
    { id: 'micro_pe', label: 'Micro-private equity', corto: 'entrada de capital (micro-private equity)', beneficio: 'una alternativa de liquidez parcial para la propiedad manteniendo el proyecto y el equipo' }
  ];

  // Qué servicio proponer según las señales detectadas en la investigación.
  function suggestService(company) {
    var s = company.signals || {};
    if (s.sucesion === 'sin_sucesor' && s.edadPropietario >= 65) return 'ma';
    if (s.sucesion === 'sin_sucesor') return 'sucesion';
    if (s.edadPropietario >= 62) return 'sucesion';
    if (s.debilidades && s.debilidades.some(function (d) { return /margen|caja|deuda|rentab/i.test(d); })) return 'procesos';
    if (s.debilidades && s.debilidades.some(function (d) { return /digital|tecnolog|ia\b|automat/i.test(d); })) return 'modelo_ia';
    return 'diagnostico';
  }

  var TEMPLATES = [
    {
      id: 't1', paso: 1, dia: 0, canal: 'email', nombre: 'Introducción · quiénes somos',
      asunto: '{{empresa}}: {{anios}} años y la siguiente etapa',
      cuerpo: 'Hola {{nombre}}:\n\nSoy {{remitente}}, de DBCG (Digital Business Consulting Group). Trabajamos con empresas como {{empresa}} —consolidadas, con más de dos décadas de trayectoria y un equipo de {{empleados}} personas— cuando se plantean cómo afrontar la siguiente etapa: relevo generacional, eficiencia con IA o crecimiento.\n\n{{gancho}}\n\nNuestro punto de partida suele ser un {{servicio}}: en pocas semanas obtienen {{beneficio}}.\n\n¿Le encajaría una conversación de 20 minutos para ver si tiene sentido para {{empresa}}?\n\nUn saludo,\n{{firma}}\n\n{{baja}}'
    },
    {
      id: 't2', paso: 2, dia: 4, canal: 'email', nombre: 'Seguimiento · aporte de valor',
      asunto: 'Re: {{empresa}}: {{anios}} años y la siguiente etapa',
      cuerpo: 'Hola {{nombre}}:\n\nLe escribo de nuevo con algo concreto. En empresas de {{sector}} con su tamaño, vemos con frecuencia tres puntos que frenan la rentabilidad: procesos que dependen de personas clave, información financiera que llega tarde para decidir y una fuerza comercial sin método.\n\nEn un {{servicio}} los medimos en {{empresa}} y priorizamos qué atacar primero, sin compromiso posterior.\n\n¿Le parece si lo comentamos en una llamada breve esta semana o la próxima?\n\n{{firma}}\n\n{{baja}}'
    },
    {
      id: 't3', paso: 3, dia: 9, canal: 'email', nombre: 'Propuesta específica según señales',
      asunto: 'Una idea para {{empresa}}',
      cuerpo: 'Hola {{nombre}}:\n\nPor lo que conocemos de {{empresa}}, creo que lo más útil para ustedes ahora sería {{servicio}}. El objetivo: {{beneficio}}.\n\nLo hacemos con un equipo pequeño y senior, con entregables claros y apoyados en herramientas de IA que aceleran el análisis.\n\nSi le parece, le envío un esquema de una página adaptado a {{empresa}} y lo vemos en 20 minutos.\n\n{{firma}}\n\n{{baja}}'
    },
    {
      id: 't4', paso: 4, dia: 16, canal: 'email', nombre: 'Cierre del ciclo',
      asunto: '¿Cierro el tema, {{nombre}}?',
      cuerpo: 'Hola {{nombre}}:\n\nNo quiero insistir más de la cuenta. Si ahora no es el momento para {{empresa}}, lo entiendo perfectamente y no volveré a escribirle sobre esto.\n\nSi en algún momento se plantean la sucesión, una operación corporativa o simplemente una revisión a fondo del negocio, aquí estaremos.\n\nGracias por su tiempo,\n{{firma}}\n\n{{baja}}'
    }
  ];

  var CHANNEL_TEMPLATES = {
    linkedin: {
      nombre: 'Nota de conexión LinkedIn (máx. 300 caracteres)',
      cuerpo: 'Hola {{nombre}}, acompaño a empresas consolidadas de {{sector}} en relevo generacional, IA aplicada a procesos y crecimiento. Me encantaría conectar y conocer la visión de {{empresa}}. Un saludo, {{remitente}}.'
    },
    telefono: {
      nombre: 'Guion de llamada (centralita)',
      cuerpo: 'Buenos días, soy {{remitente}}, de DBCG. Quería hablar con la persona responsable de la dirección general o la propiedad de {{empresa}}.\n\nSi preguntan el motivo: «Trabajamos con empresas de {{sector}} de más de 20 años en temas de sucesión, eficiencia con IA y crecimiento. Me gustaría enviarle una breve presentación: ¿a qué correo y a la atención de quién?»\n\nObjetivo de la llamada: nombre + cargo + email del decisor, o una fecha para volver a llamar.\nAnotar: nombre de quien atiende, decisor, mejor horario.'
    },
    email_generico: {
      nombre: 'Email genérico (info@ / contacto)',
      asunto: 'A la atención de la Dirección General de {{empresa}}',
      cuerpo: 'Buenos días:\n\n¿Podrían hacer llegar este mensaje a la Dirección General o a la propiedad de {{empresa}}?\n\nSoy {{remitente}}, de DBCG. Acompañamos a empresas consolidadas de {{sector}} en la preparación de la sucesión, el rediseño de procesos con IA y la estrategia de crecimiento. Nos gustaría presentarnos en una conversación de 20 minutos.\n\nMuchas gracias de antemano,\n{{firma}}\n\n{{baja}}'
    }
  };

  var STAGES = [
    { id: 'identificada', label: 'Identificada' },
    { id: 'investigada', label: 'Investigada' },
    { id: 'contactada', label: 'Contactada' },
    { id: 'conversacion', label: 'En conversación' },
    { id: 'reunion', label: 'Reunión agendada' },
    { id: 'propuesta', label: 'Propuesta enviada' },
    { id: 'ganada', label: 'Ganada' },
    { id: 'descartada', label: 'Descartada' }
  ];

  // ---------- Datos DEMO (sintéticos) ----------
  // Pesos aproximados de densidad empresarial por provincia (orden de magnitud
  // del DIRCE para empresas de 10-49 asalariados). Sólo para que el demo tenga
  // una distribución verosímil; no son datos reales.
  var PROV_WEIGHT = { '28': 22, '08': 20, '46': 8, '41': 5, '03': 5, '48': 5, '29': 4.5, '30': 4, '50': 3.5, '07': 3.5, '15': 3.5, '36': 3.2, '11': 3, '20': 3, '35': 3, '38': 2.8, '33': 2.8, '47': 2.2, '18': 2.2, '12': 2.2, '43': 2.6, '17': 2.4, '31': 2.6, '14': 2, '45': 2, '06': 1.8, '39': 1.6, '26': 1.2, '04': 2, '21': 1.4, '23': 1.4, '01': 1.6, '25': 1.6, '13': 1.5, '02': 1.3, '09': 1.5, '24': 1.4, '37': 1.2, '10': 1.1, '27': 1.1, '32': 1, '19': 1, '22': 0.9, '34': 0.6, '49': 0.5, '16': 0.6, '05': 0.5, '40': 0.6, '42': 0.4, '44': 0.5, '51': 0.15, '52': 0.15 };

  var NAME_A = ['Talleres', 'Industrias', 'Distribuciones', 'Construcciones', 'Transportes', 'Grupo', 'Conservas', 'Ingeniería', 'Laboratorios', 'Instalaciones', 'Comercial', 'Servicios', 'Mecanizados', 'Envases', 'Bodegas', 'Logística', 'Suministros', 'Plásticos'];
  var NAME_B = ['Arlanza', 'Brezo', 'Cierzo', 'Duero', 'Encina', 'Faro', 'Galera', 'Hontanar', 'Iberia Norte', 'Jara', 'Lindero', 'Mistral', 'Nogal', 'Olmeda', 'Peñalba', 'Quejigo', 'Robledal', 'Sabina', 'Tramontana', 'Umbría', 'Vega Alta', 'Zarzal', 'Alcor', 'Berrocal'];
  var SECTOR_BY_PREFIX = { Talleres: 'industria', Industrias: 'industria', Distribuciones: 'mayorista', Construcciones: 'construccion', Transportes: 'logistica', Grupo: null, Conservas: 'agro', 'Ingeniería': 'profesionales', Laboratorios: 'sanidad', Instalaciones: 'construccion', Comercial: 'mayorista', Servicios: 'servicios_empresa', Mecanizados: 'industria', Envases: 'industria', Bodegas: 'agro', 'Logística': 'logistica', Suministros: 'mayorista', 'Plásticos': 'industria' };
  var FIRST = ['Javier', 'María', 'José Luis', 'Carmen', 'Antonio', 'Pilar', 'Manuel', 'Isabel', 'Francisco', 'Rosa', 'Juan Carlos', 'Mercedes', 'Alberto', 'Elena', 'Ramón', 'Teresa'];
  var LAST = ['García', 'Fernández', 'López', 'Martínez', 'Sánchez', 'Pérez', 'Gómez', 'Ruiz', 'Díaz', 'Moreno', 'Álvarez', 'Romero', 'Navarro', 'Torres', 'Domínguez', 'Gil'];
  var CARGOS = ['Fundador y Administrador Único', 'Consejero Delegado', 'Director General', 'Director Financiero', 'Presidente', 'Gerente'];
  var DEBILIDADES = ['Dependencia del fundador en la relación con clientes clave', 'Márgenes comprimidos por costes de materia prima', 'Baja digitalización de procesos administrativos', 'Concentración de ventas en pocos clientes', 'Tensiones de caja por plazos de cobro largos', 'Falta de segunda línea directiva', 'Deuda bancaria elevada tras inversión en planta', 'Equipo comercial sin CRM ni método'];
  var NOTICIAS = ['Cambio de administradores publicado en BORME', 'Entrevista: el fundador habla de su retiro', 'Ampliación de capital publicada en BORME', 'Prensa regional: busca socio para crecer', 'Premio a la empresa familiar del año en su provincia'];

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function generateDemo(provinceIds, n, seed) {
    var rnd = mulberry32(seed || 20261219);
    var pick = function (arr) { return arr[Math.floor(rnd() * arr.length)]; };
    var weights = provinceIds.map(function (id) { return PROV_WEIGHT[id] || 0.5; });
    var wsum = weights.reduce(function (a, b) { return a + b; }, 0);
    var pickProv = function () {
      var r = rnd() * wsum;
      for (var i = 0; i < provinceIds.length; i++) { r -= weights[i]; if (r <= 0) return provinceIds[i]; }
      return provinceIds[0];
    };
    var year = new Date().getFullYear();
    var out = [], used = {};
    for (var i = 0; i < (n || 900); i++) {
      var a = pick(NAME_A), b = pick(NAME_B), name = a + ' ' + b;
      used[name] = (used[name] || 0) + 1;
      if (used[name] > 1) name += ' ' + ['II', 'III', 'IV', 'V', 'VI'][Math.min(used[name] - 2, 4)];
      var sector = SECTOR_BY_PREFIX[a] || pick(SECTORS).id;
      if (rnd() < 0.25) sector = pick(SECTORS).id;
      // Distribuciones anchas para que los filtros tengan efecto.
      var ventas = Math.round((3 + Math.pow(rnd(), 1.15) * 27) * 1e5) * 10;
      var empleados = Math.max(4, Math.round(6 + rnd() * 80 * (ventas / 3e7) + rnd() * 20));
      var antig = Math.round(8 + Math.pow(rnd(), 0.8) * 52);
      var edad = Math.min(80, Math.max(38, Math.round(antig * 0.55 + 30 + (rnd() - 0.5) * 18)));
      var sucR = rnd();
      var sucesion = edad >= 58 ? (sucR < 0.45 ? 'sin_sucesor' : sucR < 0.7 ? 'en_curso' : 'desconocido') : (sucR < 0.15 ? 'sin_sucesor' : 'desconocido');
      var slug = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      var domain = slug + '.example';
      var owner = pick(FIRST) + ' ' + pick(LAST) + ' ' + pick(LAST);
      var dms = [];
      var cR = rnd();
      // ~35% email verificado, ~30% sólo LinkedIn, ~10% email probable, resto sin contacto nominal.
      var first = owner.split(' ')[0].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (cR < 0.35) dms.push({ nombre: owner, cargo: pick(CARGOS.slice(0, 3)), email: first + '@' + domain, emailStatus: 'verificado', linkedin: rnd() < 0.6 ? 'https://www.linkedin.com/in/demo-' + slug : '', fuente: 'Demo', confianza: 0.9 });
      else if (cR < 0.65) dms.push({ nombre: owner, cargo: pick(CARGOS.slice(0, 3)), email: '', emailStatus: '', linkedin: 'https://www.linkedin.com/in/demo-' + slug, fuente: 'Demo', confianza: 0.7 });
      else if (cR < 0.75) dms.push({ nombre: owner, cargo: pick(CARGOS), email: first + '@' + domain, emailStatus: 'probable', linkedin: '', fuente: 'Demo (patrón)', confianza: 0.4 });
      if (dms.length && rnd() < 0.4) dms.push({ nombre: pick(FIRST) + ' ' + pick(LAST), cargo: 'Director Financiero', email: rnd() < 0.5 ? 'finanzas@' + domain : '', emailStatus: rnd() < 0.5 ? 'publicado' : '', linkedin: '', fuente: 'Demo', confianza: 0.6 });
      var debs = [];
      for (var k = 0; k < 2; k++) { var d = pick(DEBILIDADES); if (debs.indexOf(d) < 0) debs.push(d); }
      out.push({
        id: 'demo-' + (i + 1),
        demo: true,
        name: name + ' S.L.',
        cif: '',
        sector: sector,
        provincia: pickProv(),
        fundacion: year - antig,
        ventas: ventas,
        empleados: empleados,
        ventasAnio: year - 2,
        web: 'https://www.' + domain,
        telefono: '+34 900 000 ' + String(100 + i).slice(-3) + ' (demo)',
        emailGenerico: 'info@' + domain,
        signals: {
          sucesion: sucesion,
          edadPropietario: edad,
          propietario: owner,
          familiar: rnd() < 0.7,
          debilidades: debs,
          noticias: rnd() < 0.22 ? [{ titulo: pick(NOTICIAS), fecha: (year - 1) + '-' + String(1 + Math.floor(rnd() * 12)).padStart(2, '0'), url: '' }] : []
        },
        decisionMakers: dms,
        fuentes: [{ tipo: 'Demo', detalle: 'Registro sintético generado para la demostración. No corresponde a ninguna empresa real.' }]
      });
    }
    return out;
  }

  return { SECTORS: SECTORS, SERVICES: SERVICES, TEMPLATES: TEMPLATES, CHANNEL_TEMPLATES: CHANNEL_TEMPLATES, STAGES: STAGES, suggestService: suggestService, generateDemo: generateDemo };
});
