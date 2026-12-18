"use client";

import Image from "next/image";

export type StickerKind = "shelter" | "blanket" | "meal" | "coldspot" | "scooter";

export default function Sticker3D({
  kind,
  size = 44,
  className = "",
}: {
  kind: StickerKind;
  size?: number;
  className?: string;
}) {
  if (kind === "shelter") {
    return (
      <div
        className={`relative shrink-0 rounded-2xl bg-[#e6fbf5] flex items-center justify-center overflow-hidden shadow-sm border border-white ${className}`}
        style={{ width: size, height: size }}
      >
        <Image
          src="/images/sticker-shelter.jpg"
          alt="3D Rain Basera shelter icon"
          width={size}
          height={size}
          className="w-full h-full object-contain mix-blend-multiply p-0.5"
        />
      </div>
    );
  }

  if (kind === "blanket") {
    return (
      <div
        className={`relative shrink-0 rounded-2xl bg-[#ffeef2] flex items-center justify-center overflow-hidden shadow-sm border border-white ${className}`}
        style={{ width: size, height: size }}
      >
        <Image
          src="/images/sticker-blanket.jpg"
          alt="3D folded wool blanket icon"
          width={size}
          height={size}
          className="w-full h-full object-contain mix-blend-multiply p-0.5"
        />
      </div>
    );
  }

  if (kind === "meal") {
    return (
      <div
        className={`relative shrink-0 rounded-2xl bg-[#fff4db] flex items-center justify-center shadow-sm border border-white ${className}`}
        style={{ width: size, height: size }}
      >
        <svg viewBox="0 0 64 64" className="w-[82%] h-[82%]" aria-hidden="true">
          <defs>
            <radialGradient id="bowlGrad" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#ffb84d" />
              <stop offset="100%" stopColor="#fb6501" />
            </radialGradient>
            <radialGradient id="soupGrad" cx="40%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#ffe58f" />
              <stop offset="100%" stopColor="#f59e0b" />
            </radialGradient>
          </defs>
          <path d="M22 14c-2 4 2 6 0 10M32 11c-2 4 2 6 0 10M42 14c-2 4 2 6 0 10" stroke="#fb6501" strokeWidth="2.6" strokeLinecap="round" fill="none" opacity="0.7" />
          <path d="M12 31h40c0 13-8.5 22-20 22S12 44 12 31z" fill="url(#bowlGrad)" stroke="#ffffff" strokeWidth="2" />
          <ellipse cx="32" cy="31" rx="20" ry="6" fill="url(#soupGrad)" stroke="#ffffff" strokeWidth="2" />
          <ellipse cx="26" cy="40" rx="4" ry="2" fill="#ffffff" opacity="0.45" transform="rotate(-18 26 40)" />
        </svg>
      </div>
    );
  }

  if (kind === "coldspot") {
    return (
      <div
        className={`relative shrink-0 rounded-2xl bg-[#ffe6ec] flex items-center justify-center shadow-sm border border-white ${className}`}
        style={{ width: size, height: size }}
      >
        <svg viewBox="0 0 64 64" className="w-[80%] h-[80%]" aria-hidden="true">
          <defs>
            <radialGradient id="pinGrad" cx="35%" cy="25%" r="75%">
              <stop offset="0%" stopColor="#ff85a1" />
              <stop offset="100%" stopColor="#ff4c70" />
            </radialGradient>
          </defs>
          <path d="M32 8c-10 0-18 8-18 18 0 12 18 30 18 30s18-18 18-30c0-10-8-18-18-18z" fill="url(#pinGrad)" stroke="#ffffff" strokeWidth="2.5" />
          <circle cx="32" cy="25" r="7" fill="#ffffff" />
          <circle cx="25" cy="18" r="2.2" fill="#ffffff" opacity="0.7" />
        </svg>
      </div>
    );
  }

  // scooter
  return (
    <div
      className={`relative shrink-0 rounded-2xl bg-[#eef2ff] flex items-center justify-center shadow-sm border border-white ${className}`}
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 64 64" className="w-[84%] h-[84%]" aria-hidden="true">
        <defs>
          <linearGradient id="scootBody" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ffb02e" />
            <stop offset="100%" stopColor="#fb6501" />
          </linearGradient>
        </defs>
        <rect x="11" y="21" width="16" height="14" rx="4" fill="#ff4c70" stroke="#ffffff" strokeWidth="2" />
        <path d="M14 38h24l5-14h7" stroke="#2a1150" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <path d="M14 35h22c4 0 8 4 8 8H12c0-4 2-8 2-8z" fill="url(#scootBody)" stroke="#ffffff" strokeWidth="1.8" />
        <circle cx="18" cy="46" r="6" fill="#2a1150" stroke="#ffffff" strokeWidth="2" />
        <circle cx="46" cy="46" r="6" fill="#2a1150" stroke="#ffffff" strokeWidth="2" />
      </svg>
    </div>
  );
}
