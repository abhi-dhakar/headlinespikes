import type { NextConfig } from "next";

/**
 * TEMPORARY — dev-only fake data for the sandbox preview (no Postgres here).
 * `MOCK_DB=1 npm run dev` makes `src/lib/prisma.ts` serve the fake client
 * from `src/lib/prisma.mock.ts`. Inert without the env var; remove this
 * block + the branch in prisma.ts + `src/lib/prisma.mock.ts` + `public/mock/`
 * once a real DATABASE_URL is available.
 */
const isMockDb = process.env.MOCK_DB === "1";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  compress: true,
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "i.pravatar.cc" },
      { protocol: "https", hostname: "picsum.photos" },
      { protocol: "https", hostname: "res.cloudinary.com" },
    ],
    // Mock mode serves local SVGs and skips the optimizer (the sandbox has
    // no outbound access to remote image hosts).
    ...(isMockDb ? { unoptimized: true } : {}),
  },
  async headers() {
    const headers = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=()",
      },
    ];
    // Dev only: skip clickjacking protection so the sandbox preview can be
    // embedded in an iframe. Production keeps DENY.
    if (process.env.NODE_ENV === "production") {
      headers.push({ key: "X-Frame-Options", value: "DENY" });
    }
    return [
      {
        source: "/:path*",
        headers,
      },
    ];
  },
};

export default nextConfig;
