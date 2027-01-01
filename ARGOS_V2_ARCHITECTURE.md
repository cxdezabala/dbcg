# Argos 2.0 — Auditoría, arquitectura y plan

Estado: **arquitectura aprobada; fases 1 a 3 desarrolladas y probadas en local con IA simulada**, pendientes de validar en staging (apartados 8 a 10).
Rama: `feature/argos-v2`. De Argos original solo cambia una línea de delegación en `api/argos.js`.

## 1. Resumen

- Argos v1 es una página React sin compilación (`argos.html`), una función de Vercel (`api/argos.js`) y Vercel KV. Funciona y sus 30 pruebas pasan.
- Su límite es de diseño: la unidad de trabajo es la **empresa filtrada por tamaño**, no la oportunidad. Además, todo el trabajo de IA ocurre dentro de una función de 300 s que se ejecuta una vez al día.
- Propuesta: conservar hosting, autenticación y proveedor de IA; sustituir motor, scoring, persistencia e interfaz.
- Tres piezas nuevas: **Postgres** (el aislamiento entre pipelines lo garantiza la base de datos), **cola de trabajos persistente** y **ejecución de OpenAI en segundo plano** (nada depende de una función larga ni del navegador).

## 2. Auditoría

### 2.1 Plataforma actual

| Aspecto | Situación comprobada |
|---|---|
| Aplicación | Sitio estático sin framework ni compilación. React 18 y Babel servidos desde `vendor/`; el JSX se compila en el navegador (Babel: 2,8 MB) |
| Servidor | 12 funciones Node en `api/`; código compartido en `api/_lib/` |
| Datos | Vercel KV (`@vercel/kv`), un documento JSON por empresa y varios documentos globales |
| Dependencias | Solo `@vercel/kv` y `openai` |
| Autenticación | Cookie firmada HMAC (`telos_session`: HttpOnly, Secure, SameSite=Strict, 8 h), usuarios en variable de entorno, scrypt, límite de intentos |
| IA | OpenAI Responses API con búsqueda web y salida estructurada |
| Tareas programadas | 3 crons diarios en `vercel.json`; el de Argos, de lunes a viernes a las 8:30 UTC |
| Despliegue | Vercel conectado a GitHub: `main` es producción, cada rama genera un Preview |
| Integración continua | No hay |

Variables de entorno que usa Argos v1: `OPENAI_API_KEY`, `ARGOS_OPENAI_MODEL`, `KV_*`, `CRON_SECRET`, `TELOS_SESSION_SECRET`, `TELOS_ADVISOR_USERS`, `RESEND_API_KEY`, `ARGOS_FROM`, `ARGOS_REPLY_TO`, `ARGOS_UNSUBSCRIBE_MAILTO`, `HUNTER_API_KEY`, `APOLLO_API_KEY`. Desde el repositorio no se puede comprobar cuáles están configuradas.

### 2.2 Por qué el motor actual rinde poco

1. **Filtra antes de entender.** Exige 20-49 empleados y 7,5-20 M€ antes de investigar. Una empresa sin cifras publicadas no entra aunque tenga una necesidad evidente.
2. **Recorre territorio, no necesidades.** El plan son 52 provincias y después provincia × sector. El descubrimiento en la web viene desactivado.
3. **Todo es síncrono.** Cada investigación ocupa 1-3 min de una función de 300 s; el cron completa una o dos al día. Para ir más rápido hay que dejar la pestaña abierta.
4. **Sin reanudación.** Si la función se corta, se pierde el trabajo ya pagado. Un error aparta a la empresa siete días.
5. **Sin control de coste real.** Hay un tope de investigaciones al día, pero no se registran tokens ni búsquedas.
6. **El scoring premia tamaño y visibilidad.** 60 de 100 puntos dependen de empleados y ventas; los otros 40, de información pública, sobre todo de sucesión.
7. **La fuente la declara el modelo.** Se guardan las URL citadas, pero no se comprueba que el buscador las consultara.

