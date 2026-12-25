import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { AppShellProvider } from "@/features/shell/AppShellProvider";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plus-jakarta-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Kofu — Pakaian Anak Nyaman & Editorial",
    template: "%s | Kofu",
  },
  description:
    "Koleksi pakaian anak D2C berkualitas dari Kofu dengan program Member VIP dan akses awal rilis terbaru.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/images/logo-kofu-rose-badge.png",
    apple: [
      {
        url: "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Kofu",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#FFFFFF",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={plusJakartaSans.variable}>
      <body className="font-sans antialiased bg-white text-[#171516]">
        <AppShellProvider>{children}</AppShellProvider>
      </body>
    </html>
  );
}
