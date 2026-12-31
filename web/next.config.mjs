const api = process.env.API_URL ?? "http://127.0.0.1:8000";

// The scene: these files keep their name when they change, so a week, not for ever.
const scene = { key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" };

export default {
  // As Vercel services, /_next/image answers 404. The pictures are small WebP files: serve them as they are.
  images: { unoptimized: true },
  async headers() {
    return ["models", "scene", "florian"].map((folder) => ({ source: `/${folder}/:file*`, headers: [scene] }));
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