### 2.3 Fallos de fiabilidad reproducidos

| Fallo | Causa | Efecto |
|---|---|---|
| «undefined empresas revisadas, undefined eventos nuevos» en *Actividad reciente* | `RunsCard` (`argos.html`) no contempla las pasadas de tipo `investigacion` y las trata como vigilancia | Es el `undefined` visible, y afecta a la actividad más frecuente |
| Un fallo momentáneo de KV borra historial | `argos-store.js` devuelve un valor vacío si falla la lectura, y después se guarda encima | En la prueba, 300 entradas de registro quedaron en 1. El estado del motor sigue el mismo patrón |
| Entradas perdidas al escribir a la vez | Se lee, modifica y guarda el documento completo sin bloqueo | De 3 escrituras simultáneas se conservó 1 |
| Un navegador desactualizado retrocede etapas | `mergeCompany` acepta el pipeline del navegador sin comparar fechas | «Reunión» volvió a «Identificada» |

En v2 los cuatro desaparecen por diseño: transacciones, registro solo de inserción, errores explícitos y servidor como única fuente de verdad. Corregirlos en v1 requiere permiso, porque implica modificar Argos original (decisión 5).

### 2.4 Qué se reutiliza

| Componente | Decisión |
|---|---|
| Sesión (`session.js`, `telos-auth.js`, `telos-session.js`) | **Reutilizar**, añadiendo una lista propia de usuarios autorizados: hoy cualquier usuario del Advisor entra en Argos |
| Selección automática de modelo, normalización de nombres y CIF, importador `.xlsx`/`.csv` | **Reutilizar** |
| Llamadas a OpenAI (`argos-ai.js`) | **Refactorizar** en un adaptador de proveedor, prompts versionados y ejecución en segundo plano |
| Hunter / Apollo | **Refactorizar** como fuentes opcionales, desactivadas si no hay clave |
| Resend y envío automático de secuencias | **No migrar**. v2 no envía nada: prepara y registra |
| Motor, plan territorial, scoring, KV como base principal, interfaz, `localStorage` | **Sustituir** |

## 3. Límites de la plataforma

| Límite | Dato | Origen |
|---|---|---|
| Funciones | El proyecto tiene 12. Un despliegue de prueba con 13 **falló**; al retirar la función, volvió a completarse | Prueba en Preview; coincide con el tope de Hobby que ya documenta el código. No he podido leer el registro de Vercel |
| Duración | 300 s como máximo en Hobby | Documentación de Vercel |
| Cron clásico | Una vez al día en Hobby, solo en producción | Documentación de Vercel |
| Vercel Schedules (sucesor) | Cada 15 min en Hobby, con zona horaria y también en Preview | Documentación de Vercel. **Por comprobar en staging**: otra página aún indica una vez al día |
| Uso comercial | Hobby se limita a uso personal o no comercial | Fuentes secundarias que citan los términos; conviene confirmarlo con Vercel |
| Neon Postgres gratuito | 1 GB, 100 CU-h al mes, restauración a 6 h, 10 ramas | Documentación de Neon |
| Búsqueda web de OpenAI | 10 $ por cada 1.000 llamadas, más tokens | Página de precios de OpenAI |

Consecuencia: el diseño funciona en Hobby con precisión de unos 15 minutos y no cambia si se pasa a Pro.

## 4. Arquitectura propuesta

```
 Navegador  /argos-v2 ──► /api/argos-v2 ──► sesión + usuario autorizado
                                              │
                                              ▼
 Vercel Schedules ──► tick ──────────► servicios (siempre con pipeline_id)
 (cada 15 min)                                │
                                 ┌────────────┴───────────┐
                                 ▼                        ▼
                        Postgres (Neon)          Adaptador de IA ──► OpenAI
                        datos + cola             lanza en segundo plano
                                                 y recoge en otro tick
```

