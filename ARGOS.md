# Argos — Radar de PyMEs de DBCG

Plataforma para **explorar** el mercado español de PyMEs consolidadas, **investigar** a cada empresa con fuentes verificables, **priorizarlas** con un scoring modificable y **convertirlas** en reuniones mediante secuencias comerciales multicanal.

- URL: `https://www.dbcg.es/argos` (no indexada; robots y `X-Robots-Tag: noindex`)
- Frontend: `argos.html` (React vendorizado + Babel, sin build, igual que Telos)
- Motor compartido: `argos/scoring.js` (selección, scoring, sucesión, canal de contacto, plantillas), `argos/catalog.js` (sectores, servicios, plantillas, etapas) y `argos/sources.js` (catálogo de fuentes y lógica del motor de búsqueda)
- Sin datos inventados: el radar empieza vacío y cada empresa entra por el motor de búsqueda (con la URL de cada dato), importación o alta manual
- Backend: `api/argos.js` (una sola función serverless, por el límite de 12 funciones del plan Hobby) + `api/_lib/argos-*.js`
- Tests: `npm run test:argos`

---

## 1. Flujo de trabajo (de mercado a reunión)

```
 1 UNIVERSO            2 SELECCIÓN           3 INVESTIGACIÓN         4 DECISORES            5 SECUENCIA            6 PIPELINE
 Importar CSV  ───►  filtro duro      ───►  IA con fuentes   ───►  email publicado  ───►  4 emails + LinkedIn ──►  Contactada
 (SABI/eInforma)     (criterios)           (BORME, prensa,         › LinkedIn             + llamada              › Conversación
 Motor de búsqueda   + scoring 0-100       rankings, web)          › teléfono+genérico    (plantillas IA)        › Reunión › Propuesta › Ganada
```

| Sección | Qué resuelve |
|---|---|
| **Atlas de mercado** | Mapa por provincia con dos capas: **Mercado (INE)**, el universo oficial de empresas de 20 a 49 asalariados (DIRCE), visible aunque el radar esté vacío; y **Mi radar** (nº empresas, Tier A, score medio, ventas, sin sucesión). Recuadro de la zona con las empresas de la base que cumplen, investigadas y en cola. Cobertura del radar frente al universo, filtros y tabla provincial. |
| **Priorización** | Tabla ordenable con score, tier, señales y canal; selección múltiple → iniciar secuencias; exportar CSV. |
| **Ficha de empresa** | Resumen y desglose del scoring, propiedad y sucesión, debilidades, fuentes; decisores (buscar, verificar, añadir); investigación IA; secuencia paso a paso; notas. |
| **Decisores y contacto** | Clasificación de todo el universo por canal disponible: email del decisor › LinkedIn › teléfono + email genérico › sin contacto. |
| **Secuencias** | Bandeja de tareas de hoy (email, LinkedIn, llamada), secuencias activas y editor de plantillas con vista previa. |
| **Pipeline** | Kanban arrastrable de 8 etapas con KPIs de conversión. |
| **Motor de búsqueda** | Segmentos vigilados (sector × provincia), candidatas con su procedencia y verificación, vigilancia de cambios del radar, fuentes activas y fuentes descubiertas, actividad. Ver §3 bis. |
| **Criterios y scoring** | Todos los criterios y pesos editables, en vivo. |
| **Fuentes y ajustes** | Conexión al servidor, conectores, importación CSV, alta manual, remitente/firma, cumplimiento y lista de exclusión. |

## 2. Criterios y scoring (valores por defecto)

**Selección (filtro duro):** 20 ≤ empleados ≤ 49 · 7,5 M€ < ventas < 20 M€ · antigüedad ≥ 20 años. Si el año de fundación aún no consta (frecuente en listados), la empresa entra como «antigüedad por verificar» y la investigación lo completa; si resulta menor de 20 años, sale de la selección. Se puede desactivar en *Criterios*.

**Scoring (0-100)** — versión 2 de la configuración (`CONFIG_VERSION`); las configuraciones guardadas con el modelo anterior se sustituyen al cargar:

