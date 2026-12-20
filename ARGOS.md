# Argos — Radar de PyMEs de DBCG

Plataforma para **explorar** el mercado español de PyMEs consolidadas, **investigar** a cada empresa con fuentes verificables, **priorizarlas** con un scoring modificable y **convertirlas** en reuniones mediante secuencias comerciales multicanal.

- URL: `https://www.dbcg.es/argos` (no indexada; robots y `X-Robots-Tag: noindex`)
- Frontend: `argos.html` (React vendorizado + Babel, sin build, igual que Telos)
- Motor compartido: `argos/scoring.js` (selección, scoring, sucesión, canal de contacto, plantillas) y `argos/catalog.js` (sectores, servicios, plantillas, etapas)
- Sin datos inventados: el radar empieza vacío y cada empresa entra por importación, descubrimiento con fuente o alta manual
- Backend: `api/argos.js` (una sola función serverless, por el límite de 12 funciones del plan Hobby) + `api/_lib/argos-*.js`
- Tests: `npm run test:argos`

---

## 1. Flujo de trabajo (de mercado a reunión)

```
 1 UNIVERSO            2 SELECCIÓN           3 INVESTIGACIÓN         4 DECISORES            5 SECUENCIA            6 PIPELINE
 Importar CSV  ───►  filtro duro      ───►  IA con fuentes   ───►  email publicado  ───►  4 emails + LinkedIn ──►  Contactada
 (SABI/eInforma)     (criterios)           (BORME, prensa,         › LinkedIn             + llamada              › Conversación
 Descubrir con IA    + scoring 0-100       rankings, web)          › teléfono+genérico    (plantillas IA)        › Reunión › Propuesta › Ganada
```

| Sección | Qué resuelve |
|---|---|
| **Atlas de mercado** | Mapa coroplético por provincia (nº empresas, Tier A, score medio, ventas agregadas, sin sucesor), filtros por CCAA/provincia/sector/tier/sucesión/canal, distribución por sector y ranking provincial. |
| **Priorización** | Tabla ordenable con score, tier, señales y canal; selección múltiple → iniciar secuencias; exportar CSV. |
| **Ficha de empresa** | Resumen y desglose del scoring, propiedad y sucesión, debilidades, fuentes; decisores (buscar, verificar, añadir); investigación IA; secuencia paso a paso; notas. |
| **Decisores y contacto** | Clasificación de todo el universo por canal disponible: email del decisor › LinkedIn › teléfono + email genérico › sin contacto. |
| **Secuencias** | Bandeja de tareas de hoy (email, LinkedIn, llamada), secuencias activas y editor de plantillas con vista previa. |
| **Pipeline** | Kanban arrastrable de 8 etapas con KPIs de conversión. |
| **Criterios y scoring** | Todos los criterios y pesos editables, en vivo. |
| **Fuentes y ajustes** | Conexión al servidor, conectores, importación CSV, descubrimiento IA, remitente/firma, cumplimiento y lista de exclusión. |

## 2. Criterios y scoring (valores por defecto)

**Selección (filtro duro):** antigüedad ≥ 20 años · 7,5 M€ < ventas < 20 M€ · 12 ≤ empleados ≤ 50.

**Scoring (0-100)**, lineal dentro de cada rango:

| Criterio | Peso | Puntos en el mínimo | Puntos en el tope |
|---|---|---|---|
| Ventas | 35 % | 15 (al superar 7,5 M€) | 35 (cerca de 20 M€) |
| Trayectoria | 20 % | 0 (20 años) | 20 (50+ años, configurable) |
| Empleados | 45 % | 0 (12) | 45 (50) |
| Señales (opcional) | 0 % | sin sucesión identificada (§3), propietario 60+, familiar, noticia relevante | |

El total se normaliza sobre la suma de pesos, así que nunca supera 100. Tiers: A ≥ 70, B ≥ 50, C < 50. Todo es editable en *Criterios y scoring*; los puntos en el mínimo de trayectoria y empleados (0) y el tope de trayectoria (50 años) son supuestos iniciales: ajústalos a tu criterio.

## 3. De dónde salen los datos (y qué es real)

