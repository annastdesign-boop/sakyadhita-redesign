import type { Config, Context } from '@netlify/functions'

/**
 * Newsletter signup endpoint: POST /api/subscribe
 *
 * Replaces the old Netlify Forms path for the "newsletter" form, which a
 * bot abused to sign up hundreds of addresses without consent
 * ("subscription bombing", Oct–Dec 2026).
 *
 * Every signup must carry a Cloudflare Turnstile token that we verify
 * server-side before anything is saved. Valid signups go straight to the
 * "Subscribers" tab via the Apps Script web app (SUBSCRIBERS_WEBAPP_URL),
 * which also skips duplicate emails.
 *
 * Env vars: TURNSTILE_SECRET_KEY, SUBSCRIBERS_WEBAPP_URL
 */
export default async (req: Request, context: Context) => {
  if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405)

  let form: FormData
  try {
    form = await req.formData()
  } catch {
    return json({ ok: false, error: 'bad-request' }, 400)
  }

  // Honeypot: real people never fill this hidden field. Pretend success.
  if (String(form.get('bot-field') || '').trim()) return json({ ok: true })

  const fullName = String(form.get('fullName') || '').trim().slice(0, 120)
  const email = String(form.get('email') || '').trim().slice(0, 200)
  if (!fullName || !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) {
    return json({ ok: false, error: 'invalid' }, 400)
  }

  const secret = Netlify.env.get('TURNSTILE_SECRET_KEY')
  const sheetUrl = Netlify.env.get('SUBSCRIBERS_WEBAPP_URL')
  if (!secret || !sheetUrl) {
    console.error('subscribe: missing TURNSTILE_SECRET_KEY or SUBSCRIBERS_WEBAPP_URL')
    return json({ ok: false, error: 'not-configured' }, 500)
  }

  // Verify the Turnstile token with Cloudflare.
  const token = String(form.get('cf-turnstile-response') || '')
  if (!token || token.length > 2048) return json({ ok: false, error: 'verification' }, 403)
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret, response: token, remoteip: context.ip }),
    })
    const result = (await res.json()) as { success?: boolean; hostname?: string; 'error-codes'?: string[] }
    const hostOk = !!result.hostname && /(^|\.)sakyadhita\.org$/.test(result.hostname)
    if (!result.success || !hostOk) {
      console.log('subscribe: turnstile rejected', result['error-codes'], result.hostname)
      return json({ ok: false, error: 'verification' }, 403)
    }
  } catch (err) {
    console.error('subscribe: turnstile check failed', err)
    return json({ ok: false, error: 'verification-unavailable' }, 502)
  }

  // Save to the Subscribers tab (same payload shape Netlify webhooks use).
  try {
    const res = await fetch(sheetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        form_name: 'newsletter',
        id: 'web-' + crypto.randomUUID(),
        created_at: new Date().toISOString(),
        data: { fullName, email },
      }),
      redirect: 'follow',
    })
    const text = (await res.text()).slice(0, 40)
    console.log('subscribe: saved, sheet said:', text)
  } catch (err) {
    console.error('subscribe: sheet save failed', err)
    return json({ ok: false, error: 'save-failed' }, 502)
  }

  return json({ ok: true })
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

export const config: Config = { path: '/api/subscribe' }