| Criterio | Peso | Cómo puntúa |
|---|---|---|
| Empleados | 25 % | Lineal de 0 (20 empleados) a 25 (49) |
| Ventas | 35 % | 15 al superar 7,5 M€, hasta 35 cerca de 20 M€ |
| Información pública | 40 % | Sucesión sin resolver (40 de 100; la mitad con riesgo moderado), señal de venta, relevo o búsqueda de socio (20), retos de transformación (20) y cambios recientes en BORME, prensa o vigilancia (20) |
| Antigüedad | 0 % | Requisito, no puntúa |

La información pública la aporta la investigación automática: hasta entonces una empresa puntúa sólo por empleados y ventas (máximo 60, Tier B). Tiers: A ≥ 70, B ≥ 50, C < 50. Todo es editable en *Ajustes › Criterios*.

### Base de empresas importada

El universo de trabajo es una base con nombre de empresa, CIF, web, ventas y empleados: *Ajustes › Datos › Importar base de empresas* acepta `.xlsx` y `.csv` (lector propio, `argos/xlsx.js`, sin dependencias) y reconoce las columnas de CEPYME 500 y nombres habituales de SABI, eInforma, Axesor o Camerdata (`SRC.importRows`). Del listado CEPYME aprovecha también la provincia pegada al sector, descarta webs que no son dominios y extrae el año de fundación de la descripción («fundada en 1972», «más de 45 años de…»). Por defecto importa sólo las empresas que cumplen los criterios; se deduplica por CIF y lo ya investigado prevalece sobre el listado. Los datos se guardan en Vercel KV (privado), no en el repositorio, que es público.

Las cifras del INE del mapa son recuentos estadísticos: el INE no publica nombres de empresas.

### Investigación automática

Las empresas importadas que cumplen los criterios entran en el pipeline («Identificada») y el motor las investiga una a una, de mayor a menor score (`SRC.dueForResearch`, `engine.enrichCompanies`): web, decisores, propiedad y sucesión, retos y noticias, con URL. Al terminar pasan a «Investigada» y su score incluye la información pública. Lo hace el cron de cada día laborable y, mientras Argos está abierto con sesión, el navegador encadena pasos (`engine-step`). Tope diario `motor.maxInvestigarDia` (15) para controlar el coste; cada empresa se vuelve a investigar a los `reinvestigarDias` (180). Explorar muestra, para la zona filtrada, cuántas cumplen, cuántas están investigadas y cuántas esperan, con un botón para investigar ya las 3 siguientes (`engine-enrich`). **La investigación actualiza la empresa.** Ventas, empleados, fundación, CIF y web pasan a los datos de la empresa (no se quedan sólo en la ficha de investigación); ventas y empleados sólo si el dato es del mismo año o más reciente. El dato de origen se guarda en `datosOrigen` y los cambios en `cambiosInvestigacion`; la ficha muestra ambos («Ventas 37,6 M€ (2024, investigación) · antes 19,6 M€ (2020) en CEPYME 500»). Si con los datos actualizados la empresa ya no cumple, pasa a «Descartada» con el motivo (`motivoDescarte`). Es esperable en una parte de la base: CEPYME 500 es un ranking de empresas en crecimiento (crecimiento mediano del 31 % entre las que cumplen) y muchas cifras son de 2015-2020. Explorar muestra el **perfil de la base** de la zona: ventas, empleados, crecimiento y ROA medianos, sectores, antigüedad y cuántas han quedado descartadas tras investigar.

Descubrir empresas nuevas buscando en la web es opcional (`motor.cosechaWeb`, desactivado por defecto).

## 3. De dónde salen los datos (y qué es real)

