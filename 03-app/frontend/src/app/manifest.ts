import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Kofu — Pakaian Anak Nyaman & Editorial",
    short_name: "Kofu",
    description:
      "Koleksi pakaian anak D2C berkualitas dari Kofu dengan akses awal Member VIP dan panduan ukuran lengkap.",
    start_url: "/",
    display: "standalone",
    background_color: "#FFFFFF",
    theme_color: "#F5EAEB",
    orientation: "portrait",
    lang: "id",
    icons: [
      {
        src: "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
      {
        src: "/images/logo-kofu-rose-badge.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
