const api = process.env.API_URL ?? "http://127.0.0.1:8000";

export default {
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${api}/:path*` }];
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
