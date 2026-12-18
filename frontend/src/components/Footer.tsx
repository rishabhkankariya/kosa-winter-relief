"use client";

import Link from "next/link";
import { useLang } from "@/lib/i18n";

export default function Footer() {
  const { lang, t } = useLang();
  const isHi = lang === "hi";
  return (
    <footer className="bg-plum text-white mt-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
        <div className="md:col-span-6 space-y-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-full bg-gradient-to-br from-coral to-amber flex items-center justify-center font-extrabold text-white">
              को
            </span>
            <span className="font-display text-2xl">{t.brand}</span>
          </div>
          <p className="text-sm text-white/80 max-w-md leading-relaxed">
            {t.footer.desc}
          </p>
        </div>
        <div className="md:col-span-3 space-y-2 text-sm">
          <div className="font-bold text-white/60 uppercase text-xs tracking-wider">
            {isHi ? "मुख्य लिंक" : "Explore"}
          </div>
          <ul className="space-y-1.5">
            <li><Link href="/shelters" className="hover:text-amber transition">{t.nav.shelters}</Link></li>
            <li><Link href="/dispatch" className="hover:text-amber transition">{t.nav.dispatch}</Link></li>
            <li><Link href="/donate" className="hover:text-amber transition">{t.nav.donate}</Link></li>
            <li><Link href="/admin" className="hover:text-amber transition">{t.nav.admin}</Link></li>
            <li>
              <Link href="/privacy" className="hover:text-amber transition">
                {isHi ? "गोपनीयता, DPDP व शिकायत" : "Privacy, DPDP & Grievances"}
              </Link>
            </li>
          </ul>
        </div>
        <div className="md:col-span-3 space-y-2 text-sm">
          <div className="font-bold text-white/60 uppercase text-xs tracking-wider">
            {isHi ? "मानक व हेल्पलाइन" : "Standards & Helplines"}
          </div>
          <p className="text-xs text-white/75 leading-relaxed">
            {isHi
              ? "DPDP अधिनियम 2023 सहमति · FSSAI खाद्य सुरक्षा · DAY-NULM आश्रय मानक · सुरक्षित ऑडिट लॉग"
              : "DPDP Act 2023 Consent · FSSAI Food Safety · DAY-NULM SUH Dignity · CERT-In Audit Trail"}
          </p>
          <p className="text-xs text-amber font-bold">
            {isHi ? "दिल्ली DUSIB: 14461 · आपातकालीन: 112" : "Delhi DUSIB: 14461 · Emergency: 112"}
          </p>
        </div>
      </div>
      <div className="border-t border-white/10 py-4 text-center text-xs text-white/60">
        {isHi ? "कोसा (Kosa) · हर सर्द रात गर्माहट और सुरक्षा साझा करें" : "कोसा (Kosa) · Share Gentle Warmth Every Winter Night"}
      </div>
    </footer>
  );
}
