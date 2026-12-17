import { useEffect, useState } from 'react';

export function usePlayback(total: number, reviewed = false) {
  const [time, setTime] = useState(reviewed ? total : 0);
  const [paused, setPaused] = useState(false);
  const done = time >= total;
  const playing = !paused && !done;

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const delta = now - last;
      last = now;
      setTime(previous => Math.min(total, previous + delta));
    }, 55);
    return () => window.clearInterval(timer);
  }, [playing, total]);

  function restart() {
    setTime(0);
    setPaused(false);
  }

  return { time, paused, playing, done, setPaused, restart, skip: () => setTime(total) };
}
