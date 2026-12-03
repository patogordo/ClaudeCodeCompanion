import { createHash } from 'node:crypto'
import nodemailer, { type Transporter } from 'nodemailer'

// E-mails da conta (confirmar o e-mail, senha nova) por SMTP: MAIL_HOST, MAIL_PORT, MAIL_USERNAME, MAIL_PASSWORD e
// MAIL_FROM. Em desenvolvimento, o smtp4dev do docker-compose (127.0.0.1:7825, caixa em http://localhost:7850); sem
// MAIL_HOST, o link aparece no terminal. Teto por destinatário e por cliente, para ninguém gastar a cota do SMTP.

/** Cabeçalho com o IP em que o app confia, posto em server/api/auth/[...all].ts (o do cliente é sobrescrito). */
export const CLIENT_IP_HEADER = 'x-companion-client-ip'

const HOUR_MS = 3_600_000
const PER_RECIPIENT_HOUR = 3
const PER_CLIENT_HOUR = 5

let transport: Transporter | null = null

// Servidor local (sem TLS): localhost ou um nome sem ponto, como o serviço do docker-compose
export const isLocalMailHost = (host: string) => host === 'localhost' || host === '127.0.0.1' || !host.includes('.')

function mailer(): Transporter | null {
  const host = process.env.MAIL_HOST
  if (!host) return null
  if (transport) return transport
  const port = Number(process.env.MAIL_PORT || 587)
  const local = isLocalMailHost(host)
  const user = process.env.MAIL_USERNAME
  transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: !local,
    ignoreTLS: local,
    tls: { rejectUnauthorized: !local },
    ...(user ? { auth: { user, pass: process.env.MAIL_PASSWORD } } : {}),
  })
  return transport
}

const recent = new Map<string, number[]>()
function takeSlot(key: string, max: number, now: number): boolean {
  const list = (recent.get(key) ?? []).filter(t => now - t < HOUR_MS)
  if (list.length >= max) return false
  if (recent.size > 5000) recent.clear()
  recent.set(key, [...list, now])
  return true
}

export function mailClient(request?: Request): string | null {
  return request?.headers.get(CLIENT_IP_HEADER) || null
}

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, c => ENTITIES[c]!)

// Logo embutido na mensagem (cid:), de server/assets/mail/logo.png (scripts/icons.mjs)
const LOGO_CID = 'logo@companion'
let logo: Promise<Buffer | null> | null = null
function mailLogo(): Promise<Buffer | null> {
  logo ??= Promise.resolve()
    .then(() => useStorage('assets:server').getItemRaw('mail/logo.png'))
    .then(raw => (raw ? Buffer.from(raw) : null))
    .catch(() => null)
  return logo
}

const TEXT = {
  verify: {
    subject: 'Confirme seu e-mail no Companion',
    greeting: 'Olá!',
    body: 'Falta só confirmar este e-mail para usar sua conta do Claude Code Companion. O link vale por uma hora.',
    button: 'Confirmar o e-mail',
  },
  reset: {
    subject: 'Senha nova no Companion',
    greeting: 'Olá!',
    body: 'Alguém pediu uma senha nova para a conta deste e-mail no Claude Code Companion. Se foi você, crie a senha pelo botão. O link vale por uma hora.',
    button: 'Criar senha nova',
  },
}

export async function sendActionMail(kind: 'verify' | 'reset', to: string, url: string, client: string | null = null) {
  const t = TEXT[kind]
  const smtp = mailer()
  if (!smtp) {
    if (import.meta.dev) console.info(`[mail] MAIL_HOST não definido. ${t.subject} → ${to}: ${url}`)
    else console.error('[mail] MAIL_HOST não definido: e-mail não enviado.')
    return
  }
  const now = Date.now()
  const recipient = createHash('sha256').update(to.trim().toLowerCase()).digest('base64url')
  if (
    (client && !takeSlot(`client:${client}`, PER_CLIENT_HOUR, now)) ||
    !takeSlot(`to:${recipient}`, PER_RECIPIENT_HOUR, now)
  ) {
    console.warn('[mail] teto de e-mails por hora atingido')
    return
  }
  const image = await mailLogo()
  const logoCell = image
    ? `<td style="padding:0 12px 0 0"><img src="cid:${LOGO_CID}" width="40" height="40" alt="" style="display:block;border:0;border-radius:10px"></td>`
    : ''
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f5f0e8;font-family:Georgia,'Times New Roman',serif;color:#141413">
<div style="max-width:480px;margin:0 auto;background:#faf9f5;border:1px solid #e6dfd8;border-radius:16px;padding:32px">
<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr>${logoCell}
<td style="font-size:20px;color:#141413">Claude Code Companion</td></tr></table>
<p style="margin:24px 0 8px;font-size:17px">${escapeHtml(t.greeting)}</p>
<p style="margin:0 0 24px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#3d3d3a">${escapeHtml(t.body)}</p>
<a href="${escapeHtml(url)}" style="display:inline-block;background:#cc785c;color:#141413;text-decoration:none;font-family:Arial,Helvetica,sans-serif;font-weight:700;padding:12px 24px;border-radius:10px">${escapeHtml(t.button)}</a>
<p style="margin:24px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#6c6a64">Se não foi você, ignore este e-mail: nada muda na conta.</p>
</div></body></html>`
  const from = process.env.MAIL_FROM || process.env.MAIL_USERNAME
  await smtp.sendMail({
    from: `Claude Code Companion <${from}>`,
    to,
    subject: t.subject,
    text: `${t.greeting}\n\n${t.body}\n\n${url}\n\nSe não foi você, ignore este e-mail.`,
    html,
    attachments: image
      ? [{ filename: 'companion.png', content: image, cid: LOGO_CID, contentDisposition: 'inline' as const }]
      : [],
  })
}
