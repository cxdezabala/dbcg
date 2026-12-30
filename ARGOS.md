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
| **Atlas de mercado** | Mapa por provincia con dos capas: **Mercado (INE)**, el universo oficial de empresas de 10 a 49 asalariados (DIRCE), visible aunque el radar esté vacío; y **Mi radar** (nº empresas, Tier A, score medio, ventas, sin sucesión). Ficha de provincia con «Buscar empresas aquí», que crea el segmento en el motor. Cobertura del radar frente al universo, filtros y tabla provincial. |
| **Priorización** | Tabla ordenable con score, tier, señales y canal; selección múltiple → iniciar secuencias; exportar CSV. |
| **Ficha de empresa** | Resumen y desglose del scoring, propiedad y sucesión, debilidades, fuentes; decisores (buscar, verificar, añadir); investigación IA; secuencia paso a paso; notas. |
| **Decisores y contacto** | Clasificación de todo el universo por canal disponible: email del decisor › LinkedIn › teléfono + email genérico › sin contacto. |
| **Secuencias** | Bandeja de tareas de hoy (email, LinkedIn, llamada), secuencias activas y editor de plantillas con vista previa. |
| **Pipeline** | Kanban arrastrable de 8 etapas con KPIs de conversión. |
| **Motor de búsqueda** | Segmentos vigilados (sector × provincia), candidatas con su procedencia y verificación, vigilancia de cambios del radar, fuentes activas y fuentes descubiertas, actividad. Ver §3 bis. |
| **Criterios y scoring** | Todos los criterios y pesos editables, en vivo. |
| **Fuentes y ajustes** | Conexión al servidor, conectores, importación CSV, alta manual, remitente/firma, cumplimiento y lista de exclusión. |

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
| Candidatas por segmento sector × provincia | **Motor de búsqueda** (§3 bis): asociaciones empresariales y sus publicaciones, cámaras, empresa familiar, premios, rankings con datos del Registro Mercantil, BORME, bolsas de transmisión, prensa | Cada candidata lleva la URL donde apareció; las cifras se verifican después, también con URL |
| Propiedad, administradores, sucesión, debilidades, noticias, teléfono, email genérico | **Investigación IA** (Claude con búsqueda web): web corporativa, BORME, prensa, perfiles indexados | Cada dato lleva URL; la IA no completa huecos ni deduce emails |
| Emails nominales | **Hunter.io**: emails encontrados en webs públicas, con fuentes; verificación SMTP | Alta si «verificado» o «publicado» |
| Decisores por dominio (nombre, cargo, LinkedIn) | **Apollo.io** (opcional) | Media |
| LinkedIn | Enlaces de búsqueda; contacto **manual** | LinkedIn prohíbe el scraping y los mensajes automatizados |

**Motor de búsqueda frente a base de datos:** el motor trabaja sólo con fuentes públicas y encuentra sobre todo empresas *visibles* (asociadas, premiadas, en prensa, en rankings). Una exportación de SABI/eInforma, si algún día se contrata, completa el universo; ambas vías conviven y se deduplican por CIF y nombre.

**Por qué no un scraping del Registro Mercantil:** las cifras de ventas y empleados de todas las sociedades sólo están completas en bases que agregan las cuentas depositadas (todas de pago). Una exportación anual de SABI/eInforma con el filtro de criterios da el universo completo (unas miles de empresas) y Argos hace el resto: investigación, contactos, priorización y seguimiento.

### Universo de mercado por provincia (INE)

`argos/data/dirce.json` guarda el universo oficial del INE (Explotación estadística del DIRCE, tabla 39374 «Empresas por provincia y estrato de asalariados», y tabla 3953 «Empresas por edad y estrato de asalariados»), con datos a 1 de enero de 2026: 85.011 empresas de 10 a 19 asalariados y 50.503 de 20 a 49 en España, por provincia. A nivel nacional, el 35 % de las empresas con 10 o más asalariados tiene 20 años o más.

Es la capa «Mercado (INE)» del atlas: dice **dónde buscar** (tamaño del universo, peso sobre el tejido empresarial de cada provincia y cobertura del radar), no qué empresas concretas son. El INE publica tramos (10-19, 20-49) y no publica ventas, así que el corte 12-50 empleados y 7,5-20 M€ se aplica empresa a empresa en la verificación del motor.

Actualizar cuando el INE publique un nuevo DIRCE (una vez al año): `npm run argos:dirce` (consulta la API JSON de `servicios.ine.es`, comprueba que están las 52 provincias y reescribe el fichero; el test `argos/test/dirce.test.mjs` verifica que la suma provincial cuadra con el total nacional).

## 3 bis. Motor de búsqueda

**Plan automático (sin configurar zonas).** El motor ya no necesita que nadie defina segmentos. `SRC.autoPlan` construye el plan con el universo del INE: primero una búsqueda por cada una de las 52 provincias, de la que tiene más empresas de 10 a 49 asalariados a la que menos (Madrid, Barcelona, Valencia, Alicante, Sevilla…), y después una búsqueda por sector en las provincias con al menos `minUniversoSector` (1.000) empresas: 448 búsquedas en total. Cada búsqueda se repite cada `repetirDias` (120). En cada paso (`engine.step`, acción `engine-step`) verifica primero las candidatas pendientes y, si no hay, cosecha la siguiente búsqueda vencida. Lo que cumple los criterios entra en Prioridades ya puntuado. El cron diario hace los pasos que caben en 270 s (1-2); desde la pantalla Motor se puede encadenar búsquedas mientras la pestaña esté abierta. Los segmentos manuales siguen admitidos en `motor.segmentos`, pero la interfaz ya no los pide.

**Navegación.** Seis secciones: Prioridades (vista inicial), Mapa, Motor, Contacto (tareas, decisores, secuencias, mensajes), Pipeline y Ajustes (criterios y scoring, motor y fuentes, datos y conexión).
