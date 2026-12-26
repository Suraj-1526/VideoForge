import fs from 'fs';
import path from 'path';
import uniqid from 'uniqid';
import {readArticle} from './article.js';
import {writeScript} from './script.js';
import {generateImage} from './images.js';
import {synthesize} from './voice.js';
import {getDuration} from './ffmpeg.js';
import {renderVideo, makeThumbnail} from './video.js';

export const STEPS = [
  {id: 'reading', label: 'Reading the article'},
  {id: 'writing', label: 'Writing the script'},
  {id: 'voice', label: 'Recording the voiceover'},
  {id: 'images', label: 'Generating images'},
  {id: 'rendering', label: 'Rendering the video'},
];

const STEP_ERRORS = {
  voice: 'Could not record the voiceover, please try again.',
  rendering: 'Could not render the video, please try again.',
};

const KEEP_FILES = ['meta.json', 'final.mp4', 'thumb.jpg'];

// videos are only kept long enough to preview and download them
export const VIDEO_TTL_MINUTES = Number(process.env.VIDEO_TTL_MINUTES) || 60;
const ERROR_TTL_MINUTES = 10;
const CLEANUP_INTERVAL = 5 * 60 * 1000;

let storiesDir;
let rootDir;
const jobs = new Map();
// one video at a time, the free APIs are rate limited anyway
let queue = Promise.resolve();

export function isValidId(id) {
  return typeof id === 'string' && /^[a-z0-9]{6,}$/.test(id);
}

const storyDir = id => path.join(storiesDir, id);
const metaFile = id => path.join(storyDir(id), 'meta.json');

function save(job, patch = {}) {
  Object.assign(job, patch);
  fs.writeFileSync(metaFile(job.id), JSON.stringify(job, null, 2));
}

function readMeta(id) {
  try {
    return JSON.parse(fs.readFileSync(metaFile(id), 'utf8'));
  } catch {
    return null;
  }
}

function removeWorkFiles(id) {
  const dir = storyDir(id);
  for (const file of fs.readdirSync(dir)) {
    if (!KEEP_FILES.includes(file)) {
      fs.rmSync(path.join(dir, file), {force: true});
    }
  }
}

export function initJobs(options) {
  storiesDir = options.storiesDir;
  rootDir = options.rootDir;
  fs.mkdirSync(storiesDir, {recursive: true});

  // anything that didn't finish before the last shutdown is dead now
  for (const id of fs.readdirSync(storiesDir)) {
    if (!isValidId(id)) continue;
    const meta = readMeta(id);
    if (!meta || meta.status !== 'done') {
      fs.rmSync(storyDir(id), {recursive: true, force: true});
    }
  }
  removeExpired();
  setInterval(removeExpired, CLEANUP_INTERVAL).unref();
}

const minutesFromNow = minutes => new Date(Date.now() + minutes * 60 * 1000).toISOString();

function isExpired(meta) {
  // videos made before expiry existed only have finishedAt
  const expiresAt = meta?.expiresAt
    ? new Date(meta.expiresAt).getTime()
    : meta?.finishedAt && new Date(meta.finishedAt).getTime() + VIDEO_TTL_MINUTES * 60 * 1000;
  return Boolean(expiresAt) && expiresAt <= Date.now();
}

function removeExpired() {
  for (const id of fs.readdirSync(storiesDir)) {
    if (!isValidId(id) || jobs.has(id)) continue;
    const meta = readMeta(id);
    if (!meta || isExpired(meta)) {
      fs.rmSync(storyDir(id), {recursive: true, force: true});
    }
  }
}

// "Indian Rupee Outlook" -> indian-rupee-outlook.mp4
export function videoFileName(job) {
  const slug = (job.title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  return `${slug || job.id}.mp4`;
}

export function getJob(id) {
  const job = jobs.get(id) || readMeta(id);
  return job && !isExpired(job) ? job : null;
}

export function deleteVideo(id) {
  if (jobs.has(id)) {
    throw new Error('This video is still being made');
  }
  fs.rmSync(storyDir(id), {recursive: true, force: true});
}

export function createJob(url, voice) {
  const id = uniqid();
  fs.mkdirSync(storyDir(id), {recursive: true});
  const job = {
    id,
    url,
    voice,
    status: 'queued',
    step: null,
    detail: '',
    title: '',
    script: [],
    warnings: [],
    error: null,
    createdAt: new Date().toISOString(),
  };
  jobs.set(id, job);
  save(job);
  queue = queue.then(() => runJob(job));
  return job;
}

async function runJob(job) {
  const dir = storyDir(job.id);
  try {
    const startedAt = Date.now();
    save(job, {status: 'working', step: 'reading'});
    const article = await readArticle(job.url);

    save(job, {step: 'writing'});
    const script = await writeScript(article);
    save(job, {title: script.title, script: script.parts.map(part => part.text)});

    save(job, {step: 'voice'});
    const segments = [];
    for (const [i, part] of script.parts.entries()) {
      save(job, {detail: `Part ${i + 1} of ${script.parts.length}`});
      const audio = path.join(dir, `voice-${i + 1}.mp3`);
      const words = await synthesize(part.text, job.voice, audio);
      segments.push({audio, words, duration: await getDuration(audio)});
    }

    save(job, {step: 'images'});
    for (const [i, part] of script.parts.entries()) {
      const detail = `Image ${i + 1} of ${script.parts.length}`;
      save(job, {detail});
      const image = path.join(dir, `image-${i + 1}.jpg`);
      const onWait = seconds => save(job, {detail: `${detail} (image limit, waiting ${seconds}s)`});
      if (!await generateImage(part.image, image, i, onWait)) {
        job.warnings.push(`Image ${i + 1} could not be generated, a plain background was used`);
      }
      segments[i].image = image;
    }

    save(job, {step: 'rendering', detail: ''});
    await renderVideo(segments, path.join(dir, 'final.mp4'), rootDir);
    await makeThumbnail(segments[0].image, path.join(dir, 'thumb.jpg'));

    removeWorkFiles(job.id);
    save(job, {
      status: 'done',
      step: null,
      detail: '',
      finishedAt: new Date().toISOString(),
      expiresAt: minutesFromNow(VIDEO_TTL_MINUTES),
    });
    const length = Math.round(segments.reduce((sum, segment) => sum + segment.duration, 0));
    const took = Math.round((Date.now() - startedAt) / 1000);
    console.log(`Video created: "${job.title}" -> ${videoFileName(job)} (${length}s video, made in ${took}s)`);
  } catch (e) {
    console.error(`Video failed: ${job.url}\n  ${e.message}`);
    // ffmpeg / TTS errors are too technical to show, the full error is in the log
    save(job, {
      status: 'error',
      error: STEP_ERRORS[job.step] || e.message,
      expiresAt: minutesFromNow(ERROR_TTL_MINUTES),
    });
    removeWorkFiles(job.id);
  } finally {
    jobs.delete(job.id);
  }
}
