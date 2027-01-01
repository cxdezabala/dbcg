// Acceso a Postgres. A diferencia de argos-store.js (v1), los errores nunca se
// convierten en «sin datos»: se propagan, para no guardar un vacío encima.
const MIGRATIONS = require('./migrations');
const SCHEMA = 'argos2';

// Al conectar Neon, Vercel puede anteponer un prefijo (STORAGE_DATABASE_URL…). Se acepta
// si solo hay una base posible; con varias distintas no se adivina: hay que definir DATABASE_URL.
function url(env = process.env) {
  if (env.DATABASE_URL || env.POSTGRES_URL) return env.DATABASE_URL || env.POSTGRES_URL;
  for (const end of [/_DATABASE_URL$/, /_POSTGRES_URL$/]) { const found = new Set(Object.keys(env).filter(k => end.test(k) && /^postgres(ql)?:\/\//.test(env[k] || '')).map(k => env[k])); if (found.size === 1) return [...found][0]; if (found.size) return ''; }
  return '';
}
const configured = () => !!url();
let pool;
function getPool() {
  if (!configured()) throw Object.assign(new Error('Falta conectar la base de datos (DATABASE_URL)'), { status: 503 });
  if (!pool) {
    const { Pool } = require('pg');
    pool = new Pool({ connectionString: url(), max: 3, idleTimeoutMillis: 10000, connectionTimeoutMillis: 10000 });
    pool.on('error', e => console.error('[argos2] conexión', e.message));
  }
  return pool;
}
// Todo se ejecuta en una transacción con el esquema fijado dentro de ella
// (compatible con el pooler de Neon, que no conserva ajustes entre transacciones).
async function tx(fn) {
  const c = await getPool().connect();
  let broken;
  try {
    await c.query('begin'); await c.query(`set local search_path to ${SCHEMA}`);
    const q = async (sql, params) => (await c.query(sql, params)).rows;
    const r = await fn(q);
    await c.query('commit'); return r;
  } catch (e) { await c.query('rollback').catch(x => { broken = x; }); throw e; } finally { c.release(broken); }
}

async function applied(q) {
  const [r] = await q(`select to_regclass('${SCHEMA}.schema_migrations') as t`);
  return r.t ? (await q('select id from schema_migrations order by id')).map(x => x.id) : [];
}
const pending = async () => { const done = await tx(applied); return MIGRATIONS.filter(m => !done.includes(m.id)).map(m => m.id); };
function migrate() {
  return tx(async q => {
    await q("select pg_advisory_xact_lock(hashtext('argos2_migrate'))");
    await q(`create schema if not exists ${SCHEMA}`);
    await q('create table if not exists schema_migrations (id text primary key, applied_at timestamptz not null default now())');
    const done = await applied(q), out = [];
    for (const m of MIGRATIONS) if (!done.includes(m.id)) { await q(m.up); await q('insert into schema_migrations (id) values ($1)', [m.id]); out.push(m.id); }
    return out;
  });
}
// Revierte la última migración. Solo desde scripts/argos2-db.js, nunca desde la web.
function rollback() {
  return tx(async q => {
    const last = (await applied(q)).pop(); if (!last) return null;
    await q(MIGRATIONS.find(m => m.id === last).down); await q('delete from schema_migrations where id=$1', [last]); return last;
  });
}
const close = async () => { if (pool) { const p = pool; pool = null; await p.end(); } };
module.exports = { url, configured, tx, pending, migrate, rollback, close };
