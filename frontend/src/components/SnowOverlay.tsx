"use client";

import { useEffect, useRef, useState } from "react";

export default function SnowOverlay() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const prefersReduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduce) {
      setPaused(true);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const flakes = Array.from({ length: 36 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: Math.random() * 2.4 + 1,
      vy: Math.random() * 0.001 + 0.0004,
      vx: (Math.random() - 0.5) * 0.0004,
      a: Math.random() * 0.45 + 0.25,
    }));

    const resize = () => {
      if (!canvas.parentElement) return;
      canvas.width = canvas.parentElement.clientWidth;
      canvas.height = canvas.parentElement.clientHeight;
    };
    resize();
    window.addEventListener("resize", resize);

    let raf = 0;
    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (paused) return;
      for (const f of flakes) {
        f.y += f.vy;
        f.x += f.vx;
        if (f.y > 1) {
          f.y = -0.02;
          f.x = Math.random();
        }
        ctx.beginPath();
        ctx.arc(f.x * canvas.width, f.y * canvas.height, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${f.a})`;
        ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    };

    if (!paused) draw();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [paused]);

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full z-10"
      />
      <button
        type="button"
        onClick={() => setPaused((p) => !p)}
        className="absolute bottom-3 right-3 z-20 px-3 py-1 rounded-full text-xs font-semibold bg-white/85 text-plum border border-white shadow-sm hover:bg-white"
      >
        {paused ? "Play Snow" : "Pause Snow"}
      </button>
    </>
  );
}
