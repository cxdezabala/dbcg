// Persistencia de Argos en Vercel KV. Mismo patrón defensivo que el resto de
// api/_lib: sin KV configurado no persiste, pero nunca tumba la ruta.
//   argos:companies    hash  id -> empresa (importadas / descubiertas / investigadas)
//   argos:enrollments  hash  companyId -> inscripción en secuencia
//   argos:settings     json  scoring, plantillas, remitente
//   argos:suppressed   json  emails que pidieron no ser contactados
//   argos:log          json  últimos 500 eventos (envíos, investigaciones)
//   argos:candidates   hash  id -> candidata del motor de búsqueda (con origen y verificación)
//   argos:engine       json  estado del motor: última pasada por segmento,
//                            fuentes descubiertas, historial de pasadas

let kvClient;
function kv() {
  if (kvClient !== undefined) return kvClient;
  try { kvClient = require('@vercel/kv').kv; } catch (err) { console.error('[argos] @vercel/kv no disponible', err); kvClient = null; }
  return kvClient;
}

const K = {
  companies: 'argos:companies',
  enrollments: 'argos:enrollments',
  settings: 'argos:settings',
  suppressed: 'argos:suppressed',
  log: 'argos:log',
  candidates: 'argos:candidates',
  engine: 'argos:engine'
};

function available() { return !!(kv() && (process.env.KV_REST_API_URL || process.env.KV_URL)); }

async function safe(fn, fallback) {
  const c = kv();
  if (!c) return fallback;
  try { return await fn(c); } catch (err) { console.error('[argos] KV', err); return fallback; }
}

async function hashAll(key) {
  const h = await safe(c => c.hgetall(key), null);
  if (!h) return [];
  return Object.values(h).map(v => (typeof v === 'string' ? JSON.parse(v) : v));
}

async function hashPut(key, items, idField) {
  if (!items.length) return;
  const obj = {};
  items.forEach(it => { obj[it[idField]] = JSON.stringify(it); });
  await safe(c => c.hset(key, obj));
}

async function hashDel(key, ids) {
  if (!ids.length) return;
  await safe(c => c.hdel(key, ...ids));
}

const getJson = (key, fb) => safe(async c => (await c.get(key)) ?? fb, fb);
const setJson = (key, val) => safe(c => c.set(key, val));

module.exports = {
  available,
  listCompanies: () => hashAll(K.companies),
  putCompanies: items => hashPut(K.companies, items, 'id'),
  deleteCompanies: ids => hashDel(K.companies, ids),
  listEnrollments: () => hashAll(K.enrollments),
  putEnrollments: items => hashPut(K.enrollments, items, 'companyId'),
  deleteEnrollments: ids => hashDel(K.enrollments, ids),
  getSettings: () => getJson(K.settings, null),
  setSettings: s => setJson(K.settings, s),
  getSuppressed: () => getJson(K.suppressed, []),
  setSuppressed: list => setJson(K.suppressed, list),
  getLog: () => getJson(K.log, []),
  listCandidates: () => hashAll(K.candidates),
  putCandidates: items => hashPut(K.candidates, items, 'id'),
  deleteCandidates: ids => hashDel(K.candidates, ids),
  getEngine: () => getJson(K.engine, { segmentos: {}, fuentesDescubiertas: [], pasadas: [] }),
  setEngine: e => setJson(K.engine, e),
  async appendLog(entry) {
    const log = await getJson(K.log, []);
    log.unshift({ at: new Date().toISOString(), ...entry });
    await setJson(K.log, log.slice(0, 500));
  }
};