| Dato | Fuente | Fiabilidad |
|---|---|---|
| Universo de empresas con ventas, empleados, CNAE, fecha de constitución | **Importación Excel/CSV**: CEPYME 500, SABI (Bureau van Dijk), eInforma, Axesor, Informa D&B, Iberinform o Camerdata, filtrando INCN 7,5-20 M€, 20-49 empleados y constitución anterior a hace 20 años | Alta (cuentas depositadas en el Registro Mercantil) |
| Candidatas por segmento sector × provincia | **Motor de búsqueda** (§3 bis): asociaciones empresariales y sus publicaciones, cámaras, empresa familiar, premios, rankings con datos del Registro Mercantil, BORME, bolsas de transmisión, prensa | Cada candidata lleva la URL donde apareció; las cifras se verifican después, también con URL |
| Propiedad, administradores, sucesión, debilidades, noticias, teléfono, email genérico | **Investigación IA** (OpenAI con búsqueda web): web corporativa, BORME, prensa, perfiles indexados | Cada dato lleva URL; la IA no completa huecos ni deduce emails |
| Emails nominales | **Hunter.io**: emails encontrados en webs públicas, con fuentes; verificación SMTP | Alta si «verificado» o «publicado» |
| Decisores por dominio (nombre, cargo, LinkedIn) | **Apollo.io** (opcional) | Media |
| LinkedIn | Enlaces de búsqueda; contacto **manual** | LinkedIn prohíbe el scraping y los mensajes automatizados |

**Motor de búsqueda frente a base de datos:** el motor trabaja sólo con fuentes públicas y encuentra sobre todo empresas *visibles* (asociadas, premiadas, en prensa, en rankings). Una exportación de SABI/eInforma, si algún día se contrata, completa el universo; ambas vías conviven y se deduplican por CIF y nombre.

**Por qué no un scraping del Registro Mercantil:** las cifras de ventas y empleados de todas las sociedades sólo están completas en bases que agregan las cuentas depositadas (todas de pago). Una exportación anual de SABI/eInforma con el filtro de criterios da el universo completo (unas miles de empresas) y Argos hace el resto: investigación, contactos, priorización y seguimiento.

### Universo de mercado por provincia (INE)

`argos/data/dirce.json` guarda el universo oficial del INE (Explotación estadística del DIRCE, tabla 39374 «Empresas por provincia y estrato de asalariados», y tabla 3953 «Empresas por edad y estrato de asalariados»), con datos a 1 de enero de 2026: 85.011 empresas de 10 a 19 asalariados y 50.503 de 20 a 49 en España, por provincia. A nivel nacional, el 35 % de las empresas con 10 o más asalariados tiene 20 años o más.

Es la capa «Mercado (INE)» del atlas: dice **dónde buscar** (tamaño del universo, peso sobre el tejido empresarial de cada provincia y cobertura del radar), no qué empresas concretas son. El INE publica tramos (10-19, 20-49) y no publica ventas, así que el corte de 7,5-20 M€ se aplica empresa a empresa sobre la base importada. Argos usa sólo el tramo de 20 a 49 asalariados.

**Por sector.** El INE no publica empresas por provincia *y* sector. Lo más cercano es la tabla 82319, «Locales por provincia, actividad principal (divisiones CNAE 2025) y estrato de asalariados», que `dirce.json` guarda agrupada por sector de Argos (`sectores`). Al filtrar un sector, el mapa pasa a contar **locales** (establecimientos) de 20 a 49 asalariados y lo indica en pantalla: una empresa con varias sedes cuenta una vez por sede, y el DIRCE no incluye la agricultura, así que Agroalimentario cubre sólo la industria de alimentación, bebidas y tabaco. El motor usa estos datos para ordenar sus búsquedas por sector: en cada provincia grande, primero los sectores con más locales.

Actualizar cuando el INE publique un nuevo DIRCE (una vez al año): `npm run argos:dirce` (consulta la API JSON de `servicios.ine.es`, comprueba que están las 52 provincias y reescribe el fichero; el test `argos/test/dirce.test.mjs` verifica que la suma provincial cuadra con el total nacional).

## 3 bis. Motor de búsqueda

**Búsqueda en la web (opcional, `motor.cosechaWeb`).** Desactivada por defecto: el trabajo principal es investigar la base importada. Si se activa, el motor ya no necesita que nadie defina segmentos. `SRC.autoPlan` construye el plan con el universo del INE: primero una búsqueda por cada una de las 52 provincias, de la que tiene más empresas de 20 a 49 asalariados a la que menos (Madrid, Barcelona, Valencia, Alicante, Sevilla…), y después una búsqueda por sector en las provincias con al menos `minUniversoSector` (1.000) empresas: 448 búsquedas en total. Cada búsqueda se repite cada `repetirDias` (120). En cada paso (`engine.step`, acción `engine-step`) verifica primero las candidatas pendientes y, si no hay, cosecha la siguiente búsqueda vencida. Lo que cumple los criterios entra en Prioridades ya puntuado. El cron diario hace los pasos que caben en 270 s (1-2); desde la pantalla Motor se puede encadenar búsquedas mientras la pestaña esté abierta. Los segmentos manuales siguen admitidos en `motor.segmentos`, pero la interfaz ya no los pide.