### 4.1 Entrada sin función nueva

`/api/argos-v2` se redirige en `vercel.json` a `api/argos.js`, que delega en `api/_lib/argos2/` cuando recibe la marca de v2. Es **una línea añadida** al principio de ese archivo, con carga diferida: un fallo en v2 no puede afectar a v1. Con Vercel Pro podría ser una función propia y no se tocaría nada de v1 (decisión 4).

### 4.2 Motor

| Función | Entrada | Resultado |
|---|---|---|
| Discovery | Un ángulo de búsqueda de la misión | Organizaciones con una señal y su fuente; nunca un listado sin motivo |
| Research + Opportunity Intelligence | Una organización | Hechos, requisitos, hipótesis, «por qué ahora», solución y dudas |
| Stakeholders | Solo si supera el umbral | Personas con rol, fuente, fecha y confianza |
| Monitoring | Cuentas con relación activa | Señales nuevas y acción recomendada |

**Cola** (`research_jobs`). Estados: `pendiente → lanzado → recogido → hecho`, o `reintento`, `fallido`, `cancelado`.

- Cada tick recoge los resultados terminados en OpenAI y lanza los siguientes, con concurrencia limitada. Ninguna función espera a la IA.
- Clave de idempotencia por ejecución, tipo y objetivo; un índice único impide duplicados.
- Reserva con `FOR UPDATE SKIP LOCKED`: dos ticks simultáneos no toman el mismo trabajo.
- Tres intentos con espera creciente. Errores de clave o saldo detienen la ejecución y se muestran.
- El presupuesto se reserva antes de lanzar y se ajusta con el consumo real devuelto por OpenAI.
- Una ejecución solo aparece como **completada** si terminaron todos sus trabajos; si no, *parcial* o *fallida*, con el motivo.

**Veracidad.** La URL de cada dato se compara con las que el buscador consultó realmente. Si no coincide, el dato no puede figurar como verificado. Los tres niveles —verificado, estimación, hipótesis— se guardan y se muestran siempre. Una persona solo es «stakeholder verificado» si nombre, cargo y organización constan en una fuente consultada.

**Contenido hostil en webs.** El modelo que lee páginas no tiene herramientas que actúen sobre Argos. Su salida se valida contra un esquema, se escribe como dato y nunca como instrucción o HTML, y las URL se limitan a http(s).

**Proveedor intercambiable.** El motor solo conoce `lanzar()`, `recoger()` y `cancelar()`. OpenAI es la primera implementación.

### 4.3 Scoring

Tres resultados separados:

- **Elegibilidad**: cada requisito se cumple, no se cumple o está por confirmar. Un dato secundario ausente no bloquea.
- **Opportunity Score**: seis dimensiones de 0 a 5 con motivo y evidencias, ponderadas según la misión (25/25/20/15/10/5 por defecto).
- **Confidence Score**: proporción de datos contrastados, diversidad de fuentes y requisitos resueltos.

Reglas contra la falsa precisión: resultados en múltiplos de 5; lo desconocido se excluye y se avisa; necesidad y momento sin prueba contrastada no pasan de 2 sobre 5; a partir de tres sitios distintos, publicar más no suma. Accesibilidad y fiabilidad las calcula el servidor, no la IA.

### 4.4 Modelo de datos

Las 20 entidades del encargo, en Postgres:

| Grupo | Tablas |
|---|---|
| Configuración | `pipelines`, `pipeline_missions`, `pipeline_mission_versions` (inmutables) |
| Motor | `research_runs`, `research_jobs`, `usage_metrics` |
| Mercado | `accounts`, `account_research`, `evidence_sources` |
| Oportunidad | `opportunities`, `opportunity_scores`, `opportunity_signals`, `stakeholders`, `stakeholder_sources`, `feedback` |
| Relación | `relationship_interactions`, `commercial_tasks`, `message_drafts`, `contact_exclusions` |
| Gobierno | `learning_recommendations`, `audit_logs` |

