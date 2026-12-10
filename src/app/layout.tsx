import type { Metadata, Viewport } from "next";
import { Lato, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["500", "600", "700", "800"], variable: "--font-jakarta", display: "swap" });
const lato = Lato({ subsets: ["latin"], weight: ["400", "700", "900"], variable: "--font-lato", display: "swap" });

export const metadata: Metadata = {
  title: "Éclaireur — l'enquêteur IA qui crée votre app GoodBarber",
  description:
    "Identifiez une entreprise, une association ou une collectivité, laissez le robot enquêter sur sa présence en ligne, puis créez une application mobile GoodBarber hyper-personnalisée et accessible.",
};

export const viewport: Viewport = { themeColor: "#15A0DA", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr" className={`${jakarta.variable} ${lato.variable}`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
