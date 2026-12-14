import type { Config, Context } from '@netlify/functions'

/**
 * Newsletter bot check: POST /api/subscribe
 *
 * Checks the Cloudflare Turnstile token (blocks the bot that abused the
 * form for "subscription bombing", Oct–Dec 2026) and, if it passes,
 * returns the "verified" value. The browser then submits the form to
 * Netlify Forms → "newsletter" as before (see src/scripts/newsletter.ts).
 * Make.com watches that form and adds every signup to Constant Contact —
 * don't rename the form or its fields.
 *
 * Only checked signups carry "verified", so a Make.com filter
 * "verified = NEWSLETTER_VERIFIED_TOKEN" drops bot posts made straight
 * to Netlify Forms.
 *
 * Env vars: TURNSTILE_SECRET_KEY, NEWSLETTER_VERIFIED_TOKEN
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
  if (!secret) {
    console.error('subscribe: missing TURNSTILE_SECRET_KEY')
    return json({ ok: false, error: 'not-configured' }, 500)
  }

  // 1. Verify the Turnstile token with Cloudflare.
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

  // 2. Passed: hand back the 'verified' value. The visitor's browser then
  //    submits the form to Netlify Forms itself (a server-side submission
  //    gets marked as spam by Netlify and never reaches Make.com).
  return json({ ok: true, verified: Netlify.env.get('NEWSLETTER_VERIFIED_TOKEN') || 'yes' })
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

export const config: Config = { path: '/api/subscribe' }