**Navegación.** Tres secciones. **Explorar**: el mapa y la lista de empresas comparten la selección (comunidad, provincia, sector); el recuadro de la zona muestra el estado de la investigación automática y permite adelantar las 3 siguientes; con la búsqueda web activada, también buscar empresas nuevas en esa zona (`engine-search` → `engine-verify` → `research`). **Pipeline**: las empresas que cumplen entran solas en «Identificada» y, con decisor, en «Investigada»; pestañas de tablero, tareas de hoy, decisores y secuencias. **Ajustes**: criterios y scoring, motor (plan automático y empresas pendientes), fuentes, mensajes y datos/conexión.

El motor busca empresas reales en fuentes públicas, comprueba sus cifras y vigila los cambios de las que ya están en el radar. Código: `argos/sources.js` (catálogo y lógica pura, con tests), `api/_lib/argos-engine.js` (orquestación sobre KV) y `harvest` / `verify` / `monitor` en `api/_lib/argos-ai.js` (OpenAI con búsqueda web).

```
 PLAN (INE) ─► COSECHA ──────────────────► VERIFICACIÓN ─────────► CLASIFICACIÓN ──► RADAR ──► VIGILANCIA
 52 provincias asociaciones y sus          ventas, empleados,       criterios         (alta     BORME + prensa
 por mercado, publicaciones, cámaras,     año de constitución,     vigentes:         auto o    desde la última
 luego sector  empresa familiar, premios,  administrador, con URL   cumple / faltan   manual)   revisión → eventos
               rankings, transmisión,      (rankings del Registro   datos / fuera               y hechos de sucesión
               prensa (+ fuentes que el    Mercantil, BORME)
               motor descubre y reutiliza)
```

**Familias de fuentes** (activables una a una en *Ajustes › Motor y fuentes*):

| Familia | Ejemplos | Qué aporta |
|---|---|---|
| Asociaciones empresariales y sus publicaciones | CEPYME y sus organizaciones territoriales y sectoriales, CEOE territoriales, asociaciones sectoriales, clústeres/AEI | Directorios de socios, juntas directivas (propietarios), memorias, boletines |
| Cámaras de Comercio | Cámara de Comercio de España, cámaras territoriales, Premios Pyme del Año | Candidatas consolidadas por provincia, programas de relevo |
| Empresa familiar | Instituto de la Empresa Familiar y asociaciones territoriales, cátedras universitarias | Propiedad familiar, generación al mando, casos de relevo |
| Premios y listados | CEPYME500, Premios CEPYME, premios de prensa regional; aniversarios (25/50 años) | Candidatas y antigüedad |
| Rankings con datos del Registro Mercantil | elEconomista Ranking de Empresas, Infoempresa, Expansión | Ventas y empleados por ejercicio: base de la verificación |
| Registro Mercantil | BORME (boe.es), libreBORME | Constitución, administradores, nombramientos, ceses: hechos de sucesión |
| Bolsas de transmisión | Reempresa, programas de cámaras y CCAA | Señal directa de venta o relevo |
| Prensa económica y regional | Entrevistas a fundadores, relevos, ventas, entradas de inversores | Propietarios, edad, señales |
| Contratación pública y subvenciones (desactivada por defecto) | Plataforma de Contratación del Sector Público, BDNS | Candidatas en sectores que trabajan con la Administración |

Las fuentes de contexto (INE DIRCE, *Retrato de la PYME*, informes de CEPYME sobre relevo generacional) no dan empresas concretas: se listan como referencia para dimensionar el mercado.

