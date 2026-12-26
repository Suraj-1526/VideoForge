import express from 'express';
import uniqid from 'uniqid';
import fs from 'fs';
import cors from 'cors';
import {GPTScript, RunEventType} from "@gptscript-ai/gptscript";
import ffmpeg from 'fluent-ffmpeg';
import ffmpegPath from "ffmpeg-static";
import path from 'path';

const PORT = process.env.PORT || 8080;
const STORIES_DIR = './stories';

const app = express();
app.use(cors());
app.use(express.static(STORIES_DIR));

fs.mkdirSync(STORIES_DIR, {recursive: true});
ffmpeg.setFfmpegPath(ffmpegPath);
const g = new GPTScript();

// files produced by story.gpt -> names used while building the video
const ASSET_RENAMES = [
  ['b-roll-1.png', '1.png'],
  ['b-roll-2.png', '2.png'],
  ['b-roll-3.png', '3.png'],
  ['voiceover-1.mp3', '1.mp3'],
  ['voiceover-2.mp3', '2.mp3'],
  ['voiceover-3.mp3', '3.mp3'],
  ['voiceover-1.txt', 'transcription-1.json'],
  ['voiceover-2.txt', 'transcription-2.json'],
  ['voiceover-3.txt', 'transcription-3.json'],
];

function isValidId(id) {
  return typeof id === 'string' && /^[a-z0-9]{6,}$/.test(id);
}

function parseUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

// drawtext needs two levels of escaping: once for the option value and
// once more for the filtergraph itself
function escapeDrawtext(text) {
  const optionLevel = text.replace(/[\\':]/g, ch => '\\' + ch);
  return optionLevel.replace(/[\\'\[\],;]/g, ch => '\\' + ch);
}

app.get('/test', (req, res) => {
  return res.json('test ok');
});

app.get('/create-story', async (req, res) => {
  const url = parseUrl(req.query.url);
  if (!url) {
    return res.status(400).json('error. invalid url');
  }
  if (!process.env.OPENAI_API_KEY) {
    return res.status(500).json('error. OPENAI_API_KEY is not set on the server');
  }

  const dir = uniqid();
  const storyPath = `${STORIES_DIR}/${dir}`;
  fs.mkdirSync(storyPath, {recursive: true});

  console.log({url, dir});

  const opts = {
    input: `--url ${url} --dir ${storyPath}`,
    disableCache: true,
  };
  try {
    const run = await g.run('./story.gpt', opts);

    run.on(RunEventType.Event, ev => {
      if (ev.type === RunEventType.CallFinish && ev.output) {
        console.log(ev.output);
      }
    });
    await run.text();
    return res.json(dir);
  } catch (e) {
    console.error(e);
    return res.status(500).json('error. could not generate story assets');
  }
});

app.get('/build-video', async (req, res) => {
  const id = req.query.id;
  if (!isValidId(id)) {
    return res.status(400).json('error. missing or invalid id');
  }
  const dir = path.join(STORIES_DIR, id);
  if (!fs.existsSync(dir)) {
    return res.status(404).json('error. story not found');
  }

  try {
    if (!fs.existsSync(path.join(dir, '1.png'))) {
      const missing = ASSET_RENAMES
        .map(([from]) => from)
        .filter(file => !fs.existsSync(path.join(dir, file)));
      if (missing.length) {
        return res.status(422).json(`error. missing assets: ${missing.join(', ')}`);
      }
      for (const [from, to] of ASSET_RENAMES) {
        fs.renameSync(path.join(dir, from), path.join(dir, to));
      }
    }

    const images = ['1.png', '2.png', '3.png'];
    const audio = ['1.mp3', '2.mp3', '3.mp3'];
    const transcriptions = [
      'transcription-1.json',
      'transcription-2.json',
      'transcription-3.json'
    ];

    for (let i = 0; i < images.length; i++) {
      const inputImage = path.join(dir, images[i]);
      const inputAudio = path.join(dir, audio[i]);
      const inputTranscription = path.join(dir, transcriptions[i]);
      const outputVideo = path.join(dir, `output_${i}.mp4`);

      // read the transcription file
      const transcription = JSON.parse(fs.readFileSync(inputTranscription, 'utf8'));
      const words = transcription.words || [];
      const duration = parseFloat(transcription.duration).toFixed(2);

      // one drawtext per word, only visible while that word is spoken
      const drawtextFilter = words.map(wordInfo => {
        const word = escapeDrawtext(String(wordInfo.word).trim());
        const start = parseFloat(wordInfo.start).toFixed(2);
        const end = parseFloat(wordInfo.end).toFixed(2);
        return `drawtext=text=${word}:expansion=none:fontcolor=white:fontsize=96:borderw=4:bordercolor=black:x=(w-text_w)/2:y=(h*3/4)-text_h:enable='between(t\\,${start}\\,${end})'`;
      }).join(',');

      console.log(`Processing: ${inputImage} and ${inputAudio}`);

      await new Promise((resolve, reject) => {
        const command = ffmpeg()
          .input(inputImage)
          .loop(duration)
          .input(inputAudio)
          .audioCodec('copy')
          .outputOptions('-t', duration, '-pix_fmt', 'yuv420p');
        if (drawtextFilter) {
          command.videoFilter(drawtextFilter);
        }
        command
          .on('error', reject)
          .on('end', resolve)
          .save(outputVideo);
      });

      console.log(`${outputVideo} is complete`);
    }

    // concat demuxer only needs ffmpeg (mergeToFile also needs ffprobe,
    // which ffmpeg-static doesn't ship)
    console.log('Merging 3 videos together');
    const listFile = path.join(dir, 'segments.txt');
    fs.writeFileSync(listFile, images.map((_, i) => `file 'output_${i}.mp4'`).join('\n'));
    await new Promise((resolve, reject) => {
      ffmpeg()
        .input(listFile)
        .inputOptions('-f', 'concat', '-safe', '0')
        .outputOptions('-c', 'copy')
        .on('end', resolve)
        .on('error', reject)
        .save(path.join(dir, 'final.mp4'));
    });

    console.log('done');
    return res.json(`${id}/final.mp4`);
  } catch (e) {
    console.error(e);
    return res.status(500).json('error. could not build video');
  }
});

app.get('/samples', (req, res) => {
  const stories = fs.readdirSync(STORIES_DIR).filter(dir => {
    return isValidId(dir) && fs.existsSync(path.join(STORIES_DIR, dir, 'final.mp4'));
  });
  res.json(stories);
});

app.listen(PORT, () => console.log(`Listening on port ${PORT}`));
