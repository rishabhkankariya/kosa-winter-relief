"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import gsap from "gsap";
import { MapPin, ShieldCheck, Navigation } from "lucide-react";
import SnowOverlay from "@/components/SnowOverlay";
import KosaMascot from "@/components/KosaMascot";
import Sticker3D from "@/components/Sticker3D";
import { useLang } from "@/lib/i18n";
import { fetchBundles, fetchImpactApi, fetchShelters } from "@/lib/api";

export default function HomePage() {
  const { t } = useLang();
  const heroRef = useRef<HTMLElement | null>(null);
  const [impactTotal, setImpactTotal] = useState(65);
  const [liveHero, setLiveHero] = useState({
    gearTitle: "25 Wool Blankets",
    gearSub: "Hostel Gate 4",
    foodTitle: "30 Hot Meals",
    foodSub: "ISBT Kitchen",
    shelterTitle: "Rain Basera #4",
    shelterSub: "6 Beds Open",
  });

  useEffect(() => {
    Promise.all([fetchBundles(), fetchShelters(), fetchImpactApi()])
      .then(([bRes, sRes, imp]) => {
        setImpactTotal((imp.blankets_delivered || 0) + (imp.meals_rescued || 0));
        const gear = bRes.bundles.find((b) => b.type === "GEAR");
        const food = bRes.bundles.find((b) => b.type === "FOOD");
        const shelter = sRes.shelters.find((s) => (s.beds_open ?? 0) > 0) || sRes.shelters[0];
        setLiveHero((prev) => ({
          gearTitle: gear
            ? /^\d/.test(gear.title)
              ? gear.title
              : `${gear.available_qty} ${gear.title}`
            : prev.gearTitle,
          gearSub: gear ? gear.pickup_landmark : prev.gearSub,
          foodTitle: food
            ? /^\d/.test(food.title)
              ? food.title
              : `${food.available_qty} ${food.title}`
            : prev.foodTitle,
          foodSub: food ? food.pickup_landmark : prev.foodSub,
          shelterTitle: shelter ? shelter.name : prev.shelterTitle,
          shelterSub: shelter
            ? shelter.beds_open !== null
              ? `${shelter.beds_open} Beds Open`
              : "OpenStreetMap Directory"
            : prev.shelterSub,
        }));
      })
      .catch(() => {
        // Keep friendly initial defaults when offline
      });
  }, []);

  useEffect(() => {
    const el = heroRef.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const ctx = gsap.context(() => {
      gsap.from(".hero-stagger", {
        y: 18,
        opacity: 0,
        duration: 0.7,
        stagger: 0.08,
        ease: "power3.out",
        clearProps: "transform",
      });

      gsap.from(".hero-float-card", {
        scale: 0.86,
        opacity: 0,
        duration: 0.75,
        stagger: 0.12,
        delay: 0.2,
        ease: "elastic.out(1, 0.65)",
      });

      gsap.to(".hero-float-1", {
        y: -7,
        duration: 2.4,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
      });
      gsap.to(".hero-float-2", {
        y: 7,
        duration: 2.8,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
      });
      gsap.to(".hero-float-3", {
        y: -6,
        duration: 2.6,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
      });
    }, heroRef);

    return () => ctx.revert();
  }, []);

  return (
    <main>
      {/* 1. Hero Section (Olio Clarity + GSAP Jelly Physics Mascot) */}
      <section
        ref={heroRef}
        className="relative overflow-hidden bg-gradient-to-br from-[#dffaf3] via-[#f4f7ff] to-[#e5e8ff] pt-8 pb-16 sm:py-16"
      >
        <SnowOverlay />

        <div className="relative z-20 max-w-6xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-6 text-center lg:text-left">
            <div className="hero-stagger inline-flex items-center gap-2 goo-capsule rounded-full px-4 py-1.5 text-xs font-bold text-plum">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              {t.hero.badge}
            </div>

            <h1 className="hero-stagger font-display text-4xl sm:text-5xl lg:text-6xl leading-[1.08] text-plum">
              {t.hero.h1Prefix}
              <span className="text-coral">{t.hero.h1Warmth}</span>
              {t.hero.h1Mid}
              <span className="text-amber">{t.hero.h1Shelter}</span>
              {t.hero.h1Suffix}
            </h1>

            <p className="hero-stagger text-base sm:text-lg text-plum-muted max-w-xl mx-auto lg:mx-0 leading-relaxed">
              {t.hero.sub}
            </p>

            {/* Olio-style circular community photo */}
            <div className="hero-stagger flex flex-wrap items-center justify-center lg:justify-start gap-3">
              <div className="olio-ring w-12 h-12 shrink-0 overflow-hidden">
                <Image
                  src="/images/community-warmth.jpg"
                  alt="Indian student volunteers packing winter blankets and meals"
                  width={48}
                  height={48}
                  className="w-full h-full object-cover rounded-full"
                />
              </div>
              <div className="text-left">
                <div className="text-sm font-extrabold text-plum">
                  {impactTotal} {t.hero.stats}
                </div>
                <div className="text-xs font-medium text-plum-muted">{t.hero.statsSub}</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 pt-1">
              <Link
                href="/shelters"
                className="clean-btn goo-amber rounded-full px-6 py-3.5 text-sm font-extrabold"
              >
                {t.hero.ctaPrimary}
              </Link>
              <Link
                href="/dispatch"
                className="clean-btn goo-plum rounded-full px-6 py-3.5 text-sm font-bold"
              >
                {t.hero.ctaSecondary}
              </Link>
            </div>
          </div>

          {/* Right Visual: Animated Transparent Kosa Mascot (No Box!) */}
          <div className="lg:col-span-6 relative flex items-center justify-center">
            <KosaMascot />

            <Link
              href="/dispatch"
              className="hero-float-card hero-float-1 clean-btn hidden sm:flex absolute z-30 top-4 -left-2 lg:-left-4 goo-capsule rounded-2xl px-3.5 py-2.5 items-center gap-2.5 text-xs font-bold text-plum max-w-[235px]"
            >
              <Sticker3D kind="blanket" size={42} />
              <div className="min-w-0">
                <div className="truncate">{liveHero.gearTitle}</div>
                <div className="text-[11px] text-coral truncate">{liveHero.gearSub}</div>
              </div>
            </Link>

            <Link
              href="/dispatch"
              className="hero-float-card hero-float-2 clean-btn hidden sm:flex absolute z-30 top-6 -right-2 lg:-right-4 goo-capsule rounded-2xl px-3.5 py-2.5 items-center gap-2.5 text-xs font-bold text-plum max-w-[235px]"
            >
              <Sticker3D kind="meal" size={40} />
              <div className="min-w-0">
                <div className="truncate">{liveHero.foodTitle}</div>
                <div className="text-[11px] text-amber truncate">{liveHero.foodSub}</div>
              </div>
            </Link>

            <Link
              href="/shelters"
              className="hero-float-card hero-float-3 clean-btn hidden sm:flex absolute z-30 bottom-4 -right-2 lg:-right-4 goo-capsule rounded-2xl px-3.5 py-2.5 items-center gap-2.5 text-xs font-bold text-plum max-w-[235px]"
            >
              <Sticker3D kind="shelter" size={42} />
              <div className="min-w-0">
                <div className="truncate">{liveHero.shelterTitle}</div>
                <div className="text-[11px] text-emerald-700 truncate">{liveHero.shelterSub}</div>
              </div>
            </Link>
          </div>
        </div>
      </section>

      {/* 2. Olio-Inspired Pale Lilac Impact Band */}
      <section className="bg-lilac py-14 sm:py-16 px-4 sm:px-6">
        <div className="max-w-5xl mx-auto text-center space-y-4">
          <h2 className="font-display text-3xl sm:text-4xl text-plum">{t.hero.bandTitle}</h2>
          <p className="text-sm sm:text-base text-plum-muted max-w-2xl mx-auto leading-relaxed">
            {t.hero.bandDesc}
          </p>
        </div>
      </section>

      {/* 3. Olio-Style Alternating Community Story */}
      <section className="py-14 sm:py-20 px-4 sm:px-6 bg-white">
        <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-12 gap-10 items-center">
          <div className="md:col-span-5 flex justify-center">
            <div className="olio-ring w-64 h-64 sm:w-72 sm:h-72 shadow-xl">
              <Image
                src="/images/community-warmth.jpg"
                alt="Volunteers preparing blankets and meal boxes"
                width={320}
                height={320}
                className="w-full h-full object-cover rounded-full"
              />
            </div>
          </div>

          <div className="md:col-span-7 space-y-4 text-center md:text-left">
            <span className="inline-block px-3 py-1 rounded-full text-xs font-extrabold bg-[#ffe9ef] text-coral">
              {t.hero.storyBadge}
            </span>
            <h2 className="font-display text-3xl sm:text-4xl text-plum">
              {t.hero.storyTitlePrefix}
              <span className="text-amber">{t.hero.storyTitleAccent}</span>
              {t.hero.storyTitleSuffix}
            </h2>
            <p className="text-sm sm:text-base text-plum-muted leading-relaxed">
              {t.hero.storyDesc}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-left">
              <div className="rounded-2xl bg-lilac p-3.5 space-y-1.5">
                <MapPin className="w-4 h-4 text-amber" />
                <div className="font-extrabold text-sm text-plum">{t.hero.p1Title}</div>
                <div className="text-xs text-plum-muted">{t.hero.p1Desc}</div>
              </div>
              <div className="rounded-2xl bg-lilac p-3.5 space-y-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <div className="font-extrabold text-sm text-plum">{t.hero.p2Title}</div>
                <div className="text-xs text-plum-muted">{t.hero.p2Desc}</div>
              </div>
              <div className="rounded-2xl bg-lilac p-3.5 space-y-1.5">
                <Navigation className="w-4 h-4 text-coral" />
                <div className="font-extrabold text-sm text-plum">{t.hero.p3Title}</div>
                <div className="text-xs text-plum-muted">{t.hero.p3Desc}</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Real Indian Relief Networks & Emergency Helplines */}
      <section className="bg-lilac py-14 sm:py-16 px-4 sm:px-6">
        <div className="max-w-5xl mx-auto space-y-8">
          <div className="text-center space-y-2">
            <h2 className="font-display text-3xl text-plum">
              {t.brand === "कोसा" ? "भारत के प्रमुख राहत नेटवर्क और हेल्पलाइन" : "Indian Relief Networks & Helplines"}
            </h2>
            <p className="text-xs sm:text-sm text-plum-muted">
              {t.brand === "कोसा"
                ? "सरकारी रैन बसेरा, कंबल अभियान और स्थानीय कम्युनिटी किचन से सीधे जुड़ें"
                : "Verified municipal shelter control rooms, blanket drives & zero-waste meal networks"}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              {
                title: "DUSIB Rain Basera · Delhi",
                desc:
                  t.brand === "कोसा"
                    ? "24x7 पक्के रैन बसेरे और विंटर टेंट: बिस्तर, कंबल, स्वच्छ पानी, शौचालय और रात्रि बचाव दल।"
                    : "24x7 permanent & tented night shelters with bedding, drinking water, toilets & night rescue teams.",
                actionLabel: "Toll-Free: 14461",
                href: "tel:14461",
                badge: "Municipal Helpline",
              },
              {
                title: "Goonj · Odha Do Zindagi",
                desc:
                  t.brand === "कोसा"
                    ? "कंबल, ऊनी कपड़े, सुजनी और जूते छांटकर ज़रूरतमंद परिवारों के लिए विंटर किट तैयार करने का राष्ट्रीय अभियान।"
                    : "Pan-India winter campaign sorting donated blankets, woollens & sujnis into standardized family Winter Kits.",
                actionLabel: "Donate Winter Gear",
                href: "/donate",
                badge: "Blanket & Gear Drive",
              },
              {
                title: "Surplus Meal & Emergency Rescue",
                desc:
                  t.brand === "कोसा"
                    ? "रेस्टोरेंट, हॉस्टल और कम्युनिटी किचन का ताज़ा अतिरिक्त भोजन आश्रयों तक पहुंचाएं या 112 पर आपात मदद बुलाएं।"
                    : "Route fresh surplus meals from hostels & kitchens to shelters, or call 112 for urgent street rescue.",
                actionLabel: "Pan-India Emergency: 112",
                href: "tel:112",
                badge: "24x7 Rescue",
              },
            ].map((item) => (
              <article key={item.title} className="goo-capsule rounded-3xl p-5 space-y-3 flex flex-col justify-between">
                <div className="space-y-2">
                  <span className="inline-block px-2.5 py-1 rounded-full text-[11px] font-bold bg-white text-plum">
                    {item.badge}
                  </span>
                  <h3 className="font-extrabold text-base text-plum">{item.title}</h3>
                  <p className="text-xs sm:text-sm text-plum-muted leading-relaxed">{item.desc}</p>
                </div>
                <div className="pt-2 border-t border-plum/10">
                  <a
                    href={item.href}
                    className="inline-flex items-center text-xs font-extrabold text-coral hover:underline"
                  >
                    {item.actionLabel} →
                  </a>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
