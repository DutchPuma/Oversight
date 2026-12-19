"use client";

import { useEffect, useRef } from "react";

export function VideoStage({ title, src }: { title: string; src?: string | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (src) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let t = 0;
    const draw = () => {
      t += 0.016;
      const w = canvas.width;
      const h = canvas.height;
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, "#08111f");
      g.addColorStop(1, "#1a0b24");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "rgba(92,225,255,0.85)";
      ctx.fillRect(40 + ((t * 80) % (w - 120)), 70, 90, 54);
      ctx.fillStyle = "rgba(255,176,32,0.8)";
      ctx.fillRect(80, 150, 160 + Math.sin(t) * 30, 18);
      ctx.fillStyle = "rgba(255,255,255,0.7)";
      ctx.font = "13px ui-monospace, monospace";
      ctx.fillText(`${title}  ·  timeline preview`, 16, 24);
      ctx.fillStyle = "rgba(255,255,255,0.2)";
      ctx.fillRect(16, h - 28, w - 32, 6);
      ctx.fillStyle = "#5ce1ff";
      ctx.fillRect(16, h - 28, ((t * 40) % (w - 32)), 6);
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [src, title]);

  if (src) {
    return <video src={src} controls className="h-full w-full max-w-full rounded-xl bg-black" />;
  }
  return <canvas ref={canvasRef} width={720} height={360} className="h-auto w-full max-w-full rounded-xl bg-black" />;
}
