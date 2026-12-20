"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import gsap from "gsap";

export default function KosaMascot() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const mascotWrapRef = useRef<HTMLDivElement | null>(null);
  const shadowRef = useRef<HTMLDivElement | null>(null);
  const lanternGlowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    const wrap = mascotWrapRef.current;
    if (!root || !wrap) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    const ctx = gsap.context(() => {
      // Gentle elastic levitation + synced ground shadow
      gsap.to(wrap, {
        y: -12,
        duration: 2.2,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
      });

      if (shadowRef.current) {
        gsap.to(shadowRef.current, {
          scaleX: 0.86,
          opacity: 0.14,
          duration: 2.2,
          repeat: -1,
          yoyo: true,
          ease: "sine.inOut",
        });
      }

      if (lanternGlowRef.current) {
        gsap.to(lanternGlowRef.current, {
          scale: 1.18,
          opacity: 0.9,
          duration: 1.5,
          repeat: -1,
          yoyo: true,
          ease: "sine.inOut",
        });
      }

      // Smooth 60fps pointer tracking tilt toward cursor
      const leanRot = gsap.quickTo(wrap, "rotation", { duration: 0.45, ease: "power3.out" });
      const leanX = gsap.quickTo(wrap, "x", { duration: 0.45, ease: "power3.out" });
      const leanY = gsap.quickTo(wrap, "y", { duration: 0.45, ease: "power3.out" });

      const onPointerMove = (e: PointerEvent) => {
        const rect = root.getBoundingClientRect();
        const nx = Math.max(-1, Math.min(1, (e.clientX - (rect.left + rect.width / 2)) / 260));
        const ny = Math.max(-1, Math.min(1, (e.clientY - (rect.top + rect.height / 2)) / 260));
        leanRot(nx * 5);
        leanX(nx * 8);
        leanY(-6 + ny * 6);
      };

      window.addEventListener("pointermove", onPointerMove, { passive: true });
      return () => window.removeEventListener("pointermove", onPointerMove);
    }, rootRef);

    return () => ctx.revert();
  }, []);

  const handleSquish = () => {
    const wrap = mascotWrapRef.current;
    if (!wrap) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    gsap.fromTo(
      wrap,
      { scaleX: 1.13, scaleY: 0.88, transformOrigin: "bottom center" },
      {
        scaleX: 1,
        scaleY: 1,
        duration: 0.78,
        ease: "elastic.out(1.15, 0.35)",
      }
    );
  };

  return (
    <div
      ref={rootRef}
      onClick={handleSquish}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleSquish();
        }
      }}
      aria-label="Interactive Kosa 3D mascot, click to bounce"
      className="relative w-72 h-72 sm:w-96 sm:h-96 flex items-center justify-center select-none cursor-pointer focus:outline-none"
    >
      {/* Warm Brass Lantern Glow Halo */}
      <div
        ref={lanternGlowRef}
        aria-hidden="true"
        className="absolute right-6 bottom-16 w-40 h-40 rounded-full pointer-events-none"
        style={{
          background:
            "radial-gradient(circle, rgba(255,206,0,0.65) 0%, rgba(251,101,1,0.22) 55%, transparent 78%)",
        }}
      />

      {/* Ground Shadow */}
      <div
        ref={shadowRef}
        aria-hidden="true"
        className="absolute bottom-5 w-44 h-6 rounded-full bg-plum/20 blur-sm pointer-events-none"
      />

      {/* Live Transparent PNG 3D Mascot + GSAP Physics */}
      <div ref={mascotWrapRef} className="relative z-10 w-full h-full">
        <Image
          src="/images/kosa-mascot-clean.png"
          alt="Kosa 3D winter mascot holding a warm glowing brass lantern"
          fill
          priority
          sizes="(max-width: 640px) 288px, 384px"
          className="object-contain drop-shadow-xl pointer-events-none"
        />
      </div>
    </div>
  );
}
