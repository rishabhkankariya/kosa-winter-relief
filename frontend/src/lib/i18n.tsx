"use client";

import { createContext, useContext, useState } from "react";

export type Lang = "hi" | "en";

const COPY = {
  hi: {
    brand: "कोसा",
    nav: {
      shelters: "आश्रय",
      dispatch: "स्वयंसेवक",
      donate: "दान करें",
      admin: "प्रबंधक",
      cta: "आश्रय खोजें",
    },
    hero: {
      badge: "कोसा · सर्द रातों की गर्माहट और सहायता",
      h1Prefix: "सर्द रातों में ",
      h1Warmth: "गर्माहट",
      h1Mid: " और सुरक्षित ",
      h1Shelter: "आश्रय",
      h1Suffix: " पहुँचाएँ।",
      sub: "ज़रूरतमंद लोगों को नज़दीकी रैन बसेरा बेड, ऊनी कंबल और गरम भोजन से एक साझा और सरल समुदाय के साथ तुरंत जोड़ें।",
      stats: "कंबल और भोजन पैकेट पहुँचाए गए",
      statsSub: "बिना लॉग-इन रैन बसेरा खोज · हिंदी ऑडियो गाइड",
      ctaPrimary: "नज़दीकी आश्रय खोजें →",
      ctaSecondary: "वॉलंटियर रन से जुड़ें",
      bandTitle: "सर्द रातों में एक भी प्रयास बेकार न जाए।",
      bandDesc:
        "अक्सर एक ही स्टेशन पर कई टीमें पहुँच जाती हैं और पास का रैन बसेरा खाली रह जाता है। कोसा लाइव बेड, कंबल और गरम भोजन की सही दिशा दिखाता है।",
      storyBadge: "भारतीय सर्दियों के लिए निर्मित",
      storyTitlePrefix: "हर मोहल्ले से सीधे सटीक ",
      storyTitleAccent: "आश्रय द्वार",
      storyTitleSuffix: " तक।",
      storyDesc:
        "पास के असली रैन बसेरों, गुरुद्वारों और सामुदायिक रसोइयों की लाइव जानकारी देखें, कंबल या भोजन पहुँचाएँ और ज़रूरत बदलने पर तुरंत नया रास्ता पाएँ।",
      p1Title: "1. बिना लॉग-इन मैप",
      p1Desc: "राहगीर तुरंत खाली बेड देखें और हिंदी ऑडियो सुनें।",
      p2Title: "2. सटीक पिकअप",
      p2Desc: "दो स्वयंसेवक एक ही बंडल पर न जाएँ, ताकि हर प्रयास सही जगह पहुँचे।",
      p3Title: "3. लाइव मार्ग बदलें",
      p3Desc: "आश्रय भरने पर रास्ते में ही नज़दीकी विकल्प मिल जाता है।",
    },
    shelters: {
      title: "रैन बसेरा आश्रय खोजें",
      sub: "बिना लॉग-इन · अपनी लोकेशन या शहर खोजकर नज़दीकी असली आश्रय, बेड और भोजन देखें",
      pinBtn: "कोल्ड स्पॉट पिन करें",
      useGps: "मेरी लोकेशन",
      searchPlaceholder: "भारत का कोई भी शहर या जगह खोजें (जैसे: जयपुर, मुंबई, कश्मीरी गेट)...",
      searchBtn: "खोजें",
      filters: {
        all: "सभी आश्रय",
        beds: "खाली बेड",
        women: "महिला / परिवार",
        food: "गरम भोजन तैयार",
      },
      listenHindi: "हिंदी में सुनें",
      playingHindi: "चल रहा है...",
      shareLoc: "लोकेशन शेयर करें",
      copied: "शेयर कार्ड कॉपी हुआ!",
      bedsOpen: "बेड खाली",
      modalTitle: "कोल्ड स्पॉट पिन करें (बिना फोटो)",
      modalLandmark: "सटीक स्थान / लैंडमार्क",
      modalHeadcount: "लगभग कितने लोग हैं?",
      modalSubmit: "कोल्ड स्पॉट जोड़ें",
    },
    dispatch: {
      title: "स्वयंसेवक लाइव डिस्पैच",
      sub: "जल्दी ठंडा होने वाला गरम भोजन सबसे ऊपर · लाइव मैप पर डिलीवरी मार्ग देखें",
      raceBtn: "एक साथ 2 वॉलंटियर टेस्ट करें",
      claimBtn: "पिकअप चुनें और मार्ग देखें",
      claimedMsg: "पिकअप लॉक हुआ · लाइव डिलीवरी जारी!",
      winnerTitle: "✅ पिकअप पक्का हुआ",
      loserTitle: "🛡️ दोहराव रोका गया · नया विकल्प मिला",
      pinTitle: "आश्रय प्रबंधक द्वारा दिया गया 4-अंकीय PIN दर्ज करें",
      pinBtn: "डिलीवरी पूर्ण करें",
      pinSuccess: "डिलीवरी पूर्ण! आश्रय और समुदाय आँकड़े अपडेट हो गए।",
    },
    donate: {
      title: "कंबल या गरम भोजन दान करें",
      sub: "हॉस्टल, रसोई या घर से सहायता जोड़ें, पास के स्वयंसेवक तुरंत पहुँचाएँगे",
      typeLabel: "सहायता प्रकार",
      typeFood: "गरम भोजन (प्राथमिकता)",
      typeGear: "कंबल / गर्म कपड़े",
      titleLabel: "शीर्षक (जैसे: 20 ऊनी कंबल)",
      donorLabel: "दाता / संस्था का नाम",
      landmarkLabel: "पिकअप स्थान / गेट",
      qtyLabel: "मात्रा (पैकेट / कंबल)",
      submitBtn: "सहायता पोस्ट करें",
      successMsg: "आपकी सहायता लाइव सूची में जुड़ गई!",
    },
    admin: {
      title: "रैन बसेरा नं. 4 · प्रबंधक डेस्क",
      sub: "लाइव बेड व ज़रूरत अपडेट करें और रास्ते में चल रहे स्वयंसेवकों को तुरंत सूचित करें",
      bedsLabel: "खाली बेड",
      blanketsLabel: "कंबल की ज़रूरत",
      mealsLabel: "गरम भोजन ज़रूरत",
      markBedsFull: "बेड फुल (0) करें",
      reopenBeds: "6 बेड फिर खोलें",
      markBlanketsFull: "कंबल पूरे हुए (0)!",
      reopenBlankets: "कंबल ज़रूरत फिर खोलें",
    },
    footer: {
      desc: "भारतीय सर्दियों में नज़दीकी आश्रय, ऊनी कंबल और गरम भोजन को सही समय पर सही लोगों तक पहुँचाने वाला सामुदायिक नेटवर्क।",
    },
  },
  en: {
    brand: "Kosa",
    nav: {
      shelters: "Shelters",
      dispatch: "Volunteer",
      donate: "Donate",
      admin: "Manager",
      cta: "Find Shelter",
    },
    hero: {
      badge: "Kosa · Winter Warmth & Community Relief",
      h1Prefix: "Share ",
      h1Warmth: "warmth",
      h1Mid: " & open ",
      h1Shelter: "shelters",
      h1Suffix: " tonight.",
      sub: "Connect people out in the cold to real nearby night shelters, warm wool blankets, and fresh hot meals coordinated cleanly across your city.",
      stats: "blankets & meals delivered",
      statsSub: "Zero-login shelter lookup · Hindi voice guide",
      ctaPrimary: "Find Nearest Shelter →",
      ctaSecondary: "Join Volunteer Run",
      bandTitle: "Zero wasted drives on freezing nights.",
      bandDesc:
        "In winter relief drives, multiple groups often crowd one station while nearby shelters stay empty. Kosa keeps live beds, blankets, and hot food balanced across neighborhoods.",
      storyBadge: "Built for Indian Winters",
      storyTitlePrefix: "From your doorstep to the exact ",
      storyTitleAccent: "shelter gate",
      storyTitleSuffix: ".",
      storyDesc:
        "Discover real nearby night shelters, Gurudwaras, and community hubs, coordinate blanket & meal pickups without overlap, and redirect smoothly if a shelter fills up.",
      p1Title: "1. Zero-Login Map",
      p1Desc: "Passersby locate open beds & play Hindi audio.",
      p2Title: "2. Conflict-Free Pickups",
      p2Desc: "Only one volunteer claims each bundle cleanly.",
      p3Title: "3. Live Mid-Route Redirect",
      p3Desc: "Riders automatically get the next needing shelter.",
    },
    shelters: {
      title: "Rain Basera Shelter Finder",
      sub: "Zero-login · Search any Indian city or use GPS to see real nearby shelters & needs",
      pinBtn: "Pin Cold Spot",
      useGps: "Use My Location",
      searchPlaceholder: "Search any Indian city or area (e.g., Jaipur, Mumbai, Kashmere Gate)...",
      searchBtn: "Search",
      filters: {
        all: "All Shelters",
        beds: "Open Beds",
        women: "Women / Family",
        food: "Hot Meals Ready",
      },
      listenHindi: "Listen in Hindi",
      playingHindi: "Playing Hindi...",
      shareLoc: "Share Location",
      copied: "Copied Share Card!",
      bedsOpen: "Beds Open",
      modalTitle: "Pin Anonymized Cold Spot (No Photos)",
      modalLandmark: "Exact Landmark / Gate",
      modalHeadcount: "Approx. People Count",
      modalSubmit: "Submit Cold Spot Pin",
    },
    dispatch: {
      title: "Volunteer Live Dispatch",
      sub: "Fresh hot meals prioritized first · Watch live pickup-to-shelter delivery on the map",
      raceBtn: "Test 2 Volunteers Claiming Together",
      claimBtn: "Claim Pickup & Start Route",
      claimedMsg: "Pickup Locked · Live Delivery Active!",
      winnerTitle: "✅ Pickup Confirmed",
      loserTitle: "🛡️ Duplicate Prevented · Alternate Offered",
      pinTitle: "Enter 4-Digit Shelter Gate PIN (from Shelter Manager)",
      pinBtn: "Confirm Delivery",
      pinSuccess: "Delivery verified! Shelter stock & community impact updated.",
    },
    donate: {
      title: "Donate Blankets or Hot Meals",
      sub: "Post surplus bundles from hostels, kitchens, or homes; nearby volunteers deliver fast",
      typeLabel: "Relief Type",
      typeFood: "Hot Meals (Priority)",
      typeGear: "Blankets / Winter Gear",
      titleLabel: "Bundle Title (e.g., 20 Wool Blankets)",
      donorLabel: "Donor / Kitchen Name",
      landmarkLabel: "Pickup Landmark / Gate",
      qtyLabel: "Quantity",
      submitBtn: "Post Relief Bundle",
      successMsg: "Your bundle is now live for nearby volunteers!",
    },
    admin: {
      title: "Rain Basera No. 4 · Manager Desk",
      sub: "Update live bed & supply needs and notify en-route volunteers immediately",
      bedsLabel: "Open Beds",
      blanketsLabel: "Blankets Needed",
      mealsLabel: "Hot Meals Needed",
      markBedsFull: "Mark Beds Full",
      reopenBeds: "Reopen 6 Beds",
      markBlanketsFull: "Mark Blankets Full!",
      reopenBlankets: "Reopen Blanket Need",
    },
    footer: {
      desc: "Gentle winter warmth across India, helping communities connect open night shelters, warm blankets, and hot meals in real time.",
    },
  },
} as const;

interface LangCtx {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (typeof COPY)["hi"] | (typeof COPY)["en"];
}

const LanguageContext = createContext<LangCtx>({
  lang: "hi",
  setLang: () => {},
  t: COPY.hi,
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLang] = useState<Lang>("hi");
  return (
    <LanguageContext.Provider value={{ lang, setLang, t: COPY[lang] }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLang() {
  return useContext(LanguageContext);
}
