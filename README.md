# URL to AI Video Generator

Paste a link to any article and get back a short vertical video (Reels / TikTok / Shorts style) with AI generated images, a voiceover and word-by-word captions.

## How it works

1. **Story generation** - the backend runs [`story.gpt`](backend/story.gpt) with [GPTScript](https://github.com/gptscript-ai/gptscript). It reads the page, writes a short summary, splits it into 3 parts and for each part generates a b-roll image, a voiceover (text to speech) and a word-level transcription (speech to text).
2. **Video assembly** - FFmpeg turns every image + voiceover pair into a clip, draws each word on screen at the moment it is spoken, and joins the 3 clips into `final.mp4`.
3. **Frontend** - a small React page where you paste the URL. Finished videos are shown as rotating samples on the home page.

## Tech stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, Axios
- **Backend:** Bun, Express, GPTScript, fluent-ffmpeg, ffmpeg-static
- **AI:** OpenAI (through GPTScript tools) for summarising, image generation, TTS and transcription

## Getting started

### Requirements

- [Bun](https://bun.sh) 1.1+
- An OpenAI API key

FFmpeg and the GPTScript binary are installed automatically with the npm packages, nothing else to set up.

### Backend

```bash
cd backend
bun install
```

Set your OpenAI key (see `backend/.env.example`). Bun loads a `.env` file automatically, or you can set it in the shell:

```bash
# macOS / Linux
export OPENAI_API_KEY=sk-...
# Windows PowerShell
$env:OPENAI_API_KEY="sk-..."
```

```bash
bun start          # http://localhost:8080
```

### Frontend

```bash
cd frontend
bun install
bun run dev        # http://localhost:5173
```

If the backend runs somewhere other than `http://localhost:8080`, set `VITE_API_URL` in `frontend/.env` (see `frontend/.env.example`).

## API

| Endpoint | Description |
| --- | --- |
| `GET /create-story?url=<url>` | Generates images, voiceovers and transcriptions for the article. Returns the story id. |
| `GET /build-video?id=<id>` | Builds `final.mp4` from the generated assets. Returns the video path. |
| `GET /samples` | Lists ids of stories that already have a finished video. |
| `GET /<id>/final.mp4` | The generated video file. |

Generated files are stored in `backend/stories/<id>/`.

## Notes

- Generating one video makes several OpenAI calls (chat, image generation, TTS and Whisper), so every run costs a little.
- Story generation usually takes a minute or two, depending on the page and the API.
