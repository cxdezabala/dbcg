// Actualiza argos/data/dirce.json con el universo oficial de empresas por
// provincia y estrato de asalariados (INE, DIRCE, tabla 39374) y la
// antigüedad nacional por estrato (tabla 3953). Uso: npm run argos:dirce
// El INE publica el DIRCE una vez al año (datos a 1 de enero).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const API = 'https://servicios.ine.es/wstempus/js/ES/DATOS_TABLA/';
const geo = JSON.parse(readFileSync(path.join(dir, '../data/provinces.json'), 'utf8'));

const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
// Nombres del INE que no coinciden con los del mapa.
const ALIAS = { 'coruna a': 'a coruna', 'palmas las': 'las palmas', 'rioja la': 'la rioja', 'balears illes': 'illes balears', gipuzkoa: 'guipuzcoa', bizkaia: 'vizcaya', 'araba alava': 'alava', 'alicante alacant': 'alicante', 'castellon castello': 'castellon', 'valencia valencia': 'valencia' };
const byName = {};
geo.provinces.forEach(p => { byName[norm(p.name)] = p.id; });
function provinceId(label) {
  const n = norm(label.replace(/[\\/]/g, ' '));
  const k = ALIAS[n] || n;
  if (byName[k]) return byName[k];
  const first = norm(label.split(/[\\/]/)[0]);
  return byName[ALIAS[first] || first] || null;
}
const STRATA = { 'De 10 a 19': 'e10_19', 'De 20 a 49': 'e20_49', 'De 50 a 99': 'e50_99' };

async function get(id) {
  const r = await fetch(API + id + '?nult=1');
  if (!r.ok) throw new Error('INE ' + id + ': HTTP ' + r.status);
  return r.json();
}

const series = await get(39374);
const prov = {};
let year = null;
for (const s of series) {
  const parts = s.Nombre.split('.').map(x => x.trim()).filter(Boolean);
  const place = parts.find(x => !['Total', 'Nacional', 'Total Nacional', 'Total CNAE', 'Empresas'].includes(x) && !/^(De |Sin )/.test(x));
  if (!place) continue;
  const id = provinceId(place);
  if (!id) continue;
  const d = s.Data[0]; year = d.Anyo;
  const o = prov[id] || (prov[id] = {});
  const st = Object.keys(STRATA).find(k => parts.some(x => x.startsWith(k)));
  if (st) o[STRATA[st]] = d.Valor;
  else if (!parts.some(x => /^(De |Sin )/.test(x))) o.total = d.Valor;
}
const missing = geo.provinces.filter(p => !prov[p.id] || ['total', 'e10_19', 'e20_49', 'e50_99'].some(k => prov[p.id][k] == null));
if (missing.length) throw new Error('Faltan provincias: ' + missing.map(p => p.name).join(', '));

const age = await get(3953);
const pick = (st, a) => (age.find(s => s.Nombre.includes(st) && s.Nombre.includes(a)) || { Data: [{}] }).Data[0].Valor;
const edad = {
  e10_19: { total: pick('De 10 a 19', 'Total. Empresas'), mas20: pick('De 10 a 19', '20 o más años') },
  e20mas: { total: pick('De 20 o más', 'Total. Empresas'), mas20: pick('De 20 o más', '20 o más años') }
};

const out = {
  fuente: 'INE · Explotación estadística del Directorio Central de Empresas (DIRCE)',
  tabla: 'Empresas por provincia y estrato de asalariados (tabla 39374); empresas por edad y estrato de asalariados (tabla 3953)',
  url: 'https://www.ine.es/dynt3/inebase/es/index.htm?padre=51&capsel=5926',
  api: API + '39374',
  fecha: '1 de enero de ' + year,
  anio: year,
  descargado: new Date().toISOString().slice(0, 10),
  edadNacional: edad,
  provincias: prov
};
writeFileSync(path.join(dir, '../data/dirce.json'), JSON.stringify(out, null, 1) + '\n');
const sum = k => Object.values(prov).reduce((n, p) => n + p[k], 0);
console.log(`DIRCE ${year}: ${Object.keys(prov).length} provincias · 10-19: ${sum('e10_19')} · 20-49: ${sum('e20_49')} · total: ${sum('total')}`);
