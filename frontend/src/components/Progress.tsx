import {useEffect, useState} from "react";
import {Step, Video} from "../api";
import {CheckIcon, Spinner} from "./Icons";

function formatElapsed(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = String(seconds % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export default function Progress({job, steps}: {job: Video; steps: Step[]}) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const elapsed = Math.max(0, Math.floor((now - new Date(job.createdAt).getTime()) / 1000));
  const currentIndex = job.status === 'queued' ? -1 : steps.findIndex(step => step.id === job.step);

  return (
    <div className="absolute inset-0 flex flex-col justify-center gap-6 p-6 bg-gradient-to-b from-slate-900 to-black">
      <div>
        <p className="text-xs uppercase tracking-widest text-emerald-300">
          {job.status === 'queued' ? 'Waiting in queue' : 'Creating your video'}
        </p>
        <p className="text-3xl font-bold tabular-nums mt-1">{formatElapsed(elapsed)}</p>
      </div>
      <ol className="space-y-4">
        {steps.map((step, i) => {
          const state = i < currentIndex ? 'done' : i === currentIndex ? 'active' : 'todo';
          return (
            <li key={step.id} className="flex gap-3">
              <span className={`mt-0.5 grid place-items-center w-6 h-6 rounded-full shrink-0 ${
                state === 'done' ? 'bg-emerald-500 text-black'
                  : state === 'active' ? 'text-emerald-300'
                  : 'border border-white/20'}`}>
                {state === 'done' && <CheckIcon className="w-4 h-4"/>}
                {state === 'active' && <Spinner className="w-6 h-6"/>}
              </span>
              <div>
                <p className={state === 'todo' ? 'text-gray-500' : 'text-white'}>{step.label}</p>
                {state === 'active' && job.detail && (
                  <p className="text-xs text-gray-400 mt-0.5">{job.detail}</p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <p className="text-xs text-gray-500">Usually takes 2 to 3 minutes on the free tier.</p>
    </div>
  );
}
