import type { NextConfig } from "next";

const apiBaseUrl =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080/api/v1";

function extractOrigin(urlStr: string): string {
  try {
    return new URL(urlStr).origin;
  } catch {
    return "http://localhost:8080";
  }
}

const apiOrigin = extractOrigin(apiBaseUrl);

const rawHosts = process.env.NEXT_PUBLIC_MEDIA_HOSTS ?? "localhost";
const mediaHosts = rawHosts
  .split(",")
  .map((host) => host.trim())
  .filter((host) => host.length > 0);

const remotePatterns: NonNullable<NextConfig["images"]>["remotePatterns"] = [];
const mediaImgSources = new Set<string>(["'self'", "data:", "blob:", apiOrigin]);

for (const host of mediaHosts) {
  remotePatterns.push({
    protocol: "https",
    hostname: host,
  });
  mediaImgSources.add(`https://${host}`);
  if (host === "localhost" || host === "127.0.0.1") {
    remotePatterns.push({
      protocol: "http",
      hostname: host,
      port: "8080",
    });
    remotePatterns.push({
      protocol: "http",
      hostname: host,
    });
    mediaImgSources.add(`http://${host}:8080`);
    mediaImgSources.add(`http://${host}`);
  }
}

const isProdEnv = process.env.NODE_ENV === "production";

const cspHeader = [
  "default-src 'self'",
  isProdEnv
    ? "script-src 'self' 'unsafe-inline'"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  `img-src ${Array.from(mediaImgSources).join(" ")}`,
  "font-src 'self' data: https://fonts.gstatic.com",
  `connect-src 'self' ${apiOrigin}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  images: {
    remotePatterns,
  },
  reactStrictMode: true,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: cspHeader },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