**Aislamiento.** Toda tabla comercial lleva `pipeline_id`, y las claves foráneas son compuestas: `(pipeline_id, account_id) → accounts(pipeline_id, id)`. La base de datos rechaza que un stakeholder de un pipeline apunte a una cuenta de otro, aunque el código tenga un error. La deduplicación usa índices únicos por pipeline. La misma empresa puede existir en dos pipelines como registros sin relación.

**Excepción propuesta: bajas de contacto.** Si una persona pide no ser contactada, bloquear solo un pipeline permitiría escribirle desde otro. Propongo una comprobación común que responda únicamente «no contactar», sin revelar el pipeline de origen. Conviene validarlo jurídicamente si Citizens / CICA Life implica otro responsable del tratamiento.

### 4.5 Migración desde v1

1. Copia completa de `argos:*` a un archivo de respaldo antes de empezar.
2. Lectura **solo de lectura** de KV; v1 conserva sus datos intactos.
3. Las empresas entran como **cuentas** del pipeline DBCG, no como oportunidades, para no llenar el Command Center de empresas antiguas. Solo se crea una oportunidad si había relación comercial activa.
4. Las investigaciones de menos de 180 días se reutilizan como punto de partida, marcadas «heredado de v1» y sin darse por contrastadas.
5. Las exclusiones de contacto se migran siempre.
6. Cada fila lleva el identificador del lote: revertir es borrar ese lote.

### 4.6 Interfaz

React compilado antes de publicar, en lugar de en el navegador: carga más ligera y una política de seguridad de contenido sin `unsafe-eval` ni `unsafe-inline` en scripts. Navegación lateral: Command Center, Oportunidades, CRM relacional, Acciones pendientes, Mis pipelines, Motor y gobernanza. Selector de pipeline siempre visible y ficha lateral. Paleta petróleo, teal, blanco y gris neutro.

**Prototipo revisado** (archivo HTML ejecutado en escritorio y móvil). Se adopta como referencia visual; su código no se reutiliza, porque guarda en `localStorage`, usa manejadores en línea incompatibles con la política de seguridad y todos sus datos son ficticios.

Se conserva: barra lateral petróleo (`#102d38`), acción teal (`#007b78`), fondo `#f4f7f8`, un color por pipeline, ficha lateral, asistente de tres pasos, nombres de navegación y tono de los textos.

| En el prototipo | En Argos 2.0 | Motivo |
|---|---|---|
| Las prioridades y acciones quedan por debajo de los pipelines y casi fuera de la primera pantalla (1440×900) | Arriba, «Qué hacer hoy» y oportunidades prioritarias; las tarjetas de pipelines, debajo | El Command Center debe responder de inmediato |
| Sin Weekly Brief | Un resumen por pipeline | Encargo, apartado 11 |
| 8 etapas; el Kanban salta a dos filas | 13 etapas en una fila desplazable; cerradas, nurturing y descartadas, plegadas | Encargo, apartado 12 |
| Un score exacto (92) y umbral 85 | Score en múltiplos de 5, junto a confianza y elegibilidad; umbral por pipeline, inicial 70 | Evitar falsa precisión |
| Ficha: hipótesis, señal, rol, nota, valoración | Se añaden por qué ahora, solución, dudas, fuentes con fecha y personas verificadas; la siguiente acción pasa arriba | Encargo, apartado 10 |
| 4 valoraciones | 6, con motivo libre | Encargo, apartado 16 |
| Asistente con 8 campos de texto | Se añaden los que faltan: requisitos, deseables, documentación, presupuesto y horario, plegados como opcionales con sugerencias | Mantenerlo por debajo de diez minutos |
| Mensaje con `[nombre]` sin rellenar | No se ofrece mensaje hasta tener una persona verificada | Evitar envíos genéricos |
| En móvil (390 px) la página se desborda a 620 px | Sin desbordamiento horizontal; se probará en cada fase | Interfaz responsive |