| Dato | Fuente | Fiabilidad |
|---|---|---|
| Universo de empresas con ventas, empleados, CNAE, fecha de constitución | **Importación CSV** de SABI (Bureau van Dijk), eInforma, Axesor, Informa D&B o Iberinform, filtrando INCN 7,5-20 M€, 12-50 empleados y constitución anterior a hace 20 años | Alta (cuentas depositadas en el Registro Mercantil) |
| Candidatas por nicho sector × provincia | **Descubrir con IA**: rankings públicos con datos del Registro Mercantil (elEconomista, Infoempresa, Expansión), prensa regional | Media: entran «por verificar» con la URL de la fuente |
| Propiedad, administradores, sucesión, debilidades, noticias, teléfono, email genérico | **Investigación IA** (Claude con búsqueda web): web corporativa, BORME, prensa, perfiles indexados | Cada dato lleva URL; la IA no completa huecos ni deduce emails |
| Emails nominales | **Hunter.io**: emails encontrados en webs públicas, con fuentes; verificación SMTP | Alta si «verificado» o «publicado» |
| Decisores por dominio (nombre, cargo, LinkedIn) | **Apollo.io** (opcional) | Media |
| LinkedIn | Enlaces de búsqueda; contacto **manual** | LinkedIn prohíbe el scraping y los mensajes automatizados |

**Por qué CSV y no un scraping del Registro Mercantil:** las cifras de ventas y empleados de todas las sociedades sólo están completas en bases que agregan las cuentas depositadas (todas de pago). Una exportación anual de SABI/eInforma con el filtro de criterios da el universo completo (unas miles de empresas) y Argos hace el resto: investigación, contactos, priorización y seguimiento.

### Cómo se define «sin sucesión identificada»

Ningún registro público dice si una empresa tiene sucesor. Argos no se lo pregunta a la IA: la IA sólo recoge **hechos con URL** y una regla transparente (`assessSuccession` en `argos/scoring.js`) los convierte en un riesgo de 0 a 100.

| Puntos | Hecho | Fuente |
|---|---|---|
| +30 / +20 / +10 | Edad de la propiedad 65+ / 60-64 / 55-59 | Entrevistas, biografías, LinkedIn (marcada «estimada» si se deduce) |
| +25 / +15 | Mismo administrador principal desde hace 25+ / 15+ años | BORME (nombramientos) |
| +10 | Administrador único | BORME / Registro Mercantil |
| +15 | Ni segunda generación ni DG profesional en la dirección | Web, LinkedIn, BORME |
| +10 | Ningún nombramiento ni apoderamiento nuevo en 5 años | BORME |
| +25 | Señal pública de venta o búsqueda de socio/relevo | Prensa, plataformas de compraventa |
| −35 | Segunda generación con cargo directivo o de consejero | BORME, web, LinkedIn |
| −25 | DG/CEO profesional no propietario | BORME, web, LinkedIn |
| −15 / −10 | Administrador nombrado en los últimos 5 años / nombramientos nuevos | BORME |
| −15 | Protocolo familiar publicado | Prensa, web |

Estados: **sin sucesión identificada** (riesgo ≥ 50 sin evidencia fuerte de relevo), **riesgo moderado** (25-49), **sin señales de riesgo** (< 25), **relevo en curso** (evidencias de relevo ≥ 25), **resuelta** (inversor o venta ya realizada), **datos insuficientes** (menos de dos hechos verificados). Un hecho no verificado no suma ni resta: sólo baja la confianza (alta con 4+ hechos, media con 2-3). Lo que la empresa confirme sustituye a la regla. «Sin sucesión identificada» es una hipótesis para abrir conversación, nunca una afirmación para usar en un mensaje. Los hechos se pueden editar a mano en la ficha (p. ej. tras consultar el BORME).

## 4. Canal de contacto y secuencias

Argos elige el canal por orden de fiabilidad (`contactPlan` en `argos/scoring.js`):

1. **Email del decisor** (verificado o publicado) → 4 emails (D+0 introducción, D+4 aporte de valor, D+9 propuesta según señales, D+16 cierre) + conexión en LinkedIn si hay perfil.
2. **Sólo LinkedIn** → solicitud de conexión, mensaje si acepta, llamada y email genérico de respaldo.
3. **Sin decisor fiable** → llamada a centralita con guion para identificar al decisor + email genérico «a la atención de la Dirección General».

