# backend

Express server that reads the article, writes the script, records the voiceover, generates the images and renders the video.

```bash
bun install
bun start
```

No API keys are needed. Optional settings are listed in `.env.example`. See the [main README](../README.md) for details.

| File | What it does |
| --- | --- |
| `index.js` | API routes |
| `lib/jobs.js` | Runs the steps for each video, one at a time, and deletes expired videos |
| `lib/article.js` | Reads the article text from a URL |
| `lib/script.js` | Asks the LLM for the 3-part script |
| `lib/voice.js` | Edge TTS voiceover with word timings |
| `lib/images.js` | Cloudflare / Pollinations images, with fallbacks |
| `lib/video.js` | FFmpeg rendering (zoom, captions, joining parts) |
| `lib/ffmpeg.js` | Runs FFmpeg and reads audio durations |
| `lib/quiet-warnings.js` | Hides a harmless Bun warning from the voice library |
