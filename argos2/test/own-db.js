// Cada archivo de pruebas usa su propia base local y la crea si no existe.
module.exports = suffix => {
  const base = process.env.DATABASE_URL || '', ok = /@?(localhost|127\.0\.0\.1)[:/]/.test(base) && /\/\w*test\w*$/.test(base);
  if (ok) process.env.DATABASE_URL = base + suffix;
  return { skip: ok ? false : 'Necesita DATABASE_URL de una base local cuyo nombre contenga «test» (la prueba la borra)', async create() {
    const { Client } = require('pg'), c = new Client({ connectionString: base }); await c.connect();
    const name = (base + suffix).split('/').pop(); if (!(await c.query('select 1 from pg_database where datname=$1', [name])).rowCount) await c.query(`create database ${name}`); await c.end();
  } };
};
