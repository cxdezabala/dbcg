// Búsqueda y verificación de contactos de decisores.
//  - Hunter.io (HUNTER_API_KEY): emails publicados en la web del dominio,
//    con fuentes y verificación SMTP. Es la vía principal para emails.
//  - Apollo.io (APOLLO_API_KEY, opcional): personas por dominio y seniority
//    (nombre, cargo, LinkedIn). La búsqueda no revela emails.
//  - LinkedIn: no hay API pública de búsqueda; Argos genera la URL de
//    búsqueda y el contacto se hace a mano (sus condiciones prohíben scraping
//    y automatizar mensajes).

const SENIOR = /(fundador|founder|propietari|owner|socio|partner|ceo|consejer|director general|gerente|administrador|presidente|managing|cfo|financ|general manager)/i;

function domainOf(web) {
  if (!web) return '';
  try { return new URL(/^https?:/.test(web) ? web : 'https://' + web).hostname.replace(/^www\./, ''); } catch { return ''; }
}

async function getJson(url, opts) {
  const r = await fetch(url, opts);
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((body.errors && body.errors[0] && (body.errors[0].details || body.errors[0].id)) || body.error || ('HTTP ' + r.status));
  return body;
}

async function hunterDomain(domain) {
  const key = process.env.HUNTER_API_KEY;
  if (!key) return null;
  const u = new URL('https://api.hunter.io/v2/domain-search');
  u.searchParams.set('domain', domain);
  u.searchParams.set('limit', '20');
  u.searchParams.set('api_key', key);
  const { data } = await getJson(u);
  const emails = (data && data.emails) || [];
  return {
    organizacion: data && data.organization,
    patron: data && data.pattern,
    genericos: emails.filter(e => e.type === 'generic').map(e => ({ email: e.value, confianza: e.confidence, fuentes: (e.sources || []).slice(0, 3).map(s => s.uri) })),
    personas: emails.filter(e => e.type === 'personal').map(e => ({
      nombre: [e.first_name, e.last_name].filter(Boolean).join(' '),
      cargo: e.position || '',
      email: e.value,
      // Hunter da confidence (0-100) y fuentes; "publicado" si lo vio en la web.
      emailStatus: (e.verification && e.verification.status === 'valid') ? 'verificado' : ((e.sources || []).length ? 'publicado' : 'probable'),
      linkedin: e.linkedin || '',
      telefono: e.phone_number || '',
      fuente: 'Hunter.io' + ((e.sources || [])[0] ? ' · ' + e.sources[0].uri : ''),
      confianza: (e.confidence || 0) / 100,
      senior: SENIOR.test(e.position || '') || e.seniority === 'executive'
    }))
  };
}

async function hunterVerify(email) {
  const key = process.env.HUNTER_API_KEY;
  if (!key) throw new Error('HUNTER_API_KEY no configurada');
  const u = new URL('https://api.hunter.io/v2/email-verifier');
  u.searchParams.set('email', email);
  u.searchParams.set('api_key', key);
  const { data } = await getJson(u);
  // status: valid | invalid | accept_all | webmail | disposable | unknown
  return { email, status: data.status, score: data.score, verificado: data.status === 'valid' };
}

async function apolloPeople(domain) {
  const key = process.env.APOLLO_API_KEY;
  if (!key) return null;
  const body = await getJson('https://api.apollo.io/api/v1/mixed_people/api_search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache', 'x-api-key': key },
    body: JSON.stringify({ q_organization_domains_list: [domain], person_seniorities: ['owner', 'founder', 'c_suite', 'partner', 'director'], per_page: 10 })
  });
  return (body.people || []).map(p => ({
    nombre: p.name || [p.first_name, p.last_name || p.last_name_obfuscated].filter(Boolean).join(' '),
    cargo: p.title || '',
    email: '', emailStatus: '',
    linkedin: p.linkedin_url || '',
    telefono: '',
    fuente: 'Apollo.io',
    confianza: 0.6,
    senior: true
  }));
}

async function findContacts(company) {
  const domain = domainOf(company.web);
  const out = { domain, personas: [], genericos: [], patron: null, errores: [], linkedinSearch: '' };
  const q = encodeURIComponent((company.name || '').replace(/\b(S\.?L\.?U?|S\.?A\.?)\.?$/i, '').trim());
  out.linkedinSearch = 'https://www.linkedin.com/search/results/people/?keywords=' + q + '%20director%20OR%20gerente%20OR%20fundador';
  if (!domain) { out.errores.push('La empresa no tiene web: no se puede buscar por dominio.'); return out; }
  const [h, a] = await Promise.allSettled([hunterDomain(domain), apolloPeople(domain)]);
  if (h.status === 'fulfilled' && h.value) { out.personas.push(...h.value.personas); out.genericos = h.value.genericos; out.patron = h.value.patron; }
  else if (h.status === 'rejected') out.errores.push('Hunter: ' + h.reason.message);
  if (a.status === 'fulfilled' && a.value) {
    a.value.forEach(p => {
      const ex = out.personas.find(x => x.nombre && x.nombre.toLowerCase() === p.nombre.toLowerCase());
      if (ex) { ex.linkedin = ex.linkedin || p.linkedin; ex.cargo = ex.cargo || p.cargo; }
      else out.personas.push(p);
    });
  } else if (a.status === 'rejected') out.errores.push('Apollo: ' + a.reason.message);
  out.personas.sort((x, y) => (y.senior - x.senior) || (y.confianza - x.confianza));
  return out;
}

module.exports = {
  configured: () => ({ hunter: !!process.env.HUNTER_API_KEY, apollo: !!process.env.APOLLO_API_KEY }),
  findContacts, hunterVerify, domainOf
};
