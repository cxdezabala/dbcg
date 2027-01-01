import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { url } = createRequire(import.meta.url)('../../api/_lib/argos2/db.js');
test('la conexión se reconoce con prefijo y no se adivina entre varias', () => {
  const a = 'postgres://a/x', b = 'postgresql://b/x';
  assert.equal(url({}), ''); assert.equal(url({ DATABASE_URL: a, STORAGE_DATABASE_URL: b }), a); assert.equal(url({ STORAGE_DATABASE_URL: b, STORAGE_DATABASE_URL_UNPOOLED: a }), b);
  assert.equal(url({ NEON_POSTGRES_URL: a }), a); assert.equal(url({ X_DATABASE_URL: a, Y_DATABASE_URL: b }), ''); assert.equal(url({ X_DATABASE_URL: 'mysql://z' }), '');
});
