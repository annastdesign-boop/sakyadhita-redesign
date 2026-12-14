/**
 * Shared newsletter signup for the footer, /newsletters and /join forms.
 *
 * Each form contains a Cloudflare Turnstile widget (<div class="cf-turnstile">),
 * which adds a hidden "cf-turnstile-response" token to the form. We send the
 * form to /api/subscribe (netlify/functions/subscribe.mts), which verifies
 * the token and then records the signup in Netlify Forms → "newsletter".
 * Make.com watches that form and adds each signup to Constant Contact.
 */

declare global {
  interface Window {
    turnstile?: { reset: (el?: Element | string) => void }
  }
}

/** Public site key for the "Sakyadhita newsletter" Turnstile widget. */
export const TURNSTILE_SITE_KEY = '0x4AAAAAAGvOmFeXd9qDQuDz'

/** Wait (up to ~8s) for Turnstile to finish its check and give us a token. */
async function waitForToken(form: HTMLFormElement): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const t = (form.querySelector('input[name="cf-turnstile-response"]') as HTMLInputElement | null)?.value
    if (t) return t
    await new Promise((r) => setTimeout(r, 200))
  }
  return ''
}

/** Submit a newsletter form. Resolves on success, throws on failure. */
export async function submitNewsletter(form: HTMLFormElement): Promise<void> {
  const token = await waitForToken(form)
  if (!token) throw new Error('verification')
  const body = new URLSearchParams()
  new FormData(form).forEach((v, k) => body.append(k, String(v)))
  try {
    const res = await fetch('/api/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    })
    if (!res.ok) throw new Error('failed')
  } finally {
    // Tokens are single-use: get a fresh one for any next attempt.
    const widget = form.querySelector('.cf-turnstile')
    if (widget) window.turnstile?.reset(widget)
  }
}
