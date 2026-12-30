// Argos — catálogos: sectores, servicios DBCG, plantillas de secuencia,
// etapas del pipeline. UMD: window.ArgosCatalog en el navegador, module.exports en Node.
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

  // Qué servicio proponer según las señales. `sucesion` es el estado que
  // calcula ArgosScoring.assessSuccession.
  function suggestService(company, sucesion) {
    var s = company.signals || {};
    if (sucesion === 'sin_sucesor' && s.edadPropietario >= 65) return 'ma';
    if (sucesion === 'sin_sucesor' || sucesion === 'riesgo_moderado') return 'sucesion';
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

  // División CNAE (2 dígitos) → sector de Argos. Se usa al importar CSV y
  // para agrupar las divisiones del INE (DIRCE) por sector.
  function sectorOfCnae(code) {
    var n = parseInt(String(code == null ? '' : code).replace(/\D/g, '').slice(0, 2), 10);
    if (isNaN(n)) return null;
    if (n <= 3 || n === 10 || n === 11 || n === 12) return 'agro';
    if (n === 21) return 'sanidad';
    if (n >= 13 && n <= 33) return 'industria';
    if (n >= 35 && n <= 39) return 'energia';
    if (n >= 41 && n <= 43) return 'construccion';
    if (n === 46) return 'mayorista';
    if (n === 45 || n === 47) return 'minorista';
    if (n >= 49 && n <= 53) return 'logistica';
    if (n === 55 || n === 56 || n === 79) return 'hosteleria';
    if (n >= 58 && n <= 63) return 'tic';
    if (n >= 69 && n <= 75) return 'profesionales';
    if (n >= 86 && n <= 88) return 'sanidad';
    return 'servicios_empresa';
  }
  return { sectorOfCnae: sectorOfCnae, SECTORS: SECTORS, SERVICES: SERVICES, TEMPLATES: TEMPLATES, CHANNEL_TEMPLATES: CHANNEL_TEMPLATES, STAGES: STAGES, suggestService: suggestService };
});
