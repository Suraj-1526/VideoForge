import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import {fileURLToPath} from 'url';
import {parseUrl} from './lib/article.js';
import {VOICES, DEFAULT_VOICE} from './lib/voice.js';
import {STEPS, initJobs, createJob, getJob, deleteVideo, isValidId, videoFileName} from './lib/jobs.js';
import {imageProvider} from './lib/images.js';

const PORT = process.env.PORT || 8080;
const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const STORIES_DIR = path.join(ROOT_DIR, 'stories');

initJobs({storiesDir: STORIES_DIR, rootDir: ROOT_DIR});

const app = express();
app.use(cors());
app.use(express.json());
// only the video and its thumbnail are public, and only until the video expires
app.use('/media/:id', (req, res, next) => {
  const allowed = ['/final.mp4', '/thumb.jpg'].includes(req.path);
  if (!allowed || !isValidId(req.params.id) || getJob(req.params.id)?.status !== 'done') {
    return res.status(404).end();
  }
  next();
});
app.use('/media', express.static(STORIES_DIR, {index: false}));

function toResponse(job) {
  const done = job.status === 'done';
  return {
    ...job,
    videoUrl: done ? `/media/${job.id}/final.mp4` : null,
    thumbUrl: done ? `/media/${job.id}/thumb.jpg` : null,
    downloadUrl: done ? `/api/videos/${job.id}/download` : null,
  };
}

app.get('/api/health', (req, res) => {
  res.json({ok: true});
});

app.get('/api/options', (req, res) => {
  res.json({voices: VOICES, defaultVoice: DEFAULT_VOICE, steps: STEPS});
});

app.post('/api/videos', (req, res) => {
  const url = parseUrl(req.body?.url);
  if (!url) {
    return res.status(400).json({error: 'Please enter a valid public http(s) link'});
  }
  const voice = VOICES.some(v => v.id === req.body?.voice) ? req.body.voice : DEFAULT_VOICE;
  const job = createJob(url, voice);
  res.status(202).json(toResponse(job));
});

app.get('/api/videos/:id', (req, res) => {
  const job = isValidId(req.params.id) && getJob(req.params.id);
  if (!job) {
    return res.status(404).json({error: 'Video not found'});
  }
  res.json(toResponse(job));
});

app.get('/api/videos/:id/download', (req, res) => {
  const job = isValidId(req.params.id) && getJob(req.params.id);
  const file = job && path.join(STORIES_DIR, job.id, 'final.mp4');
  if (!job || job.status !== 'done' || !fs.existsSync(file)) {
    return res.status(404).json({error: 'Video not found'});
  }
  res.download(file, videoFileName(job));
});

app.delete('/api/videos/:id', (req, res) => {
  if (!isValidId(req.params.id) || !getJob(req.params.id)) {
    return res.status(404).json({error: 'Video not found'});
  }
  try {
    deleteVideo(req.params.id);
    res.status(204).end();
  } catch (e) {
    res.status(409).json({error: e.message});
  }
});

app.listen(PORT, () => {
  console.log(`Backend running at http://localhost:${PORT}`);
  if (imageProvider !== 'cloudflare') {
    console.log('Cloudflare is not set up, images will come from Pollinations (slower, with watermark)');
  }
});
