// Actualiza argos/data/dirce.json con el universo oficial de empresas por
// provincia y estrato de asalariados (INE, DIRCE, tabla 39374) y la
// antigüedad nacional por estrato (tabla 3953). Uso: npm run argos:dirce
// El INE publica el DIRCE una vez al año (datos a 1 de enero).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';
const { sectorOfCnae, SECTORS } = createRequire(import.meta.url)('../catalog.js');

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

async function get(id, meta) {
  const r = await fetch(API + id + '?nult=1' + (meta ? '&tip=AM' : ''));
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

// Sector por provincia: el INE no publica empresas por provincia y sector,
// pero sí locales (establecimientos) por provincia, división CNAE 2025 y
// estrato de asalariados (tabla 82319). Las divisiones vienen en el orden
// oficial de la CNAE; las que el INE identifica con código numérico sirven
// de comprobación del orden.
const DIVS = [5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,35,36,37,38,39,41,42,43,46,47,49,50,51,52,53,55,56,58,59,60,61,62,63,64,65,66,68,69,70,71,72,73,74,75,77,78,79,80,81,82,85,86,87,88,90,91,92,93,94,95,96];
const loc = await get(82319, true);
const mv = (s, v) => (s.MetaData.find(m => m.T3_Variable === v) || {});
const actOrder = [];
loc.forEach(s => { const a = mv(s, 'Actividad principal'); if (a.Codigo && !actOrder.includes(a.Codigo)) actOrder.push(a.Codigo); });
if (actOrder.length !== DIVS.length) throw new Error('82319: ' + actOrder.length + ' divisiones, se esperaban ' + DIVS.length);
actOrder.forEach((c, i) => { if (/^\d+$/.test(c) && Number(c) !== DIVS[i]) throw new Error('82319: orden de divisiones inesperado en ' + c); });
const divOf = Object.fromEntries(actOrder.map((c, i) => [c, DIVS[i]]));
const LST = { '06': 'e10_19', '07': 'e20_49' };
const sect = {}, locTot = {};
for (const s of loc) {
  const p = mv(s, 'Provincias').Codigo, st = LST[mv(s, 'Estrato de asalariados').Codigo];
  if (!p || !st || mv(s, 'Condición jurídica').Codigo !== '01') continue;
  const v = s.Data[0] ? s.Data[0].Valor : null;
  if (v == null) continue;
  const a = mv(s, 'Actividad principal').Codigo;
  if (!a) { (locTot[p] || (locTot[p] = {}))[st] = v; continue; }
  const sec = sectorOfCnae(divOf[a]);
  const o = ((sect[p] || (sect[p] = {}))[sec] || (sect[p][sec] = { e10_19: 0, e20_49: 0 }));
  o[st] += v;
}
for (const p of geo.provinces) {
  if (!sect[p.id]) throw new Error('82319: falta ' + p.name);
  for (const st of ['e10_19', 'e20_49']) {
    const tot = Object.values(sect[p.id]).reduce((n, o) => n + o[st], 0);
    if (locTot[p.id] && locTot[p.id][st] != null && tot !== locTot[p.id][st]) throw new Error('82319: ' + p.name + ' ' + st + ' suma ' + tot + ' frente a ' + locTot[p.id][st]);
  }
}

const out = {
  fuente: 'INE · Explotación estadística del Directorio Central de Empresas (DIRCE)',
  tabla: 'Empresas por provincia y estrato de asalariados (tabla 39374); empresas por edad y estrato de asalariados (tabla 3953)',
  url: 'https://www.ine.es/dynt3/inebase/es/index.htm?padre=51&capsel=5926',
  api: API + '39374',
  fecha: '1 de enero de ' + year,
  anio: year,
  descargado: new Date().toISOString().slice(0, 10),
  edadNacional: edad,
  provincias: prov,
  sectores: {
    fuente: 'INE · DIRCE · Locales por provincia, actividad principal (divisiones CNAE 2025) y estrato de asalariados (tabla 82319)',
    api: API + '82319',
    nota: 'Locales (establecimientos), no empresas: una empresa con varias sedes cuenta una vez por cada local. El DIRCE no incluye la agricultura, así que Agroalimentario cubre sólo la industria de alimentación, bebidas y tabaco.',
    provincias: sect
  }
};
writeFileSync(path.join(dir, '../data/dirce.json'), JSON.stringify(out, null, 1) + '\n');
const sum = k => Object.values(prov).reduce((n, p) => n + p[k], 0);
console.log('Sectores (locales 10-49):', SECTORS.map(x => x.id + ' ' + Object.values(sect).reduce((n, p) => n + ((p[x.id] || {}).e10_19 || 0) + ((p[x.id] || {}).e20_49 || 0), 0)).join(' · '));
console.log(`DIRCE ${year}: ${Object.keys(prov).length} provincias · 10-19: ${sum('e10_19')} · 20-49: ${sum('e20_49')} · total: ${sum('total')}`);
