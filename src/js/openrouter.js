// openrouter.js — opt-in AI text generation via OpenRouter, called only
// when the owner pastes their own key in Settings and explicitly clicks a
// "write with AI" button. Prompts are built by digest.js from
// privacy-stripped exports (no API keys, writing per toggles). Nothing is
// sent anywhere otherwise; the deterministic template narrative always
// works offline. Fetch is injectable for tests. Requests time out at 30s;
// error bodies are summarized to a short sanitized message (never the key,
// the prompt, or a raw payload echo beyond the provider's own short text).
export async function fetchOpenRouterText({ apiKey, model = '', prompt, system = '', fetchImpl = fetch, timeoutMs = 30000 } = {}) {
  const key = String(apiKey || '').trim();
  if (!key) throw new Error('No OpenRouter API key saved — add one in Settings, or use the offline text.');
  if (!prompt) throw new Error('Nothing to write yet.');
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller && timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null;
  let res;
  try {
    res = await fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: String(model || '').trim() || 'openrouter/auto',
        messages: [
          ...(system ? [{ role: 'system', content: system }] : []),
          { role: 'user', content: prompt },
        ],
      }),
      ...(controller ? { signal: controller.signal } : {}),
    });
  } catch (e) {
    if (controller?.signal?.aborted) throw new Error('OpenRouter request timed out — try again, or use the offline text.');
    throw e;
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (!res.ok) {
    let detail = '';
    try {
      const data = await res.json();
      const msg = data?.error?.message || data?.error || '';
      if (typeof msg === 'string' && msg) detail = `: ${msg.replace(/\s+/g, ' ').slice(0, 120)}`;
    } catch { /* non-JSON error body: status alone */ }
    throw new Error(`OpenRouter request failed (${res.status})${detail}.`);
  }
  let data;
  try { data = await res.json(); }
  catch { throw new Error('OpenRouter returned a non-JSON response.'); }
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('OpenRouter returned no text. Try a different model in Settings.');
  return String(text).trim();
}
