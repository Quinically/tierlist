// openrouter.js — opt-in AI text generation via OpenRouter, called only
// when the owner pastes their own key in Settings and explicitly clicks a
// "write with AI" button. Prompts are built by digest.js from
// privacy-stripped exports (no API keys, writing per toggles). Nothing is
// sent anywhere otherwise; the deterministic template narrative always
// works offline. Fetch is injectable for tests.
export async function fetchOpenRouterText({ apiKey, model = '', prompt, system = '', fetchImpl = fetch } = {}) {
  const key = String(apiKey || '').trim();
  if (!key) throw new Error('No OpenRouter API key saved — add one in Settings, or use the offline text.');
  if (!prompt) throw new Error('Nothing to write yet.');
  const res = await fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model: model?.trim() || 'openrouter/auto',
      messages: [
        ...(system ? [{ role: 'system', content: system }] : []),
        { role: 'user', content: prompt },
      ],
    }),
  });
  if (!res.ok) throw new Error(`OpenRouter request failed (${res.status}).`);
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('OpenRouter returned no text. Try a different model in Settings.');
  return String(text).trim();
}
