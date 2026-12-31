/** Public address of the page, for shared links and search engines. Vercel gives its shortest production domain. */
const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const SITE = domain ? `https://${domain}` : "http://localhost:3000";