El contenido de ejemplo del prototipo para el pipeline C (clientes, decisores y señales) **no se carga**: el encargo pide dejarlo como borrador sin inventar criterios. Los de A y B sirven como propuesta inicial editable.

**Contact Workspace**: persona verificada → nota generada → edición → copiar y abrir perfil → «Enviada» → respuesta → siguiente mensaje y recordatorio. LinkedIn se abre como enlace; no hay scraping, bots ni envíos automáticos. La futura integración queda tras una interfaz de canal con un único canal activo, el manual. Un rechazo detiene los seguimientos y registra la exclusión.

### 4.7 Seguridad y datos personales

- Mismas credenciales que el Argos original (usuarios del Advisor). Con la variable opcional `ARGOS2_USERS` se limita a una lista de emails.
- La tarea programada exige secreto siempre y se bloquea si no está configurado.
- Validación de entradas por esquema, consultas parametrizadas y comprobación de origen en escrituras.
- A OpenAI solo se envía la misión y datos profesionales públicos. Notas y conversaciones, solo al pedir un mensaje de esa relación.
- Conservación propuesta: contactos sin relación, 12 meses; borrado a petición con registro de exclusión.
- Copias: restauración puntual de Neon más exportación semanal, porque el plan gratuito solo guarda 6 horas.

## 5. Plan por fases

Cada fase termina con pruebas, Preview y validación. Los commits son pequeños y las migraciones llevan su reversión.

| Fase | Entrega | Se acepta cuando |
|---|---|---|
| 1 Fundamentos | Base de datos, acceso, pipelines (A y B propuestos, C en borrador), asistente, Command Center, migración | Se crea y edita un pipeline; las pruebas de cruce entre pipelines fallan en la base de datos; sin sesión, 401 |
| 2 Motor | Cola, discovery, research, scoring, stakeholders, ficha, costes | Una ejecución real en staging encuentra oportunidades con fuentes que se abren; un fallo forzado se muestra como fallo |
| 3 Relaciones | CRM, historial, Contact Workspace, mensajes, siguiente acción, tareas | Una oportunidad recorre todas las etapas; notas y tareas persisten entre dispositivos |
| 4 Automatización | Programación por pipeline, vigilancia, Weekly Brief, alertas, reanudación | Una ejecución programada termina con el navegador cerrado |
| 5 Aprendizaje | Feedback, patrones, propuestas con aprobación, KPIs | Ninguna propuesta cambia una misión sin aprobación |

En la fase 5, el sistema mostrará «muestra insuficiente» en lugar de patrones hasta tener datos. El «tiempo ahorrado» será una estimación rotulada, basada en minutos por tarea que se podrán ajustar.

**Pruebas.** Unitarias (`node --test`) para reglas y cola; integración sobre Postgres real; navegador con Playwright; y las pruebas de v1 en cada fase. Las pruebas con IA simulada se identificarán como tales: solo una ejecución con clave real valida el motor.

## 6. Despliegue y rollback

- **Staging**: Preview de `feature/argos-v2` con base de datos propia, separada de producción.
- **Producción**: pull request, aprobación expresa, migraciones y fusión. Ruta `/argos-v2`.
- **Rollback**: promover el despliegue anterior en Vercel. v1 no depende de nada de v2, y las tablas de v2 pueden quedarse sin efecto.

Variable nueva (sin valor): `DATABASE_URL`; opcional, `ARGOS2_USERS`. `OPENAI_API_KEY`, `TELOS_SESSION_SECRET`, `TELOS_ADVISOR_USERS` y `CRON_SECRET` deben existir también en *Preview*.

## 7. Decisiones

Aprobadas: 1, 4 y 6. Pendientes: 2, 3 y 5.

