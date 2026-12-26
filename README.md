# VideoForge - URL to AI Video Generator

Turn any article into a short, ready-to-post vertical video. Paste a link and VideoForge reads the page, writes a punchy script, generates matching visuals, records a natural voiceover and burns in word-by-word captions, all in about a minute.

**Free to run, no paid APIs.**

## Features

- **One link in, one video out** - 1080x1920 MP4 sized for Instagram Reels, YouTube Shorts and TikTok
- **AI script** - the article is condensed into a ~100 word, 3-part story
- **AI visuals** - a matching image for every part, with a slow zoom so the video never feels static
- **Natural voiceover** - 8 neural voices (US, UK and Indian English)
- **Word-by-word captions** - timed exactly to the voice, in a bold caption font
- **Live progress** - every step is shown while the video is made
- **Preview and download** - the video plays right on the page; nothing is stored long term

## How it works

1. **Read** - the backend downloads the page and pulls out the article text with Mozilla Readability. If a site blocks the request, it falls back to the free [Jina Reader](https://jina.ai/reader).
2. **Write** - an LLM turns the article into a ~100 word script in 3 parts, each with a description for a b-roll image.
3. **Voice** - each part is read out with a Microsoft Edge neural voice. The voice service also reports when every word is spoken, which is what the captions are timed from.
4. **Images** - an image is generated for every part with Cloudflare Workers AI (FLUX.1 schnell) and placed on a 9:16 frame over a blurred copy of itself. Without Cloudflare set up, [Pollinations](https://pollinations.ai) is used instead.
5. **Render** - FFmpeg adds a slow zoom to each image, draws the captions one word at a time and joins the parts into a 1080x1920 MP4.

The frontend shows the progress live, then plays the finished video right on the page with a download button.

**Videos are not stored.** A finished video is kept on the server for 1 hour (`VIDEO_TTL_MINUTES`) so it can be previewed and downloaded, then it is deleted automatically. It can also be deleted straight away from the page.

## Free services used

| Step | Default (free, no key) | Optional upgrade |
| --- | --- | --- |
| Script | Pollinations text API | Any OpenAI compatible API: Gemini or Groq (free keys), Ollama (local), OpenAI |
| Images | Pollinations image API (1 image / ~45s, small watermark) | Cloudflare Workers AI (free account, no watermark, no wait) or a Pollinations key |
| Voice + caption timing | Microsoft Edge TTS | - |
| Reading pages | Direct fetch, Jina Reader as fallback | - |

Without any keys, one video takes about 2-3 minutes, mostly waiting for the Pollinations image limit. With Cloudflare it is usually under a minute.

## Tech stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS
- **Backend:** Bun, Express, FFmpeg (ffmpeg-static), msedge-tts, Readability

## Getting started

### Requirements

- [Bun](https://bun.sh) 1.1+ for the backend
- [Node.js](https://nodejs.org) 18+ for the frontend (Bun works too, see the note below)

FFmpeg is installed automatically with the npm package, nothing else to set up.

### Backend

```bash
cd backend
bun install
bun start          # http://localhost:8080
```

That's it, no keys needed. Optional settings go in `backend/.env` (see `.env.example`); Bun loads it automatically.

#### Images without watermark (recommended)

1. Create a free account at [dash.cloudflare.com](https://dash.cloudflare.com).
2. Copy your **Account ID** from the dashboard URL (`dash.cloudflare.com/<account id>/...`).
3. Go to **My Profile > API Tokens > Create Token**, pick the **Workers AI** template, then **Create Token** and copy it.
4. Add both to `backend/.env`:
   ```
   CLOUDFLARE_ACCOUNT_ID=your-account-id
   CLOUDFLARE_API_TOKEN=your-token
   ```
5. Restart the backend. If the values are missing it prints a warning that images will come from Pollinations.

The free Cloudflare plan includes 10,000 Neurons per day (resets at 00:00 UTC), which is roughly 10-30 videos a day. On the free plan nothing is billed: once the daily allowance is used up, Cloudflare returns an error and VideoForge switches to Pollinations for the rest of the day.

### Frontend

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

If the backend runs somewhere other than `http://localhost:8080`, set `VITE_API_URL` in `frontend/.env` (see `frontend/.env.example`).

> **Note:** `bun run dev` also works, but on Windows the dev server reserves about 4.7 GB of memory when started through Bun, compared with about 150 MB through npm. On machines with little RAM this can leave FFmpeg without enough memory to render.

## API

| Endpoint | Description |
| --- | --- |
| `POST /api/videos` | Body `{"url": "...", "voice": "en-US-AndrewNeural"}`. Starts a job and returns it with its `id`. |
| `GET /api/videos/:id` | Job status: `queued`, `working`, `done` or `error`, plus the current step. |
| `GET /api/videos/:id/download` | Downloads the MP4. |
| `DELETE /api/videos/:id` | Deletes a video right away. |
| `GET /api/options` | Available voices and the list of steps. |

Videos are made one at a time in `backend/stories/<id>/`. Work files are removed as soon as the video is done, and the video itself is deleted when it expires (checked every 5 minutes and on startup).

## Credits

- Caption font: [Anton](https://fonts.google.com/specimen/Anton) by Vernon Adams, SIL Open Font License (`backend/assets/fonts/OFL.txt`)
- Images by Cloudflare Workers AI / [Pollinations](https://pollinations.ai), voices by Microsoft Edge TTS

## License

MIT, see [LICENSE](LICENSE).
