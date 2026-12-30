// Envío de emails de Argos vía Resend (fetch directo, sin SDK), igual que
// telos-email.js. Requiere RESEND_API_KEY y ARGOS_FROM con un dominio
// verificado en Resend (p. ej. "Constantino de Zabala <cz@dbcg.es>").

function configured() { return !!(process.env.RESEND_API_KEY && process.env.ARGOS_FROM); }

async function send({ to, subject, text, replyTo }) {
  if (!configured()) throw new Error('Envío no configurado: faltan RESEND_API_KEY y/o ARGOS_FROM');
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.ARGOS_FROM,
      to: [to],
      subject,
      text,
      reply_to: replyTo || process.env.ARGOS_REPLY_TO || undefined,
      headers: process.env.ARGOS_UNSUBSCRIBE_MAILTO ? { 'List-Unsubscribe': '<mailto:' + process.env.ARGOS_UNSUBSCRIBE_MAILTO + '?subject=BAJA>' } : undefined
    })
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.message || ('Resend HTTP ' + r.status));
  return { id: body.id };
}

module.exports = { configured, send };
