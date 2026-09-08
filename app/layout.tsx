import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import { cookies } from "next/headers";
import { SerwistProvider } from "@serwist/next/react";
import "./globals.css";

// IBM Plex: a face de extrato bancário — números tabulares firmes, tom sóbrio.
const plexSans = IBM_Plex_Sans({
  variable: "--font-app-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-app-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "App Finanças",
  description: "Finanças pessoais por espaços isolados.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Finanças",
  },
};
export const viewport: Viewport = {
  themeColor: "#F3F5F8", // o script inline/toggle atualizam pro tema efetivo antes do paint
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Roda ANTES do 1º paint: resolve o modo system (cookie ausente/=system) e sincroniza
// o theme-color. Cookie light/dark explícito: classe já veio do server, só ajusta o meta.
const themeInitScript = `(function(){try{
var m=document.cookie.match(/(?:^|; )theme=(light|dark)/);
function setMeta(d){var el=document.querySelector('meta[name="theme-color"]');if(!el){el=document.createElement("meta");el.setAttribute("name","theme-color");document.head.appendChild(el);}el.setAttribute("content",d?"#0B1220":"#F3F5F8");}
if(m){setMeta(m[1]==="dark");return;}
var mq=window.matchMedia("(prefers-color-scheme: dark)");
var apply=function(){if(document.cookie.match(/(?:^|; )theme=(light|dark)(?:;|$)/))return;document.documentElement.classList.toggle("dark",mq.matches);setMeta(mq.matches);};
apply();
mq.addEventListener("change",apply);
}catch(e){}})();`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const theme = (await cookies()).get("theme")?.value;
  return (
    // script inline pode aplicar .dark antes da hidratação (modo system) — sem isto o React reverte a classe
    <html lang="pt-BR" className={theme === "dark" ? "dark" : undefined} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body
        className={`${plexSans.variable} ${plexMono.variable} antialiased`}
      >
        <SerwistProvider swUrl="/sw.js" disable={process.env.NODE_ENV === "development"}>
          {children}
        </SerwistProvider>
      </body>
    </html>
  );
}
