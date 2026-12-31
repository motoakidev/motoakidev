# Profile Worker

A Cloudflare Worker that serves the public GitHub profile of `motoakidev` as an HTML page and an SVG card.

This Worker is phase 1 of moving the profile README off third-party stat widgets. The profile `README.md` shows the card from `https://motoakidev-profile.ms-voyage.workers.dev/card.svg`. The third-party stat widgets are still in that README.

## Routes

| Route | Response |
| --- | --- |
| `GET /` | HTML introduction page. |
| `GET /card.svg` | SVG card. `?theme=light` selects the light card. Any other value, or no value, selects the dark card. |
| Any other path | 404. |
| Other methods on `/` or `/card.svg` | 405. |
| Any request after one client IP exceeds 60 requests in 60 seconds | 429. |

Both routes render the `profile` object in `src/profile.ts`. Edit that object to change what the page and the card show.

The Worker configuration lives in `cloudflare.config.ts`. `cf build` and `cf deploy` still run the Wrangler bundler, so `wrangler` stays a development dependency.

The public routes use the Workers Rate Limiting binding `PROFILE_RATE_LIMITER`. The limit is 60 requests per client IP per 60 seconds, counted separately in each Cloudflare location. A limited request returns 429 and `Retry-After: 60`. The binding is declared in `cloudflare.config.ts`. It does not need a separate dashboard resource.

## Run locally

You need Node.js 22.19 or later.

```sh
cd worker
npm install
npm run dev
```

Open the local URL that `cf dev` prints.

## Test

```sh
npm test
npm run typecheck
```

`npm test` runs the tests in the Workers runtime through `@cloudflare/vitest-plugin`. `npm run typecheck` runs `cf workers types` first. That command writes `.cloudflare/types`, which Git ignores.

## Workers Builds

This Worker is the deploy target for Cloudflare Workers Builds. Connect the GitHub repository `motoakidev/motoakidev` from the Cloudflare dashboard. After that, a push deploys automatically.

Cloudflare treats the project as a `cf` project when `cloudflare.config.ts` is present, `package.json` lists `cf`, and there is no Wrangler configuration file. Set the Workers Builds root directory to `worker` so those files are the ones Builds reads. Name the Worker `motoakidev-profile` on the setup page.

The Git connection needs these commands:

- Build command: `npx cf build`
- Deploy command: `npx cf deploy --prebuilt`
- Preview command: `npx cf previews deploy`
