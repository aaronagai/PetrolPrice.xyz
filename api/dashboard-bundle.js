/**
 * Legacy route: `/api/dashboard-bundle` — same handler as `/api/home-bundle`.
 * Vercel also rewrites this path to home-bundle in vercel.json (belt + suspenders).
 */
import handler, { config } from './home-bundle.js';

export default handler;
export { config };
