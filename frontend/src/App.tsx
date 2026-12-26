import {FormEvent, useEffect, useRef, useState} from "react";
import {
  Options, Video, createVideo, deleteVideo, errorMessage, fullUrl, getOptions, getVideo,
} from "./api";
import Progress from "./components/Progress";
import {DownloadIcon, LinkIcon, PlayIcon, TrashIcon} from "./components/Icons";

// the current video (still being made or finished) survives a page refresh
const CURRENT_VIDEO_KEY = 'currentVideo';

function formatTime(iso?: string) {
  return iso ? new Date(iso).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'}) : '';
}

function App() {
  const [url, setUrl] = useState('');
  const [voice, setVoice] = useState('');
  const [options, setOptions] = useState<Options | null>(null);
  const [video, setVideo] = useState<Video | null>(null);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);

  const working = video !== null && (video.status === 'queued' || video.status === 'working');
  const ready = video !== null && video.status === 'done';

  useEffect(() => {
    getOptions()
      .then(data => {
        setOptions(data);
        setVoice(data.defaultVoice);
      })
      .catch(e => setError(errorMessage(e)));
    const savedId = localStorage.getItem(CURRENT_VIDEO_KEY);
    if (savedId) {
      getVideo(savedId)
        .then(saved => saved.status === 'error' ? localStorage.removeItem(CURRENT_VIDEO_KEY) : setVideo(saved))
        .catch(() => localStorage.removeItem(CURRENT_VIDEO_KEY));
    }
  }, []);

  // poll while the video is being made
  useEffect(() => {
    if (!video || !working) return;
    const timer = setInterval(async () => {
      try {
        const latest = await getVideo(video.id);
        if (latest.status === 'error') {
          localStorage.removeItem(CURRENT_VIDEO_KEY);
          setVideo(null);
          setError(latest.error || 'Could not create the video.');
        } else {
          setVideo(latest);
          if (latest.status === 'done') setUrl('');
        }
      } catch {
        // server might be restarting, keep trying
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [video, working]);

  // when the video expires on the server, clear it here too
  useEffect(() => {
    if (!ready || !video.expiresAt) return;
    const timeLeft = new Date(video.expiresAt).getTime() - Date.now();
    const timer = setTimeout(() => {
      localStorage.removeItem(CURRENT_VIDEO_KEY);
      setVideo(null);
      setError('That video has expired. Create it again if you still need it.');
    }, Math.max(timeLeft, 0));
    return () => clearTimeout(timer);
  }, [ready, video]);

  async function handleSubmit(ev: FormEvent) {
    ev.preventDefault();
    setError('');
    try {
      const created = await createVideo(url, voice);
      localStorage.setItem(CURRENT_VIDEO_KEY, created.id);
      setVideo(created);
      previewRef.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function handleDelete() {
    if (!video || !confirm('Delete this video now? You can no longer download it afterwards.')) return;
    try {
      await deleteVideo(video.id);
    } catch {
      // already gone
    }
    localStorage.removeItem(CURRENT_VIDEO_KEY);
    setVideo(null);
    inputRef.current?.focus();
  }

  function startOver() {
    setUrl('');
    inputRef.current?.focus();
    window.scrollTo({top: 0, behavior: 'smooth'});
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 pb-20">
      <header className="flex items-center py-6">
        <a href="/" className="flex items-center gap-2 font-bold text-lg">
          <span className="grid place-items-center w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-300 to-sky-300 text-slate-950">
            <PlayIcon className="w-4 h-4 ml-0.5"/>
          </span>
          VideoForge
        </a>
      </header>

      <main className="grid lg:grid-cols-[1fr_auto] gap-12 items-center mt-6 lg:mt-12">
        <div>
          <h1 className="text-3xl sm:text-5xl font-bold leading-tight">
            Turn any article into a
            <span className="block bg-gradient-to-br from-emerald-300 from-30% to-sky-300 bg-clip-text text-transparent">
              short video
            </span>
          </h1>
          <p className="text-gray-300 mt-4 max-w-lg">
            Paste a link. AI writes a short script, generates the visuals, records a voiceover and adds
            word-by-word captions, ready for Reels, Shorts or TikTok.
          </p>

          <form onSubmit={handleSubmit} className="mt-8 grid gap-3 max-w-xl">
            <div className="relative">
              <LinkIcon className="w-5 h-5 absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"/>
              <input
                ref={inputRef}
                className="w-full bg-white/5 border border-white/15 focus:border-emerald-300 outline-none rounded-full text-white pl-12 pr-4 py-3"
                value={url}
                onChange={ev => setUrl(ev.target.value)}
                type="url"
                placeholder="https://example.com/some-article"
                required
                disabled={working}/>
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <select
                value={voice}
                onChange={ev => setVoice(ev.target.value)}
                disabled={working || !options}
                className="bg-white/5 border border-white/15 rounded-full px-4 py-3 sm:w-56 outline-none focus:border-emerald-300"
                aria-label="Voice">
                {options?.voices.map(v => (
                  <option key={v.id} value={v.id} className="bg-slate-900">
                    Voice: {v.label} ({v.accent})
                  </option>
                ))}
              </select>
              <button
                className="flex-1 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-semibold px-6 py-3 rounded-full uppercase tracking-wide transition"
                type="submit"
                disabled={working}>
                {working ? 'Creating video...' : 'Create video'}
              </button>
            </div>
          </form>

          {error && (
            <div className="mt-4 max-w-xl rounded-2xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-red-200">
              {error}
            </div>
          )}

          {ready && (
            <div className="mt-8 max-w-xl rounded-2xl border border-white/10 bg-white/5 p-5">
              <p className="text-xs uppercase tracking-widest text-emerald-300">Your video is ready</p>
              <h2 className="text-xl font-semibold mt-1">{video.title || 'Untitled'}</h2>
              <a href={video.url} target="_blank" rel="noreferrer" className="text-sm text-gray-400 hover:text-white break-all">
                {new URL(video.url).hostname}
              </a>
              {video.warnings.length > 0 && (
                <p className="text-sm text-amber-300 mt-2">{video.warnings.join('. ')}</p>
              )}
              <div className="flex flex-wrap gap-3 mt-4">
                <a
                  href={fullUrl(video.downloadUrl)}
                  download
                  className="inline-flex items-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold px-5 py-2 rounded-full transition">
                  <DownloadIcon className="w-4 h-4"/> Download MP4
                </a>
                <button
                  type="button"
                  onClick={startOver}
                  className="px-5 py-2 rounded-full border border-white/20 hover:bg-white/10 transition">
                  Create another
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-gray-400 hover:text-red-300 transition"
                  title="Delete from the server now">
                  <TrashIcon className="w-4 h-4"/> Delete
                </button>
              </div>
              <p className="text-xs text-gray-500 mt-3">
                Videos are not stored. This one is available until {formatTime(video.expiresAt)}, download it to keep it.
              </p>
              {video.script.length > 0 && (
                <details className="mt-4">
                  <summary className="cursor-pointer text-sm text-gray-400 hover:text-white">Show script</summary>
                  <div className="mt-2 space-y-2 text-sm text-gray-300">
                    {video.script.map((part, i) => <p key={i}>{part}</p>)}
                  </div>
                </details>
              )}
            </div>
          )}
        </div>

        <div ref={previewRef} className="justify-self-center">
          <div className="relative w-[270px] sm:w-[300px] aspect-[9/16] rounded-[2.25rem] border-[6px] border-slate-800 bg-black shadow-2xl shadow-sky-500/20 overflow-hidden">
            {working && options ? (
              <Progress job={video} steps={options.steps}/>
            ) : ready ? (
              <video
                key={video.id}
                src={fullUrl(video.videoUrl)}
                poster={fullUrl(video.thumbUrl)}
                className="w-full h-full object-cover"
                controls
                playsInline
                autoPlay/>
            ) : (
              <div className="absolute inset-0 grid place-items-center p-8 text-center text-gray-500">
                <div>
                  <PlayIcon className="w-10 h-10 mx-auto mb-3 text-gray-600"/>
                  Your video will show up here
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

export default App
