"use client";

import { useEffect, useRef } from "react";

export function GameStage({ title, src }: { title: string; src?: string | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (src) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let frame = 0;
    let raf = 0;
    const keys = new Set<string>();
    const player = { x: 80, y: 150, vx: 0 };

    const onKey = (event: KeyboardEvent, down: boolean) => {
      if (["ArrowLeft", "ArrowRight", "a", "d", " "].includes(event.key)) {
        event.preventDefault();
        if (down) keys.add(event.key);
        else keys.delete(event.key);
      }
    };
    const down = (event: KeyboardEvent) => onKey(event, true);
    const up = (event: KeyboardEvent) => onKey(event, false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);

    const draw = () => {
      frame += 1;
      const w = canvas.width;
      const h = canvas.height;
      if (keys.has("ArrowLeft") || keys.has("a")) player.vx = -3.2;
      else if (keys.has("ArrowRight") || keys.has("d")) player.vx = 3.2;
      else player.vx *= 0.8;
      player.x = Math.max(24, Math.min(w - 24, player.x + player.vx));

      ctx.fillStyle = "#050814";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(92,225,255,0.18)";
      for (let x = 0; x < w; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      ctx.fillStyle = "#12203a";
      ctx.fillRect(0, h - 36, w, 36);
      ctx.fillStyle = "#5ce1ff";
      ctx.shadowColor = "#5ce1ff";
      ctx.shadowBlur = 16;
      ctx.fillRect(player.x - 10, player.y, 20, 28);
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#ffb020";
      const orbX = w * 0.7 + Math.sin(frame / 24) * 40;
      ctx.beginPath();
      ctx.arc(orbX, 90 + Math.cos(frame / 18) * 16, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(232,244,255,0.8)";
      ctx.font = "12px ui-monospace, monospace";
      ctx.fillText(`${title}  ·  A/D to move`, 16, 22);
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [src, title]);

  if (src) {
    return (
      <iframe
        title={`${title} preview`}
        src={src}
        className="h-[280px] w-full max-w-full rounded-xl border border-cyan-300/20 bg-white"
        sandbox="allow-scripts allow-same-origin allow-pointer-lock"
      />
    );
  }

  return <canvas ref={canvasRef} width={720} height={360} className="h-auto w-full max-w-full rounded-xl bg-black" />;
}
