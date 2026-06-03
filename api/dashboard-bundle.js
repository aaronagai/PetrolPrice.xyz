/**
 * Legacy route: `/api/dashboard-bundle` — re-exports `home-bundle` handler.
 * Prefer `/api/home-bundle` for new clients.
 */
export { default, config } from './home-bundle.js';
