// Any OpenAI compatible chat API works here. Pollinations is the default
// because it is free and doesn't need a key.
const BASE_URL = (process.env.LLM_BASE_URL || 'https://text.pollinations.ai/openai').replace(/\/$/, '');
const API_KEY = process.env.LLM_API_KEY || '';
const MODEL = process.env.LLM_MODEL || 'openai';

const SYSTEM_PROMPT = 'You write narration scripts for short vertical videos (Instagram Reels, TikTok, YouTube Shorts).';

function buildPrompt(article) {
  return `Turn this article into a short, engaging narration.

Rules:
- 60 to 100 words in total, plain spoken English
- no emojis, no hashtags, no markdown
- split it into exactly 3 parts that flow as one story
- for every part describe a vertical b-roll image that fits it (a photo-like scene, no text or logos in the image)

Reply with JSON only, in exactly this shape:
{"title": "short video title", "parts": [{"text": "narration", "image": "image description"}]}

Article title: ${article.title}
Article:
${article.text}`;
}

function parseScript(content) {
  const cleaned = content.replace(/```(json)?/g, '');
  const json = cleaned.slice(cleaned.indexOf('{'), cleaned.lastIndexOf('}') + 1);
  const data = JSON.parse(json);

  const parts = (data.parts || [])
    .map(part => ({
      text: String(part.text || '').trim(),
      image: String(part.image || '').trim(),
    }))
    .filter(part => part.text)
    .slice(0, 3);

  if (parts.length < 3) {
    throw new Error('Script did not have 3 parts');
  }
  for (const part of parts) {
    part.image ||= part.text;
  }
  return {title: String(data.title || '').trim(), parts};
}

async function chat(messages) {
  const headers = {'Content-Type': 'application/json'};
  if (API_KEY) {
    headers.Authorization = `Bearer ${API_KEY}`;
  }
  const response = await fetch(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({model: MODEL, messages}),
    signal: AbortSignal.timeout(90000),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`LLM request failed (HTTP ${response.status}): ${body.slice(0, 200)}`);
  }
  const data = await response.json();
  return data.choices?.[0]?.message?.content || '';
}

export async function writeScript(article) {
  const messages = [
    {role: 'system', content: SYSTEM_PROMPT},
    {role: 'user', content: buildPrompt(article)},
  ];

  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const script = parseScript(await chat(messages));
      script.title ||= article.title;
      return script;
    } catch (e) {
      lastError = e;
      await new Promise(resolve => setTimeout(resolve, attempt * 3000));
    }
  }
  throw new Error(`Could not write the script: ${lastError.message}`);
}
