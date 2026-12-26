import {Readability} from '@mozilla/readability';
import {parseHTML} from 'linkedom';

const MAX_CHARS = 12000;
const MIN_CHARS = 200;
const USER_AGENT = 'VideoForge/1.0 (article to video generator)';
// free reader service, used when a site blocks us or needs JavaScript to render
const READER_URL = 'https://r.jina.ai/';

// don't let the server be used to read pages on the local network
function isPrivateHost(hostname) {
  return hostname === 'localhost'
    || hostname.endsWith('.local')
    || /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(hostname)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(hostname)
    || hostname === '[::1]';
}

export function parseUrl(value) {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || isPrivateHost(url.hostname)) {
      return null;
    }
    return url.href;
  } catch {
    return null;
  }
}

const clean = text => text.replace(/\s+/g, ' ').trim();

async function readDirect(url) {
  const response = await fetch(url, {
    headers: {'User-Agent': USER_AGENT, 'Accept': 'text/html'},
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  if (!(response.headers.get('content-type') || '').includes('html')) {
    throw new Error('not a web page');
  }

  const {document} = parseHTML(await response.text());
  const pageTitle = document.title || '';
  const article = new Readability(document).parse();
  return {
    title: article?.title || pageTitle,
    text: clean(article?.textContent || document.body?.textContent || ''),
  };
}

async function readWithReader(url) {
  const response = await fetch(READER_URL + url, {
    headers: {'Accept': 'application/json', 'X-Retain-Images': 'none'},
    signal: AbortSignal.timeout(45000),
  });
  if (!response.ok) {
    throw new Error(`reader HTTP ${response.status}`);
  }
  const {data} = await response.json();
  const text = (data?.content || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')       // images
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')    // links -> their text
    .replace(/[#*_>|`]+/g, ' ');                // leftover markdown
  return {title: data?.title || '', text: clean(text)};
}

export async function readArticle(url) {
  const errors = [];
  for (const reader of [readDirect, readWithReader]) {
    try {
      const article = await reader(url);
      if (article.text.length >= MIN_CHARS) {
        return {title: article.title, text: article.text.slice(0, MAX_CHARS)};
      }
      errors.push('not enough readable text');
    } catch (e) {
      errors.push(e.message);
    }
  }
  if (errors.every(error => error === 'not enough readable text')) {
    throw new Error('That page does not have enough text to make a video from');
  }
  throw new Error(`Could not read that page (${errors.join(', ')})`);
}
