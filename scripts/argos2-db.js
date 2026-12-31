// Base de datos de Argos 2.0 desde la terminal (requiere DATABASE_URL):
//   node scripts/argos2-db.js estado | migrar | revertir --confirmar
const db = require('../api/_lib/argos2/db');
(async () => {
  const cmd = process.argv[2];
  if (cmd === 'estado') console.log('Pendientes:', (await db.pending()).join(', ') || 'ninguna');
  else if (cmd === 'migrar') console.log('Aplicadas:', (await db.migrate()).join(', ') || 'ninguna');
  else if (cmd === 'revertir') {
    if (process.argv[3] !== '--confirmar') throw new Error('Revertir borra las tablas y sus datos. Haz una copia y repite con --confirmar.');
    console.log('Revertida:', (await db.rollback()) || 'ninguna');
  } else console.log('Uso: node scripts/argos2-db.js estado | migrar | revertir --confirmar');
})().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => db.close());
