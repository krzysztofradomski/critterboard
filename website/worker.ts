// Cloudflare's "Always Use HTTPS" covers http but not www, and lives outside the repo; this does both.
// ponytail: runs once per page view (images skip it, see wrangler.jsonc); fine until ~100k views a day on the free plan.
type Env = { ASSETS: { fetch(request: Request): Promise<Response> } };

const HOST = 'critterboard.app';

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const ours = url.hostname === HOST || url.hostname === `www.${HOST}`;
    if (ours && (url.protocol === 'http:' || url.hostname !== HOST)) {
      return Response.redirect(`https://${HOST}${url.pathname}${url.search}`, 301);
    }
    return env.ASSETS.fetch(request);
  },
};
