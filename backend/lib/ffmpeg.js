import {spawn} from 'child_process';
import ffmpegPath from 'ffmpeg-static';

function run(args, options = {}) {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegPath, args, options);
    let stderr = '';
    proc.stderr.on('data', data => stderr += data);
    proc.on('error', reject);
    proc.on('close', code => resolve({code, stderr}));
  });
}

export async function runFfmpeg(args, options = {}) {
  const {code, stderr} = await run(['-hide_banner', '-loglevel', 'error', '-y', ...args], options);
  if (code !== 0) {
    throw new Error(`ffmpeg failed (code ${code}): ${stderr.trim().slice(-500)}`);
  }
}

// ffmpeg-static has no ffprobe, so read the duration from ffmpeg's own output
export async function getDuration(file) {
  const {stderr} = await run(['-hide_banner', '-i', file]);
  const match = stderr.match(/Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!match) {
    throw new Error(`Could not read duration of ${file}`);
  }
  const [, h, m, s] = match;
  return Number(h) * 3600 + Number(m) * 60 + Number(s);
}