| # | Decisión | Recomendación |
|---|---|---|
| 1 | Base de datos | Neon Postgres desde el Marketplace de Vercel. KV no puede garantizar integridad, índices ni aislamiento |
| 2 | Plan de Vercel | Pro, por tratarse de uso empresarial. Para desarrollar y validar en staging basta el actual |
| 3 | Visibilidad del repositorio | Privado antes de añadir la configuración de los pipelines |
| 4 | Entrada en `api/argos.js` | Aceptar una línea de delegación mientras se siga en Hobby |
| 5 | Fallos de v1 | Corregirlos en una rama aparte, sin mezclarlos con v2 |
| 6 | Bajas de contacto | Comprobación común a todos los pipelines |

## 8. Fase 1: qué hay y cómo se instala

### Qué funciona

| Parte | Archivos |
|---|---|
| Reglas de negocio (scoring, misión, siguiente acción) | `argos2/core.js` |
| API, servicios, IA, migraciones, importación desde v1 | `api/_lib/argos2/` |
| Interfaz | `argos2/app.jsx` → `argos2/app.js` (compilado), `argos2/styles.css`, `argos-v2.html` |

Pipelines sin límite de número, asistente de tres pasos con y sin IA, misiones versionadas con aprobación, exportar e importar configuraciones, Command Center, bajas de contacto, registro de actividad e importación reversible desde v1.

**Todavía no**: ejecución programada (fase 4); aprendizaje (fase 5). La interfaz lo indica en cada pantalla.

### Instalación en staging

1. Vercel → *Storage* → *Create Database* → *Neon*. Conectarla al proyecto **solo para Preview**; producción tendrá la suya. Crea `DATABASE_URL`.
2. *Settings → Environment Variables*, entorno *Preview*: comprobar que existen `TELOS_SESSION_SECRET`, `TELOS_ADVISOR_USERS`, `OPENAI_API_KEY` y, para importar de v1, las variables `KV_*`.
3. Volver a desplegar la rama **después** de conectar Neon: una versión ya publicada no recibe las variables nuevas. Abrir `/argos-v2` en la URL del Preview (Vercel pide antes su propio inicio de sesión). Si falta algo, la pantalla de preparación indica qué conexión no se encuentra.
4. Entrar y pulsar **Preparar base de datos**.
5. **Importar configuración** con el archivo de los pipelines iniciales, que se entrega aparte porque el repositorio es público.

### Desarrollo y pruebas

```bash
npm run build:argos2
```

```bash
DATABASE_URL=postgres://localhost/argos_test npm run test:argos2
```

```bash
DATABASE_URL=postgres://localhost/argos_test npm run test:argos2:e2e
```

Las dos últimas **borran** la base indicada y solo aceptan una local cuyo nombre contenga `test`. Las del motor y las del CRM crean junto a ella sus propias bases (`argos_test_motor`, `argos_test_crm`). En ellas la IA y KV son simulados. Sin `DATABASE_URL`, las pruebas de integración se omiten.

### Deshacer

- **Aplicación**: promover el despliegue anterior en Vercel. Las tablas viven en el esquema `argos2` y nada más las usa.
- **Importación desde v1**: *Deshacer importación* en el pipeline. KV nunca se modifica.
- **Base de datos**: `node scripts/argos2-db.js revertir --confirmar` elimina las tablas y sus datos; antes, crear una rama de Neon como copia.

## 9. Fase 2: motor de investigación

Código en `api/_lib/argos2/engine.js` (cola y resultados), `ai.js` (proveedor) y `prompts.js` (instrucciones versionadas).

**Recorrido.** *Buscar oportunidades* lanza hasta 4 ángulos de búsqueda, investiga 1,5 veces el objetivo de la misión y busca decisores solo en las relevantes. También se puede investigar una organización concreta desde *Base de cuentas* o su ficha.

