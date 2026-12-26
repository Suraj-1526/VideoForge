import axios from "axios";
import {FormEvent, useEffect, useState} from "react";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080';

function randomIntFromInterval(min:number, max:number) { // min and max included
  return Math.floor(Math.random() * (max - min + 1) + min);
}

function getErrorMessage(e:unknown) {
  if (axios.isAxiosError(e) && typeof e.response?.data === 'string') {
    return e.response.data;
  }
  return 'Something went wrong. Is the backend running?';
}

function App() {
  const [url, setUrl] = useState('');
  const [loadingMessage, setLoadingMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [samples, setSamples] = useState<string[]>([]);
  const [activeSampleIndex, setActiveSampleIndex] = useState<null|number>(null);

  useEffect(() => {
    axios.get(API_URL + '/samples')
      .then(response => setSamples(response.data))
      .catch(() => setSamples([]));
  }, []);

  useEffect(() => {
    if (!samples.length) return;
    const randomSample = () => {
      setActiveSampleIndex(randomIntFromInterval(0, samples.length - 1));
    };
    randomSample();
    const interval = setInterval(randomSample, 3000);
    return () => clearInterval(interval);
  }, [samples]);

  async function handleSubmit(ev:FormEvent) {
    ev.preventDefault();
    setErrorMessage('');
    try {
      setLoadingMessage('Generating assets...');
      const assetsResponse = await axios.get(
        API_URL + '/create-story?url=' + encodeURIComponent(url)
      );
      const id = assetsResponse.data;
      setLoadingMessage('Preparing your video...');
      const videoResponse = await axios.get(API_URL + '/build-video?id=' + encodeURIComponent(id));
      window.location.href = API_URL + '/' + videoResponse.data;
    } catch (e) {
      setErrorMessage(getErrorMessage(e));
    } finally {
      setLoadingMessage('');
    }
  }

  return (
    <>
      {loadingMessage && (
        <div className="fixed inset-0 z-20 bg-black/90 flex justify-center items-center">
          <p className="text-4xl text-center">
            {loadingMessage}
          </p>
        </div>
      )}
      <main className="max-w-2xl mx-auto flex gap-16 px-4">
        <div className="py-8 flex flex-col justify-center">
          <h1 className="text-4xl font-bold uppercase mb-4">
            <span className="text-5xl">
              URL to Video
            </span>
            <br />
            <span className="bg-gradient-to-br from-emerald-300 from-30% to-sky-300 bg-clip-text text-transparent">
              with power of AI
            </span>
          </h1>
          <form
            onSubmit={handleSubmit}
            className="grid gap-2">
            <input
              className="border-2 rounded-full bg-transparent text-white px-4 py-2 grow"
              value={url}
              onChange={ev => setUrl(ev.target.value)}
              type="url" placeholder="https://..." required/>
            <button
              className="bg-emerald-500 text-white px-4 py-2 rounded-full uppercase"
              type="submit">
              Create&nbsp;video
            </button>
          </form>
          {errorMessage && (
            <p className="text-red-400 mt-2">{errorMessage}</p>
          )}
        </div>
        <div className="py-4">
          <div className="text-gray-500 w-[240px] h-[380px] relative">
            {samples.length > 0 && samples.map((sample,samplesKey) => (
              <video
                key={sample}
                playsInline={true}
                muted={true}
                controls={false}
                loop={true}
                autoPlay={true}
                className="shadow-4xl shadow-sky-400 rounded-2xl overflow-hidden absolute top-2 transition-all duration-300"
                style={{
                  opacity: samplesKey === activeSampleIndex ? '1': '0',
                  transform: 'rotateZ(3deg)'
                }}
                src={API_URL + '/' + sample + '/final.mp4'}></video>
            ))}
          </div>
        </div>
      </main>
    </>
  )
}

export default App
