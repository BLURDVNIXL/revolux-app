import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Revolux — Des adresses de Yakro, livrées en chambre",
  description:
    "Commandes groupées du week-end depuis Sucré Salé et L'Épi d'Or livrées sur le campus INP-HB (Yamoussoukro).",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#F7F3EB",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <body className="antialiased selection:bg-[#EAB308]/40 selection:text-[#1C1917]">
        {children}
      </body>
    </html>
  );
}
