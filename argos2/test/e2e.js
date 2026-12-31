// Recorrido en navegador real sobre Postgres local. IA y KV simulados.
//   DATABASE_URL=postgres://…localhost…test node argos2/test/e2e.js [carpeta de capturas]
if (!/(localhost|127\.0\.0\.1)[:/].*test/.test(process.env.DATABASE_URL || '')) { console.error('Necesita una DATABASE_URL local de prueba (se borra)'); process.exit(1); }
Object.assign(process.env, { TELOS_SESSION_SECRET: 's', TELOS_ADVISOR_USERS: 'yo@prueba.es:plain:clave,otro@prueba.es:plain:clave', ARGOS2_USERS: 'yo@prueba.es', KV_REST_API_URL: 'http://127.0.0.1:9' });
delete process.env.OPENAI_API_KEY;
const assert = require('assert/strict'), { chromium } = require('playwright'), dir = process.argv[2];
const db = require('../../api/_lib/argos2/db'), ai = require('../../api/_lib/argos2/ai'), v1 = require('../../api/_lib/argos2/v1-import'), core = require('../core.js');
(async () => {
  await db.migrate().catch(() => {}); while (await db.rollback().catch(() => null));
  const now = new Date().toISOString(), companies = Object.fromEntries(Array.from({ length: 130 }, (_, i) => ['c' + i, { id: 'c' + i, name: 'Empresa de prueba ' + i, web: `prueba${i}.es`, ventas: 9e6, empleados: 33, ...(i < 3 ? { pipeline: { stage: ['contactada', 'reunion', 'propuesta'][i] } } : {}) }]));
  const read = async k => ({ 'argos:companies': companies, 'argos:suppressed': ['baja@prueba.es'] })[k] ?? null; v1.useKv({ hgetall: read, get: read });
  const srv = await require('../../scripts/argos2-dev.js').start(0), base = `http://localhost:${srv.address().port}`;
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }), p = await c.newPage(), errs = [];
  p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/40[0-9]|50[0-9]/.test(m.text()) && errs.push(m.text())); p.on('dialog', d => d.accept());
  const shot = n => dir && p.screenshot({ path: `${dir}/${n}.png` }), btn = (n, o) => p.getByRole('button', { name: n, ...o }), see = t => p.getByText(t).first().waitFor();
  const noOverflow = async n => { const w = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); assert.ok(w[0] <= w[1], `${n}: desborda ${w}`); };
  try {
    // Acceso
    await p.goto(base + '/argos-v2'); await p.getByLabel('Email').fill('otro@prueba.es'); await p.getByLabel('Contraseña').fill('clave'); await btn('Entrar').click();
    await see('no tiene acceso a Argos 2.0'); await btn('Entrar con otro usuario').click();
    await p.getByLabel('Email').fill('yo@prueba.es'); await p.getByLabel('Contraseña').fill('mala'); await btn('Entrar').click(); await see('Credenciales no válidas');
    await p.getByLabel('Contraseña').fill('clave'); await btn('Entrar').click();
    await btn('Preparar base de datos').click(); await see('Empieza por tu primera iniciativa'); await shot('1-inicio-vacio');
    // Crear y configurar sin IA
    await btn('Crear pipeline').last().click(); await p.getByLabel('¿Cómo se llama').fill('Iniciativa Uno'); await btn('Continuar').click();
    await see('La ayuda de IA no está conectada'); await p.getByLabel('Producto o servicio').fill('Formación'); await p.getByLabel('Propuesta de valor').fill('Mejores mandos'); await p.getByLabel('Problemas que').fill('rotación, retrasos'); await p.getByLabel('Cliente ideal').fill('Fabricantes medianos'); await p.getByLabel('Mercados').fill('España, Portugal'); await shot('2-asistente');
    await btn('Continuar').click(); await p.getByLabel('Con quién').fill('CEO, COO'); await p.getByLabel('Qué indica').fill('Nueva planta, Nuevo director'); await btn('Continuar').click();
    await btn('Usar solo mis respuestas').click(); await see('Misión v1'); assert.equal(await p.getByLabel('Mercados').inputValue(), 'España\nPortugal'); await shot('3-mision');
    await p.getByLabel('Requisitos obligatorios').fill('Sede en la península\n'); await p.keyboard.press('End'); await btn('Aprobar misión').click(); await see('Misión aprobada'); await see('v2 · vigente'); await see('Sede en la península'); await shot('4-pipeline');
    // Persistencia en otro navegador
    const c2 = await b.newContext({ storageState: await c.storageState() }), p2 = await c2.newPage(); await p2.goto(p.url()); await p2.getByText('v2 · vigente').waitFor(); assert.equal(await p2.evaluate(() => localStorage.length), 0); await c2.close();
    // IA simulada: sugerencias y misión con supuestos
    const m = { ...core.missionFromBrief({ clienteIdeal: 'Fabricantes', mercados: 'España', senales: 'Planta', stakeholders: 'CEO' }), supuestos: ['Supuesto de prueba <img src=x onerror=alert(1)>'] };
    ai.use({ configured: () => true, structured: async a => ({ usage: { input: 5, output: 5 }, model: 'simulado', data: a.schema.properties.sugerencias ? { sugerencias: [{ campo: 'senales', texto: 'Sugerida', porque: 'Motivo' }], ambiguedades: [], preguntas: ['¿Qué tamaño?'] } : m }) });
    await p.reload(); await btn('Crear pipeline').first().click(); await p.getByLabel('¿Cómo se llama').fill('Iniciativa Dos'); await btn('Continuar').click();
    for (const l of ['Producto o servicio', 'Propuesta de valor', 'Problemas que', 'Cliente ideal', 'Mercados']) await p.getByLabel(l).fill('Texto');
    await btn('Continuar').click(); await btn('Ayúdame').click(); await see('¿Qué tamaño?'); await btn('Usar', { exact: true }).click(); assert.equal(await p.getByLabel('Qué indica').inputValue(), 'Sugerida'); await shot('5-sugerencias');
    await btn('Continuar').click(); await btn('Preparar con IA').click(); await see('Al aprobar, lo confirmas'); assert.equal(await p.locator('img').count(), 0); await btn('Guardar y salir').click(); await see('espera tu aprobación');
    // Importación, aislamiento y reversión
    await p.locator('aside').getByRole('button', { name: 'Iniciativa Uno' }).click(); await btn('Traer empresas').click(); await see('Con relación activa'); assert.ok(await btn(/Importar 130/).isDisabled());
    const [dl] = await Promise.all([p.waitForEvent('download'), btn('Descargar copia').click()]); const copy = JSON.parse(require('fs').readFileSync(await dl.path(), 'utf8')); assert.equal(copy.empresas.length, 130); assert.deepEqual(copy.bajas, ['baja@prueba.es']);
    await btn(/Importar 130/).click(); await see('Importadas 130 cuentas y 3 relaciones'); await shot('6-importacion'); await btn('Cerrar', { exact: true }).click();
    await btn('CRM relacional').click(); await see('Empresa de prueba 1'); await noOverflow('CRM'); await shot('7-crm'); await p.getByLabel('Pipeline', { exact: true }).selectOption({ label: 'Iniciativa Dos' }); await p.waitForTimeout(400); assert.equal(await p.getByText('Empresa de prueba').count(), 0);
    await btn('Command Center').click(); await see('Qué hacer hoy'); await shot('8-command-center'); await noOverflow('inicio');
    await btn('Motor y gobernanza').click(); await see('baja@prueba.es'); assert.ok(!/undefined|NaN|\[object/.test(await p.locator('body').innerText())); await shot('9-gobernanza');
    // Motor (IA simulada): investigar, ver la ficha y decidir
    const SRC = 'https://prensa.es/planta', L = n => ({ nivel: n, motivo: 'Motivo' }), pr = require('../../api/_lib/argos2/prompts'), refs = {}; let fallo = false, seq = 0;
    ai.use({ configured: () => true, launch: async a => { refs[++seq] = Object.keys(pr).find(k => pr[k].schema === a.schema); return { ref: String(seq) }; }, cancel: async () => {}, remove: async () => {},
      collect: async r => fallo ? { state: 'error', fatal: true, error: 'La cuenta de OpenAI no tiene saldo', searches: 0, usage: { input: 0, output: 0 }, consulted: [] } : { state: 'hecho', searches: 4, usage: { input: 900, output: 100 }, consulted: [SRC], model: 'simulado', data: {
        discovery: { organizaciones: ['Metales Norte', 'Aceros Sur'].map((nombre, i) => ({ nombre, web: `metal${i}.es`, pais: 'España', ubicacion: 'Bilbao', sector: 'Metal', encaje: 4, motivo: 'm', senal: { hecho: 'Abre una planta nueva', fecha: '2026-11', url: SRC } })) },
        research: { identificada: true, organizacion: { web: '', pais: '', ubicacion: '', sector: '', empleados: { valor: 120, url: SRC }, ventasEur: { valor: null, url: '' } }, evidencias: ['encaje', 'necesidad', 'momento'].map(d => ({ dato: 'Hecho sobre ' + d + ' <b>x</b>', tipo: 'verificado', dimension: d, url: SRC, titulo: 'Prensa', fecha: '2026-11' })).concat({ dato: 'Dato con enlace raro', tipo: 'estimacion', dimension: 'general', url: 'javascript:alert(1)', titulo: '', fecha: '' }),
          criterios: [{ id: 'req1', estado: 'cumple', motivo: 'Tiene sede en Bilbao', url: SRC }], dimensiones: { encaje: L(5), necesidad: L(4), momento: L(4), potencial: L(null) }, hipotesisNecesidad: 'Necesitará mandos formados', porQueAhora: 'Abre planta en noviembre', solucion: 'Programa para mandos', dudas: ['Confirmar presupuesto'] },
        stakeholders: { personas: [{ nombre: 'Ana Ruiz', cargo: 'CEO', rol: 'comprador_economico', vigente: 'si', fuenteUrl: SRC, queDiceLaFuente: 'x', perfilUrl: '' }] } }[refs[r]] } });
    const fast = setInterval(() => db.tx(q => q("update argos2.research_jobs set locked_until=null, run_after=now() where status in ('lanzado','reintento') and provider_ref is not null")).catch(() => {}), 300);
    await p.locator('aside').getByRole('button', { name: 'Iniciativa Uno' }).click(); await btn('Buscar oportunidades').click(); await see('Buscar organizaciones con señales'); await shot('11-progreso');
    await p.getByText('Última: completada').waitFor({ timeout: 60000 }); await btn('Command Center').click(); await see('Oportunidades prioritarias'); await btn('Metales Norte').first().click();
    await see('Cargo verificado'); await see('Cumple los requisitos'); assert.equal(await p.locator('.drawer b', { hasText: /^x$/ }).count(), 0); assert.equal(await p.locator('a[href^="javascript"]').count(), 0); await shot('12-ficha'); await p.locator('.drawer').getByText('Pruebas', { exact: true }).scrollIntoViewIfNeeded(); await shot('13-ficha-pruebas');
    await btn('Merece la pena', { exact: true }).click(); await p.locator('.drawer').getByText('Stakeholders identificados').waitFor(); await btn('Descartar').click(); await p.getByLabel('¿Por qué la descartas?').fill('Ya es cliente'); await btn('Confirmar descarte').click(); await btn('Recuperar').waitFor(); await btn('Cerrar', { exact: true }).click();
    await p.locator('aside').getByRole('button', { name: 'Oportunidades' }).click(); await p.getByLabel('Pipeline', { exact: true }).selectOption({ label: 'Iniciativa Uno' }); await p.getByLabel('Ver cerradas').check(); await see('Ya es cliente'); await shot('14-oportunidades');
    // Un fallo se muestra como fallo
    fallo = true; await p.locator('aside').getByRole('button', { name: 'Iniciativa Uno' }).click(); await btn('Buscar oportunidades').click(); await p.getByText('Última: fallida').waitFor({ timeout: 40000 }); await p.getByText('Última: fallida').click(); await see('La cuenta de OpenAI no tiene saldo'); await btn('Motor y gobernanza').click(); await see('Consumo de este mes'); await see('24 de 300 búsquedas (0,24 $)'); assert.ok(!/undefined|NaN|\[object/.test(await p.locator('body').innerText())); await shot('15-consumo'); clearInterval(fast);
    // Móvil
    await p.setViewportSize({ width: 390, height: 844 }); for (const v of ['inicio', 'oportunidades', 'crm', 'acciones', 'motor', 'nuevo']) { await p.goto(base + '/argos-v2#/' + v); await p.waitForTimeout(250); await noOverflow('móvil ' + v); } await p.goto(base + '/argos-v2#/inicio'); await p.waitForTimeout(200); await shot('10-movil');
    const id = (await db.tx(q => q("select id from argos2.pipelines where name='Iniciativa Uno'")))[0].id; for (const v of ['pipeline', 'configurar']) { await p.goto(`${base}/argos-v2#/${v}/${id}`); await p.waitForTimeout(400); await noOverflow('móvil ' + v); }
    await p.goto(base + '/argos-v2#/inicio'); await btn('Aceros Sur').first().click(); await see('Cargo verificado'); await noOverflow('móvil ficha'); await shot('16-ficha-movil');
    // Argos original se sigue sirviendo
    const v = await p.request.get(base + '/api/argos?action=data'); assert.equal(v.status(), 200); const o = await c.newPage(); await o.goto(base + '/argos'); await o.getByText('Explorar').first().waitFor({ timeout: 15000 });
    assert.deepEqual(errs, []); console.log('Recorrido completo correcto');
  } catch (e) { await shot('error'); console.error(e.message.slice(0, 1200), errs); process.exitCode = 1; }
  await b.close(); process.exit(process.exitCode || 0);
})();
