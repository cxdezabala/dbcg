import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const C = createRequire(import.meta.url)('../core.js');
const ev = (dimension, url, tipo = 'verificado') => ({ dimension, url, tipo });
const dims = n => ({ encaje: { nivel: n }, necesidad: { nivel: n }, momento: { nivel: n }, potencial: { nivel: null } });

test('los pesos iniciales son los del encargo y suman 100', () => {
  assert.deepEqual(C.DEFAULT_WEIGHTS, { encaje: 25, necesidad: 25, momento: 20, accesibilidad: 15, potencial: 10, fiabilidad: 5 });
});
test('necesidad y momento sin prueba contrastada quedan limitados', () => {
  const con = C.opportunityScore({ dims: dims(5), evidencias: [ev('necesidad', 'https://a.es/1'), ev('momento', 'https://b.es/1')] });
  const sin = C.opportunityScore({ dims: dims(5), evidencias: [ev('necesidad', 'https://a.es/1', 'hipotesis')] });
  assert.ok(con.valor > sin.valor); assert.equal(sin.items.find(i => i.id === 'necesidad').nivel, 2);
});
test('publicar más páginas del mismo tipo no aumenta el resultado', () => {
  const mk = n => C.opportunityScore({ dims: dims(3), evidencias: Array.from({ length: n }, (_, i) => ev('necesidad', `https://s${i}.es/x`)) });
  assert.equal(mk(3).valor, mk(40).valor); assert.equal(mk(3).confianza.valor, mk(40).confianza.valor);
});
test('lo desconocido se excluye y se declara; sin análisis no hay puntuación', () => {
  const s = C.opportunityScore({ dims: dims(4), evidencias: [ev('necesidad', 'https://a.es'), ev('momento', 'https://a.es')] });
  assert.ok(s.pendientes.includes('Potencial económico') && s.pendientes.includes('Accesibilidad a decisores')); assert.equal(s.valor % 5, 0);
  assert.equal(C.opportunityScore({ dims: {}, evidencias: [] }).valor, null);
});
test('un requisito por confirmar no bloquea; uno incumplido sí', () => {
  const crit = C.criteriaOf({ elegibilidad: ['A', 'B'] });
  assert.equal(C.eligibility(crit, [{ id: 'req1', estado: 'cumple' }]).estado, 'por_confirmar');
  assert.equal(C.eligibility(crit, [{ id: 'req1', estado: 'no_cumple' }]).estado, 'no_elegible');
});
test('una URL que el buscador no consultó no puede sostener un dato verificado', () => {
  const [a, b] = C.traceEvidence([{ url: 'https://www.x.es/n/?utm_source=openai', tipo: 'verificado' }, { url: 'https://x.es/otra', tipo: 'verificado' }], ['https://x.es/n']);
  assert.equal(a.tipo, 'verificado'); assert.equal(b.tipo, 'estimacion'); assert.equal(b.traza, 'dominio');
  assert.equal(C.safeUrl('javascript:alert(1)'), '');
});
test('la deduplicación ignora forma jurídica y no usa dominios compartidos', () => {
  assert.equal(C.normName('Áridos Pérez, S.L.U.'), C.normName('aridos perez sl'));
  assert.deepEqual(C.orgKeys({ nombre: 'Uno', web: 'https://es.linkedin.com/company/uno' }), ['n:uno']);
});
test('misión sin IA: solo contiene lo escrito y un pipeline vacío no se puede aprobar', () => {
  const m = C.missionFromBrief({ clienteIdeal: 'Fabricantes', mercados: 'Portugal, Francia', senales: 'Nueva planta; Nuevo CEO', stakeholders: 'CEO, COO' });
  assert.deepEqual(m.icp.geografias, ['Portugal', 'Francia']); assert.deepEqual(C.missionProblems(m), []);
  assert.deepEqual(m.stakeholders[0].cargos, ['CEO', 'COO']); assert.equal(m.exclusion.length, 0);
  assert.ok(C.missionProblems(C.missionFromBrief({})).length >= 4);
});
test('normalizeMission acota valores hostiles o absurdos', () => {
  const m = C.normalizeMission({ scoring: { encaje: 'x', necesidad: 9999 }, cadencia: { frecuencia: 'cada segundo', oportunidadesPorCiclo: 1e9, hora: 99 }, elegibilidad: 'texto', stakeholders: [{ rol: 'admin', cargos: ['CEO'] }] });
  assert.equal(m.scoring.encaje, 25); assert.equal(m.scoring.necesidad, 100); assert.equal(m.cadencia.frecuencia, 'semanal'); assert.equal(m.cadencia.oportunidadesPorCiclo, 20); assert.equal(m.cadencia.hora, 23);
  assert.deepEqual(m.elegibilidad, []); assert.equal(m.stakeholders[0].rol, 'influenciador');
});
test('siguiente acción: lo cerrado no pide nada y un seguimiento vencido es urgente', () => {
  assert.equal(C.nextAction({ etapa: 'ganada' }), null);
  assert.equal(C.nextAction({ etapa: 'conversacion', seguimiento: '2020-01-02' }).urgencia, 3);
});
test('los mensajes con asuntos delicados o huecos se avisan', () => {
  assert.ok(C.reviewMessage('invitacion', 'Hola [nombre], he visto la sucesión de su empresa').length === 2);
  assert.deepEqual(C.reviewMessage('invitacion', 'Hola Ana, he leído sobre la nueva planta. Un saludo.'), []);
});
test('los avisos reconocen palabras con tilde', () => {
  for (const t of ['tras su jubilación', 'la sucesión', 'por insolvencia', 'sus deudas']) assert.equal(C.reviewMessage('valor', t).length, 1, t);
  for (const t of ['somos líder del sector', 'una revolución']) assert.equal(C.reviewMessage('valor', t).length, 1, t);
  for (const t of ['una propuesta de calidad', 'la novedad de noviembre', 'Hola Ana, ¿conectamos?']) assert.equal(C.reviewMessage('valor', t).length, 0, t);
});
test('un hecho registrado nunca hace retroceder la etapa', () => {
  const order = C.STAGE_IDS.slice(0, 9);
  for (const s of order) for (const e of ['enviado', 'conexion', 'respuesta']) assert.ok(order.indexOf(C.stageAfter(s, e)) >= order.indexOf(s), s + e);
});
