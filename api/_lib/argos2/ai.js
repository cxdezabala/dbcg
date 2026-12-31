// Adaptador de IA. El resto de Argos 2.0 solo conoce structured(); para usar
// otro proveedor autorizado basta con otra implementación de `provider`.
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
  }
};
let provider = openai;
// Mensajes de error comprensibles, sin filtrar detalles internos.
function explain(e) {
  const s = e && e.status;
  if (s === 401 || s === 403) return 'OpenAI rechaza la clave configurada en Vercel';
  if (s === 429) return /quota|billing|credit/i.test(e.message || '') ? 'La cuenta de OpenAI no tiene saldo' : 'OpenAI está limitando las peticiones; prueba en un minuto';
  return /timed? ?out/i.test((e && e.message) || '') ? 'La IA tardó demasiado; vuelve a intentarlo' : 'La IA no está disponible en este momento';
}
module.exports = { configured: () => provider.configured(), structured: a => provider.structured(a), explain, use: p => { provider = p || openai; } };
