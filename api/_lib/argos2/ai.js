// Adaptador de IA. El resto de Argos 2.0 solo conoce structured() (respuesta
// inmediata) y launch/collect/cancel/remove (investigación web en segundo plano);
// para usar otro proveedor autorizado basta con otra implementación de `provider`.
const { pickModel } = require('../argos-ai');
let client, modelPromise;
const openai = {
  configured: () => !!process.env.OPENAI_API_KEY,
  client() { if (!client) { const OpenAI = require('openai'); client = new OpenAI({ timeout: 120000, maxRetries: 1 }); } return client; },
  model() {
    const fixed = (process.env.ARGOS_OPENAI_MODEL || '').trim(); if (fixed) return Promise.resolve(fixed);
    if (!modelPromise) modelPromise = (async () => { const all = []; for await (const m of this.client().models.list()) all.push(m); return pickModel(all); })().catch(e => { modelPromise = null; throw e; });
    return modelPromise;
  },
  async structured({ system, input, schema, effort, file }) {
    const model = await this.model();
    const res = await this.client().responses.create({
      model, instructions: system, store: false, reasoning: { effort: effort || 'low' }, max_output_tokens: 12000,
      input: file ? [{ role: 'user', content: [{ type: 'input_file', filename: file.name, file_data: file.dataUrl }, { type: 'input_text', text: input }] }] : input,
      text: { format: { type: 'json_schema', name: 'argos', schema, strict: true } }
    });
    const usage = { input: (res.usage || {}).input_tokens || 0, output: (res.usage || {}).output_tokens || 0 };
    if (res.status !== 'completed') return { usage, model, error: 'La respuesta de la IA quedó incompleta' };
    try { return { data: JSON.parse(res.output_text), usage, model }; } catch { return { usage, model, error: 'La IA no devolvió una respuesta válida' }; }
  },
  // Investigación con búsqueda web. OpenAI trabaja por su cuenta y se recoge en
  // otra llamada, así ninguna función de Vercel espera a la IA.
  async launch({ system, input, schema, effort, maxCalls }) {
    const model = await this.model();
    const res = await this.client().responses.create({
      model, instructions: system, input, background: true, store: true, reasoning: { effort: effort || 'low' }, max_output_tokens: 20000,
      tools: [{ type: 'web_search', search_context_size: 'medium' }], max_tool_calls: maxCalls, include: ['web_search_call.action.sources'],
      text: { format: { type: 'json_schema', name: 'argos', schema, strict: true } }
    }, { timeout: 40000, maxRetries: 0 }); // sin reintento automático: podría pagarse dos veces
    return { ref: res.id };
  },
  async collect(ref) {
    let res;
    try { res = await this.client().responses.retrieve(ref, { include: ['web_search_call.action.sources'] }, { timeout: 40000 }); }
    catch (e) { if (e.status === 404) return { state: 'error', usage: { input: 0, output: 0 }, searches: 0, error: 'OpenAI ya no conserva la respuesta' }; throw e; }
    return readResponse(res);
  },
  async cancel(ref) { await this.client().responses.cancel(ref); },
  async remove(ref) { await this.client().responses.delete(ref); }
};
// Traduce una respuesta de OpenAI. `consulted` son las páginas que el buscador
// devolvió o abrió de verdad: con ellas se contrasta cada fuente citada.
function readResponse(res) {
  if (res.status === 'queued' || res.status === 'in_progress') return { state: 'pendiente' };
  const consulted = new Set(); let searches = 0;
  for (const it of res.output || []) {
    if (it.type === 'web_search_call') {
      const a = it.action || {}; if (!a.type || a.type === 'search') searches++;
      (a.sources || []).forEach(s => s && s.url && consulted.add(s.url));
      if (a.url && it.status === 'completed') consulted.add(a.url);
    }
    if (it.type === 'message') (it.content || []).forEach(c => (c.annotations || []).forEach(n => n.type === 'url_citation' && n.url && consulted.add(n.url)));
  }
  const usage = { input: (res.usage || {}).input_tokens || 0, output: (res.usage || {}).output_tokens || 0 }, base = { usage, searches, consulted: [...consulted], model: res.model };
  if (res.status !== 'completed') {
    const code = (res.error || {}).code || '';
    return { ...base, state: 'error', fatal: /quota|billing/i.test(code), error: /quota|billing/i.test(code) ? 'La cuenta de OpenAI no tiene saldo' : res.status === 'incomplete' ? 'La investigación quedó incompleta' : res.status === 'cancelled' ? 'La investigación se canceló en OpenAI' : 'OpenAI no pudo terminar la investigación' };
  }
  const text = (res.output || []).filter(i => i.type === 'message').flatMap(i => i.content || []).filter(c => c.type === 'output_text').map(c => c.text).join('');
  try { return { ...base, state: 'hecho', data: JSON.parse(text) }; } catch { return { ...base, state: 'error', error: 'La IA no devolvió una respuesta válida' }; }
}
let provider = openai;
// Mensajes de error comprensibles, sin filtrar detalles internos.
function explain(e) {
  const s = e && e.status;
  if (s === 401 || s === 403) return 'OpenAI rechaza la clave configurada en Vercel';
  if (s === 400) return 'OpenAI ha rechazado la petición; revisa el modelo configurado';
  if (s === 429) return /quota|billing|credit/i.test(e.message || '') ? 'La cuenta de OpenAI no tiene saldo' : 'OpenAI está limitando las peticiones; prueba en un minuto';
  return /timed? ?out/i.test((e && e.message) || '') ? 'La IA tardó demasiado; vuelve a intentarlo' : 'La IA no está disponible en este momento';
}
// Errores que no se arreglan reintentando: clave, saldo o petición rechazada.
const fatal = e => [400, 401, 403].includes(e && e.status) || ((e && e.status) === 429 && /quota|billing|credit/i.test(e.message || ''));
module.exports = {
  configured: () => provider.configured(), structured: a => provider.structured(a), launch: a => provider.launch(a), collect: r => provider.collect(r), cancel: r => provider.cancel(r), remove: r => provider.remove(r),
  readResponse, fatal, explain, use: p => { provider = p || openai; }
};