El servicio que se propone sale de las señales o de la investigación IA (sin sucesor → sucesión; sin sucesor y propietario 65+ → M&A; márgenes/caja → procesos y crecimiento; baja digitalización → modelo de negocio con IA; resto → diagnóstico). Las plantillas son editables y usan variables `{{nombre}}`, `{{empresa}}`, `{{anios}}`, `{{gancho}}`, `{{servicio}}`, `{{beneficio}}`, `{{firma}}`, `{{baja}}`, etc. Cada email se puede **personalizar con IA** usando sólo hechos verificados de la investigación.

Envío: *Enviar* (Resend, desde el servidor), *Abrir en correo* (mailto, sin servidor) o **automático** con el cron diario (`/api/argos?action=tick`, lunes a viernes 8:30 UTC, un paso por empresa y día; si la secuencia requiere aprobación, sólo envía pasos aprobados). Marcar «Respondió» detiene la secuencia y mueve la empresa a *En conversación*.

## 5. Puesta en marcha (Vercel)

Argos usa la misma sesión que Telos Advisor (`TELOS_SESSION_SECRET`, usuarios de `api/_lib/telos-auth.js`) y el mismo Vercel KV. Variables nuevas:

| Variable | Para qué | Obligatoria |
|---|---|---|
| `ANTHROPIC_API_KEY` | Investigación, descubrimiento y personalización con Claude | Para la IA |
| `ARGOS_MODEL` | Modelo (por defecto `claude-opus-5-5`) | No |
| `HUNTER_API_KEY` | Emails publicados y verificación | Para buscar emails |
| `APOLLO_API_KEY` | Decisores por dominio | No |
| `RESEND_API_KEY` (ya existe para Telos) + `ARGOS_FROM` | Envío (`"Nombre <tu@dbcg.es>"`, dominio verificado en Resend) | Para enviar |
| `ARGOS_REPLY_TO`, `ARGOS_UNSUBSCRIBE_MAILTO` | Respuestas y cabecera `List-Unsubscribe` | Recomendado |
| `CRON_SECRET` (ya existe) | Protege el cron | Recomendado |

`vercel.json` añade la ruta `/argos`, su CSP, el cron y `maxDuration: 300` para `api/argos.js` (una investigación tarda 1-3 minutos). Sin servidor, Argos funciona en el navegador (datos en `localStorage`): importación CSV, alta manual, scoring, sucesión, plantillas, secuencias con «Abrir en correo» y pipeline.

**Coste orientativo de IA:** cada investigación hace hasta 10 búsquedas y 8 lecturas web más dos llamadas al modelo; conviene investigar sólo Tier A/B. La API reintenta en otro modelo si el principal declina una petición (`fallbacks: "default"`).

## 6. Cumplimiento (RGPD · LSSI) — revisar con asesor legal

- **LSSI art. 21**: los emails comerciales no solicitados requieren consentimiento previo, también a direcciones corporativas. Por eso Argos prioriza LinkedIn y teléfono para el primer contacto en frío, añade siempre una línea de baja, respeta una lista de exclusión (se comprueba en el servidor antes de cada envío) y exige aprobación humana por defecto.
- **RGPD**: datos de decisores tratados por interés legítimo B2B, con la fuente registrada por cada dato; informar del origen en el primer contacto (art. 14) y atender acceso y supresión.
- **Teléfono**: consultar la Lista Robinson antes de llamar a móviles personales.
- **LinkedIn**: sin automatizar; Argos prepara el texto y abre el perfil.

## 7. Siguientes pasos sugeridos

1. Exportar el universo desde SABI/eInforma con los criterios e importarlo.
2. Configurar `ANTHROPIC_API_KEY` y `HUNTER_API_KEY`; investigar primero los Tier A de 2-3 provincias piloto.
3. Ajustar plantillas y peso de señales tras las primeras 30-50 interacciones (tasa de respuesta por canal y servicio).
4. Posibles ampliaciones: alertas BORME diarias para empresas del radar (cambios de administrador), integración con calendario para agendar reuniones, y métricas de conversión por plantilla.
