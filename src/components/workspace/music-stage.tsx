"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

export function MusicStage({ title, src, demo = false }: { title: string; src?: string | null; demo?: boolean }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [playing, setPlaying] = useState(false);
  const source = src || (demo ? "/previews/deck-pulse.wav" : "");

  useEffect(() => {
    const canvas = canvasRef.current;
    const audio = audioRef.current;
    if (!canvas || !audio) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = "#07060d";
      ctx.fillRect(0, 0, w, h);
      const t = audio.currentTime;
      for (let i = 0; i < 48; i += 1) {
        const amp = playing ? 18 + Math.abs(Math.sin(t * 6 + i * 0.4)) * 70 : 10 + (i % 5) * 3;
        const x = 16 + i * 14;
        ctx.fillStyle = i % 3 === 0 ? "#ff4fd8" : "#5ce1ff";
        ctx.fillRect(x, h / 2 - amp / 2, 8, amp);
      }
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [playing, source]);

  return (
    <div className="flex h-full flex-col gap-3">
      <canvas ref={canvasRef} width={720} height={220} className="h-auto w-full max-w-full flex-1 rounded-xl bg-black" />
      <div className="flex items-center justify-between gap-3">
        <p className="truncate text-sm text-cyan-100/80">{title}</p>
        <Button
          type="button"
          onClick={() => {
            const audio = audioRef.current;
            if (!audio) return;
            if (audio.paused) {
              void audio.play();
              setPlaying(true);
            } else {
              audio.pause();
              setPlaying(false);
            }
          }}
        >
          {playing ? "Pause" : "Play"}
        </Button>
      </div>
      <audio ref={audioRef} src={source} onEnded={() => setPlaying(false)} preload="metadata" />
      {!src && demo ? <p className="text-xs text-white/45">Interface loop. The real master plays when Oversight can see the WAV.</p> : null}
      {!src && !demo ? <p className="text-xs text-white/45">This file cannot play in the browser. Use Continue to open it in the music app.</p> : null}
    </div>
  );
}
