import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import localFont from "next/font/local";
import "./globals.css";

const inter = localFont({ src: "./fonts/inter.woff2", variable: "--font-inter", weight: "100 900", display: "swap" });
const sora = localFont({ src: "./fonts/sora.woff2", variable: "--font-sora", weight: "100 800", display: "swap" });

export const metadata: Metadata = {
  title: { default: "BITACORA", template: "%s · BITACORA" },
  description: "Bitácora de viajes, rutas, gasolina y seguros.",
  manifest: "/manifest.webmanifest",
  icons: { icon: [{ url: "/icons/favicon-64.png", sizes: "64x64", type: "image/png" }, { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }], apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "BITACORA", statusBarStyle: "black-translucent" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#100f26" };

const TEMA = `(function(){try{var s=localStorage.getItem("bitacora-theme");var d=s?s==="dark":window.matchMedia("(prefers-color-scheme: dark)").matches;if(d)document.documentElement.classList.add("dark")}catch(_){}})();`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // El proxy genera un nonce por petición; sin él la política de contenido bloquearía este script del tema.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="es" className={`${inter.variable} ${sora.variable}`} suppressHydrationWarning>
      <head><script nonce={nonce} dangerouslySetInnerHTML={{ __html: TEMA }} /></head>
      <body className="min-h-screen bg-bg font-sans text-ink antialiased">{children}</body>
    </html>
  );
}
