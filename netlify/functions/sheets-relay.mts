import type { Context } from '@netlify/functions'

/**
 * Relay: Netlify form-submission webhooks → Google Apps Script → Google Sheet.
 *
 * Netlify's webhook delivery treats the Apps Script 302-redirect response as
 * a failure, which causes retries (duplicate rows) and eventually auto-disables
 * the hook. This function answers Netlify with a clean 200 immediately and
 * forwards the payload to Apps Script itself, following redirects.
 *
 * The Apps Script web app URL lives in the SHEETS_WEBAPP_URL env var.
 * Newsletter signups go to a separate Apps Script (Subscribers tab) whose
 * URL lives in SUBSCRIBERS_WEBAPP_URL.
 */
export default async (req: Request, _context: Context) => {
  const body = await req.text()
  let formName = ''
  try {
    formName = JSON.parse(body).form_name ?? ''
  } catch {}
  const envKey = formName === 'newsletter' ? 'SUBSCRIBERS_WEBAPP_URL' : 'SHEETS_WEBAPP_URL'
  const url = Netlify.env.get(envKey)
  if (!url) {
    console.error(`${envKey} is not set`)
    return new Response('not configured', { status: 200 })
  }
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      redirect: 'follow',
    })
    console.log(`forwarded ${formName} to sheets, status:`, res.status)
  } catch (err) {
    // Never propagate errors to Netlify — a non-2xx here would trigger
    // retries and eventually disable the hook. The Apps Script side
    // deduplicates by submission id anyway.
    console.error('relay error:', err)
  }
  return new Response('ok', { status: 200 })
}