**Cómo mejora con el uso:**
- *Fuentes descubiertas*: en cada cosecha el modelo devuelve las páginas útiles que encontró (p. ej. el directorio de socios de la asociación provincial del sector). Se guardan por segmento y se consultan primero en la siguiente pasada; se pueden desactivar si no aportan.
- *Más evidencia, no duplicados*: si otra fuente vuelve a mencionar una candidata conocida, se añade como procedencia adicional (una empresa que es socia de la asociación, finalista de un premio y aparece en el ranking provincial sube en la cola de verificación). La deduplicación usa CIF y nombre normalizado (sin forma jurídica ni tildes).
- *Descartes recordados*: lo descartado no se vuelve a proponer.

**Verificación y clasificación:** cada candidata nueva se contrasta (en lotes de 6) en rankings con datos del Registro Mercantil, BORME y la web corporativa: razón social, CIF, año de constitución, ventas y empleados *con el ejercicio y la URL*, administrador, situación (activa, extinguida, concurso, absorbida) y si pertenece a un grupo. Con los criterios vigentes queda como **cumple criterios**, **faltan datos** (ningún criterio falla pero alguno no consta) o **fuera de criterios**. Si «alta automática» está activa, las que cumplen y no pertenecen a un grupo entran solas al radar con todas sus fuentes; el resto espera revisión.

**Vigilancia:** cada empresa del radar se revisa cada *N* días (30 por defecto): actos de BORME (nombramientos, ceses, cambios de administrador, apoderamientos, ampliaciones, fusiones, disolución, concurso), prensa y publicaciones de asociaciones desde la última revisión, y cuentas nuevas. Cada cambio queda como **evento con fecha y URL** en la ficha. Los hechos nuevos completan la ficha sin borrar lo que ya constaba: un cambio de administrador actualiza el administrador y el año de nombramiento, y la regla de sucesión (§3) se recalcula sola. Las cuentas de un ejercicio posterior actualizan ventas y empleados.

**Actualización automática:** el cron de días laborables (`/api/argos?action=tick`, 8:30 UTC) envía primero los emails vencidos y después ejecuta el motor con el tiempo restante de la función (300 s): verifica candidatas pendientes **o** cosecha el segmento más atrasado, y vigila hasta 2 empresas si queda margen. Todo se puede lanzar también a mano desde la sección. Si el navegador tiene una copia anterior de una empresa, al guardar se conservan los eventos y los hechos más recientes del servidor.

**Coste orientativo:** una cosecha ≈ 12 búsquedas y 8 lecturas web; una verificación de 6 empresas ≈ 16 búsquedas; una vigilancia ≈ 6 búsquedas. Con 5-10 segmentos mensuales y un radar de 200 empresas vigiladas cada 30 días, el cron trabaja todos los días laborables sin saturarse.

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
| `OPENAI_API_KEY` | Motor de búsqueda, investigación y personalización con OpenAI (modelo: `ARGOS_OPENAI_MODEL`; si no se define, el «mini» más reciente disponible en la cuenta) | Para la IA y el motor |
| `ARGOS_MODEL` | Modelo (por defecto `claude-opus-5-5`) | No |
| `HUNTER_API_KEY` | Emails publicados y verificación | Para buscar emails |
| `APOLLO_API_KEY` | Decisores por dominio | No |
| `RESEND_API_KEY` (ya existe para Telos) + `ARGOS_FROM` | Envío (`"Nombre <tu@dbcg.es>"`, dominio verificado en Resend) | Para enviar |
| `ARGOS_REPLY_TO`, `ARGOS_UNSUBSCRIBE_MAILTO` | Respuestas y cabecera `List-Unsubscribe` | Recomendado |
| `CRON_SECRET` (ya existe) | Protege el cron | Recomendado |
| Vercel KV (ya existe) | Candidatas, estado del motor, datos compartidos | Para el motor |

`vercel.json` añade la ruta `/argos`, su CSP, el cron y `maxDuration: 300` para `api/argos.js` (una investigación tarda 1-3 minutos). Sin servidor, Argos funciona en el navegador (datos en `localStorage`): importación CSV, alta manual, scoring, sucesión, plantillas, secuencias con «Abrir en correo» y pipeline.

### Dirección y acceso