**Quién hace avanzar la cola.** En esta fase, el navegador: llama a `engine-tick` cada pocos segundos mientras Argos está abierto. OpenAI trabaja por su cuenta en segundo plano; si se cierra la ventana, la ejecución continúa al volver. La ejecución con el navegador cerrado es de la fase 4 y llamará a la misma función.

**Cuándo algo falla**

| Situación | Qué ocurre |
|---|---|
| Error temporal, respuesta incompleta o caducada en OpenAI | Hasta 3 intentos; después, trabajo fallido |
| Clave rechazada o sin saldo | Se detiene la ejecución y se muestra el motivo |
| La IA contesta sin consultar internet | Cuenta como fallo, no como «sin resultados» |
| OpenAI no devuelve las fuentes consultadas | Nada se marca como verificado |
| Presupuesto mensual insuficiente | No se lanza lo que no cabe; la ejecución queda *incompleta* |

**Qué se envía a OpenAI**: la oferta, la misión, los datos públicos de la organización investigada y los nombres que ya encontró el motor en ese pipeline. No se envían notas, documentos, ni la cartera importada, salvo la organización que pidas investigar. El modo en segundo plano obliga a guardar la respuesta en OpenAI; Argos la borra tras recogerla. Las canceladas o caducadas quedan sujetas al plazo de conservación de OpenAI.

**Confianza.** Con pruebas de un solo sitio web no pasa de 65 sobre 100.

**Por comprobar en staging con la clave real**: que el modo en segundo plano devuelva las fuentes (hay un [aviso de fallo](https://github.com/openai/openai-node/issues/1676)), la calidad de lo encontrado, el tiempo y el coste.

**Base de datos.** Añade la migración `002_motor`. Si la fase 1 ya estaba preparada, Argos pedirá pulsar otra vez *Preparar base de datos*; no se pierde nada.

## 10. Fase 3: relaciones y contacto

Código en `api/_lib/argos2/relations.js`. Añade la migración `003_relaciones`.

- **CRM**: tablero con las 13 etapas (arrastrar o selector) y tabla; buscar, añadir organizaciones a mano, seguimiento y valor estimado. Perder o descartar exige un motivo.
- **Historial**: notas, llamadas, emails, reuniones, mensajes y cambios de etapa. Las notas internas y los cambios de etapa no cuentan como contacto.
- **Contactar**: Argos prepara el texto; la persona lo copia, lo envía fuera y lo registra. No existe ningún canal de envío en el código.

| Hecho registrado | Etapa |
|---|---|
| Mensaje enviado, antes de cualquier contacto | En aproximación |
| Invitación aceptada | Contacto establecido |
| Respuesta recibida | En conversación |

Nunca retrocede. Reunión, propuesta y cierre los decide siempre el usuario.

**Controles de los mensajes.** Solo se preparan para personas con el cargo comprobado y que no hayan pedido la baja; lo comprueba el servidor en cada paso. La IA recibe nombre, cargo, organización, hechos verificados, los mensajes cruzados con esa persona y las indicaciones escritas; nunca las notas internas ni la documentación. Se avisa de asuntos delicados, tono publicitario, huecos sin rellenar y exceso de longitud, sin bloquear: decide el usuario.

**Bajas.** «No contactar» descarta borradores, retira el seguimiento y excluye el email y el perfil en todos los pipelines. Si no consta ninguno de los dos, la baja solo es reconocible en esa organización, y Argos lo advierte.

## Fuentes

- Vercel: [cron](https://vercel.com/docs/cron-jobs/usage-and-pricing) · [Schedules](https://vercel.com/docs/schedules/configuration) · [migración de cron a Schedules](https://vercel.com/changelog/vercel-cron-jobs-will-migrate-to-schedules) · [duración de funciones](https://vercel.com/docs/functions/configuring-functions/duration)
- OpenAI: [segundo plano](https://developers.openai.com/api/docs/guides/background) · [precios](https://platform.openai.com/docs/pricing/)
- Neon: [planes](https://neon.com/docs/introduction/plans)
