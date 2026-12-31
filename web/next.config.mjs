const api = process.env.API_URL ?? "http://127.0.0.1:8000";

// The scene: these files keep their name when they change, so a week, not for ever.
const scene = { key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" };

const development = process.env.NODE_ENV === "development";

// Everything comes from this site: the browser blocks the rest. three.js reads the textures of a model through blobs.
const policy = [
  "default-src 'self'",
  // Next starts the page with inline scripts, and the furniture is unpacked by WebAssembly.
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${development ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  `connect-src 'self' blob:${development ? " ws:" : ""}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const security = [
  { key: "Content-Security-Policy", value: policy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

export default {
  poweredByHeader: false,
  // As Vercel services, /_next/image answers 404. The pictures are small WebP files: serve them as they are.
  images: { unoptimized: true },
  async headers() {
    return [
      { source: "/:path*", headers: security },
      ...["models", "scene", "florian"].map((folder) => ({ source: `/${folder}/:file*`, headers: [scene] })),
    ];
  },
  async rewrites() {
    // In development. On Vercel, vercel.json sends these calls to the API before they reach the page.
    return [{ source: "/api/:path*", destination: `${api}/api/:path*` }];
  },
  async redirects() {
    // A browser that asks for French first gets French, all the others English.
    const french = [{ type: "header", key: "accept-language", value: "fr.*" }];
    return [
      { source: "/", has: french, destination: "/fr", permanent: false },
      { source: "/", destination: "/en", permanent: false },
    ];
  },
};
