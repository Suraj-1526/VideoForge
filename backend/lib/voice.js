import fs from 'fs';
import './quiet-warnings.js';
import {MsEdgeTTS, OUTPUT_FORMAT} from 'msedge-tts';

// Microsoft Edge "read aloud" voices: free, no key, and they report when
// every word is spoken, which is what the captions are built from.
export const VOICES = [
  {id: 'en-US-AndrewNeural', label: 'Andrew', accent: 'US'},
  {id: 'en-US-AvaNeural', label: 'Ava', accent: 'US'},
  {id: 'en-US-BrianNeural', label: 'Brian', accent: 'US'},
  {id: 'en-US-EmmaNeural', label: 'Emma', accent: 'US'},
  {id: 'en-GB-RyanNeural', label: 'Ryan', accent: 'UK'},
  {id: 'en-GB-SoniaNeural', label: 'Sonia', accent: 'UK'},
  {id: 'en-IN-PrabhatNeural', label: 'Prabhat', accent: 'India'},
  {id: 'en-IN-NeerjaNeural', label: 'Neerja', accent: 'India'},
];
export const DEFAULT_VOICE = VOICES[0].id;

const TICKS_PER_SECOND = 10_000_000;

function escapeXml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function parseWordBoundaries(chunks) {
  const words = [];
  for (const chunk of chunks) {
    let data;
    try {
      data = JSON.parse(chunk);
    } catch {
      continue;
    }
    for (const item of data.Metadata || []) {
      if (item.Type !== 'WordBoundary') continue;
      const {Offset, Duration, text} = item.Data;
      words.push({
        word: text.Text,
        start: Offset / TICKS_PER_SECOND,
        end: (Offset + Duration) / TICKS_PER_SECOND,
      });
    }
  }
  return words;
}

// writes an mp3 and returns the timing of every spoken word
export async function synthesize(text, voice, file) {
  const tts = new MsEdgeTTS();
  await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3, {
    wordBoundaryEnabled: true,
  });

  const {audioStream, metadataStream} = tts.toStream(escapeXml(text));
  const audio = [];
  const metadata = [];
  audioStream.on('data', chunk => audio.push(chunk));
  metadataStream?.on('data', chunk => metadata.push(chunk.toString()));

  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('voice generation timed out')), 60000);
      audioStream.on('close', () => {
        clearTimeout(timer);
        resolve();
      });
      audioStream.on('error', reject);
    });
  } finally {
    tts.close();
  }

  if (!audio.length) {
    throw new Error('voice generation returned no audio');
  }
  fs.writeFileSync(file, Buffer.concat(audio));
  return parseWordBoundaries(metadata);
}
