/**
 * Jupiter Astro Cloudflare Worker
 *
 * Initial deployment scaffold:
 * - Serves the public welcome/login page from ./public.
 * - Exposes a small health endpoint for deployment checks.
 *
 * Authentication and protected application routing are NOT implemented here yet.
 * Do not treat this initial scaffold as an access-control boundary.
 */

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return Response.json({
        ok: true,
        service: "jupiterastro",
        environment: env.ENVIRONMENT || "production"
      }, {
        headers: {
          "Cache-Control": "no-store"
        }
      });
    }

    // Serve the static welcome page and its assets.
    return env.ASSETS.fetch(request);
  }
};