Argos vive en **www.dbcg.es/argos**, como sub-página del sitio (igual que `/kairos`, `/telos` y `/telos/advisor`). Es una herramienta interna: pide el mismo usuario y contraseña que el Telos Advisor (`/api/telos-session`), aparece en el menú y el pie de la web (`index.html`), pero no en `sitemap.xml`, y se sirve con `noindex`. El nombre «DBCG» de la barra lateral y la pantalla de acceso llevan de vuelta a la web. Sin servidor (vista previa o archivo local) funciona en modo local con los datos del navegador.

### Lista de despliegue

1. **Vista previa.** Cada push a la rama genera una vista previa en Vercel; comprobar que el último despliegue está en verde (estado «Vercel» del commit en GitHub).
2. **Variables** en *Vercel › Project › Settings › Environment Variables*, para *Production* (y *Preview* si se quiere probar ahí): como mínimo `OPENAI_API_KEY`; para emails, `HUNTER_API_KEY`; para enviar, `ARGOS_FROM`, `ARGOS_REPLY_TO` y `ARGOS_UNSUBSCRIBE_MAILTO`. `TELOS_SESSION_SECRET`, `RESEND_API_KEY`, `CRON_SECRET` y Vercel KV ya existen por Telos: confirmar que siguen enlazados al proyecto. Tras cambiar variables, volver a desplegar.
3. **Producción.** Fusionar la rama en `main` (pull request). Los crons de Vercel sólo se ejecutan en el despliegue de producción.
4. **Comprobación.** Entrar en `/argos` con un usuario de Telos; en *Ajustes › Datos, conexión y envío* deben aparecer OpenAI y KV conectados. En *Motor*, pulsar «Buscar ahora» una vez (1-3 min) y ver la búsqueda de Madrid en *Actividad reciente* y sus empresas en *Empresas encontradas*.
5. **Límites del plan Hobby.** 12 funciones (Argos usa una sola, `api/argos.js`; el proyecto está en 12), crons una vez al día y funciones de hasta 300 s. El motor hace 1-2 búsquedas por día con el cron; para avanzar más rápido, la casilla «Seguir buscando mientras esta pestaña esté abierta» o un plan Pro con cron horario (cambiar `schedule` a `30 * * * 1-5`).

**Coste orientativo de IA:** cada investigación hace hasta 10 búsquedas y 8 lecturas web más dos llamadas al modelo; conviene investigar sólo Tier A/B. La API reintenta en otro modelo si el principal declina una petición (`fallbacks: "default"`).

## 6. Cumplimiento (RGPD · LSSI) — revisar con asesor legal

- **LSSI art. 21**: los emails comerciales no solicitados requieren consentimiento previo, también a direcciones corporativas. Por eso Argos prioriza LinkedIn y teléfono para el primer contacto en frío, añade siempre una línea de baja, respeta una lista de exclusión (se comprueba en el servidor antes de cada envío) y exige aprobación humana por defecto.
- **RGPD**: datos de decisores tratados por interés legítimo B2B, con la fuente registrada por cada dato; informar del origen en el primer contacto (art. 14) y atender acceso y supresión.
- **Teléfono**: consultar la Lista Robinson antes de llamar a móviles personales.
- **LinkedIn**: sin automatizar; Argos prepara el texto y abre el perfil.

## 7. Siguientes pasos sugeridos

1. Configurar `OPENAI_API_KEY` (y `HUNTER_API_KEY`), desplegar y lanzar el motor desde *Motor › Buscar ahora*; revisar a mano las empresas de las primeras provincias (Madrid, Barcelona, Valencia) para afinar fuentes y criterios.
2. Investigar a fondo los Tier A; dejar que la vigilancia mantenga el radar al día.
3. Ajustar plantillas y peso de señales tras las primeras 30-50 interacciones (tasa de respuesta por canal y servicio).
4. Posibles ampliaciones: lectura directa de los sumarios diarios del BORME (API de datos abiertos del BOE) para detectar cambios de administrador sin coste de búsqueda, ubicación de cada empresa por municipio en el mapa (requiere un nomenclátor con coordenadas, p. ej. del CNIG), universo por sector y comunidad autónoma (INE, tabla 82308), integración con calendario para agendar reuniones, y métricas de conversión por plantilla.
