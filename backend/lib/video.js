import fs from 'fs';
import path from 'path';
import {runFfmpeg} from './ffmpeg.js';

const WIDTH = 1080;
const HEIGHT = 1920;
const FPS = 30;
const ZOOM = 0.1;
// relative to the backend folder, which is where ffmpeg runs
// (avoids escaping the drive letter colon of absolute Windows paths)
const FONT = 'assets/fonts/Anton-Regular.ttf';

// drawtext needs two levels of escaping: once for the option value and
// once more for the filtergraph itself
function escapeDrawtext(text) {
  const optionLevel = text.replace(/[\\':]/g, ch => '\\' + ch);
  return optionLevel.replace(/[\\'\[\],;]/g, ch => '\\' + ch);
}

// one big word at a time, kept on screen until the next word starts
function captionFilters(words, duration) {
  return words.map((word, i) => {
    const text = word.word.trim().toUpperCase();
    if (!text) return '';
    const next = words[i + 1];
    const start = word.start.toFixed(2);
    const end = Math.min(next ? next.start : word.end + 0.4, duration).toFixed(2);
    const fontSize = text.length > 11 ? Math.floor(120 * 11 / text.length) : 120;
    return `,drawtext=fontfile=${FONT}:text=${escapeDrawtext(text)}:expansion=none`
      + `:fontsize=${fontSize}:fontcolor=white:borderw=8:bordercolor=black`
      + `:shadowx=0:shadowy=8:shadowcolor=black@0.45`
      + `:x=(w-text_w)/2:y=h*0.70-text_h/2:enable='gte(t,${start})*lt(t,${end})'`;
  }).join('');
}

function segmentFilters(segment, i) {
  const frames = Math.ceil(segment.duration * FPS);
  const length = (frames / FPS).toFixed(3);
  // slow zoom in, then out, then in, so the still images feel alive
  const zoom = i % 2 === 0
    ? `1+${ZOOM}*on/${frames}`
    : `${1 + ZOOM}-${ZOOM}*on/${frames}`;

  const video = `[0:v]scale=${WIDTH * 2}:${HEIGHT * 2}:force_original_aspect_ratio=increase,`
    + `crop=${WIDTH * 2}:${HEIGHT * 2},`
    + `zoompan=z='${zoom}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${WIDTH}x${HEIGHT}:fps=${FPS},`
    + `setsar=1${captionFilters(segment.words, frames / FPS)}[v];`;
  const audio = `[1:a]aresample=44100,apad=whole_dur=${length},atrim=end=${length},asetpts=PTS-STARTPTS[a]`;
  return video + '\n' + audio;
}

// segments: [{image, audio, words, duration}]
// Each part is rendered on its own and then joined without re-encoding.
// Doing it all in one filtergraph makes ffmpeg buffer the later parts in
// memory while the first one is encoded, which runs out of memory.
export async function renderVideo(segments, output, cwd) {
  const dir = path.dirname(output);
  const parts = [];

  for (const [i, segment] of segments.entries()) {
    const filterFile = path.join(dir, `filters-${i + 1}.txt`);
    const part = path.join(dir, `part-${i + 1}.mp4`);
    fs.writeFileSync(filterFile, segmentFilters(segment, i));

    // captions use a font path relative to the backend folder, so run there
    await runFfmpeg([
      '-i', segment.image,
      '-i', segment.audio,
      '-filter_complex_script', filterFile,
      '-map', '[v]', '-map', '[a]',
      // x264 starts ~1.5 threads per core by default, which costs a lot of memory
      // for no gain here (the zoom filter is the slow part)
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-threads', '2', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '128k',
      part,
    ], {cwd});
    parts.push(part);
  }

  const listFile = path.join(dir, 'parts.txt');
  fs.writeFileSync(listFile, parts.map(part => `file '${path.basename(part)}'`).join('\n'));
  await runFfmpeg([
    '-f', 'concat', '-safe', '0', '-i', listFile,
    '-c', 'copy',
    '-movflags', '+faststart',
    output,
  ]);
}

export async function makeThumbnail(image, output) {
  await runFfmpeg([
    '-i', image,
    '-vf', 'scale=540:960:force_original_aspect_ratio=increase,crop=540:960',
    '-frames:v', '1', '-q:v', '4',
    output,
  ]);
}
