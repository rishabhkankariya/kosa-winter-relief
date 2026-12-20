import type { Metadata, Viewport } from "next";
import { Bagel_Fat_One, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { LanguageProvider } from "@/lib/i18n";
import { AuthProvider } from "@/lib/auth";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

const bagel = Bagel_Fat_One({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-bagel",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
});

export const viewport: Viewport = {
  themeColor: "#2a1150",
};

export const metadata: Metadata = {
  title: "कोसा (Kosa) · सर्द रातों में गर्माहट, आश्रय और सहायता",
  description:
    "Connect unhoused citizens to open Rain Basera night shelters, route wool blankets, and rescue hot meals across Indian cities.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
  openGraph: {
    title: "कोसा (Kosa) · सर्द रातों में गर्माहट, आश्रय और सहायता",
    description:
      "Find nearby Rain Basera shelters, route winter blankets, and rescue hot meals across Indian cities.",
    type: "website",
    locale: "hi_IN",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="hi" className={`${bagel.variable} ${jakarta.variable}`}>
      <body className="font-sans antialiased bg-white text-plum min-h-screen flex flex-col">
        <LanguageProvider>
          <AuthProvider>
            <Navbar />
            <div className="flex-1">{children}</div>
            <Footer />
          </AuthProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
