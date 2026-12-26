import fs from 'fs';
import {runFfmpeg} from './ffmpeg.js';

// Cloudflare Workers AI (free daily allowance, no watermark) is used when it is
// configured. Pollinations is the fallback: free without a key, but limited to
// 1 image every ~45s and with a small watermark unless POLLINATIONS_TOKEN is set.
const CF_ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID || '';
const CF_API_TOKEN = process.env.CLOUDFLARE_API_TOKEN || '';
const CF_MODEL = process.env.CLOUDFLARE_IMAGE_MODEL || '@cf/black-forest-labs/flux-1-schnell';
const POLLINATIONS_API = 'https://image.pollinations.ai/prompt/';
const POLLINATIONS_TOKEN = process.env.POLLINATIONS_TOKEN || '';
const MAX_ATTEMPTS = 6;

export const imageProvider = CF_ACCOUNT_ID && CF_API_TOKEN ? 'cloudflare' : 'pollinations';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

class ImageError extends Error {
  constructor(message, retryAfter) {
    super(message);
    this.retryAfter = retryAfter;
  }
}

// flux-1-schnell only makes square images, so place the sharp image in the
// middle of a 1080x1920 frame filled with a blurred, zoomed copy of itself
async function toVertical(file) {
  const square = file.replace(/\.jpg$/, '-square.jpg');
  fs.renameSync(file, square);
  await runFfmpeg([
    '-i', square,
    '-filter_complex',
    '[0:v]split[bg][fg];'
      + '[bg]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=30:3,eq=brightness=-0.08[bg];'
      + '[fg]scale=1080:-2[fg];'
      + '[bg][fg]overlay=(W-w)/2:(H-h)/2',
    '-frames:v', '1', '-q:v', '2',
    file,
  ]);
  fs.rmSync(square, {force: true});
}

async function cloudflareImage(prompt, file) {
  const url = `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/ai/run/${CF_MODEL}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${CF_API_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({prompt: `${prompt}, cinematic, high detail`, steps: 8}),
    signal: AbortSignal.timeout(90000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.result?.image) {
    const reason = data?.errors?.[0]?.message || `HTTP ${response.status}`;
    throw new ImageError(`Cloudflare: ${reason}`);
  }
  fs.writeFileSync(file, Buffer.from(data.result.image, 'base64'));
  await toVertical(file);
}

async function pollinationsImage(prompt, file) {
  const params = new URLSearchParams({
    width: '1080',
    height: '1920',
    seed: String(Math.floor(Math.random() * 1e6)),
    nologo: 'true',
    model: process.env.IMAGE_MODEL || 'flux',
  });
  const headers = POLLINATIONS_TOKEN ? {Authorization: `Bearer ${POLLINATIONS_TOKEN}`} : {};
  const url = POLLINATIONS_API + encodeURIComponent(`${prompt}, vertical, cinematic, high detail`) + '?' + params;

  const response = await fetch(url, {headers, signal: AbortSignal.timeout(120000)});
  if (!response.ok) {
    const retryAfter = Number(response.headers.get('retry-after')) || null;
    throw new ImageError(`Pollinations: HTTP ${response.status}`, retryAfter);
  }
  if (!(response.headers.get('content-type') || '').startsWith('image/')) {
    throw new ImageError('Pollinations: response was not an image');
  }
  fs.writeFileSync(file, Buffer.from(await response.arrayBuffer()));
}

// used when every image API fails, so the video can still be made
const FALLBACK_COLORS = [
  ['0x0f766e', '0x0c4a6e'],
  ['0x4c1d95', '0x0f172a'],
  ['0x065f46', '0x1e3a8a'],
];

async function fallbackImage(file, index) {
  const [c0, c1] = FALLBACK_COLORS[index % FALLBACK_COLORS.length];
  await runFfmpeg([
    '-f', 'lavfi', '-i', `gradients=s=1080x1920:c0=${c0}:c1=${c1}:x0=0:y0=0:x1=1080:y1=1920`,
    '-frames:v', '1', file,
  ]);
}

async function withPollinations(prompt, file, onWait) {
  let lastError;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      await pollinationsImage(prompt, file);
      return true;
    } catch (e) {
      lastError = e;
      if (attempt === MAX_ATTEMPTS) break;
      const wait = Math.min(e.retryAfter ?? attempt * 5, 90) + 2;
      onWait(wait);
      await sleep(wait * 1000);
    }
  }
  console.warn(`Image failed: ${lastError.message}`);
  return false;
}

// Returns true if an AI image was made, false if it fell back to a gradient.
// onWait(seconds) is called while waiting for the Pollinations rate limit.
export async function generateImage(prompt, file, index, onWait = () => {}) {
  if (imageProvider === 'cloudflare') {
    let lastError;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await cloudflareImage(prompt, file);
        return true;
      } catch (e) {
        lastError = e;
      }
    }
    console.warn(`Image ${index + 1}: ${lastError.message}, using Pollinations instead`);
  }
  if (await withPollinations(prompt, file, onWait)) {
    return true;
  }
  await fallbackImage(file, index);
  return false;
}
