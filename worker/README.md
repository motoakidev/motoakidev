# Profile Worker

A Cloudflare Worker that serves the public GitHub profile of `motoakidev` as an HTML page and an SVG card.

This Worker is phase 1 of moving the profile README off third-party stat widgets. The Worker is not deployed, and the profile `README.md` does not reference it yet.

## Routes

| Route | Response |
| --- | --- |
| `GET /` | HTML introduction page. |
| `GET /card.svg` | SVG card. `?theme=light` selects the light card. Any other value, or no value, selects the dark card. |
| Any other path | 404. |
| Other methods on `/` or `/card.svg` | 405. |

Both routes render the `profile` object in `src/profile.ts`. Edit that object to change what the page and the card show.

## Run locally

You need Node.js 22.19 or later.

```sh
cd worker
npm install
npm run dev
```

Open <http://localhost:8787/> and <http://localhost:8787/card.svg?theme=light>.

## Test

```sh
npm test
npm run typecheck
```

`npm test` runs the tests in the Workers runtime through `@cloudflare/vitest-plugin`. `npm run typecheck` runs `wrangler types` first. That command writes `worker-configuration.d.ts`, which Git ignores.

## Workers Builds

This Worker is the deploy target for Cloudflare Workers Builds. Connect the GitHub repository `motoakidev/motoakidev` from the Cloudflare dashboard. After that, a push deploys automatically.

Set the Workers Builds root directory to `worker`. The dashboard Worker name must be `motoakidev-profile`, matching `wrangler.jsonc`.

The Git connection needs these two commands:

- Deploy command: `npx wrangler deploy`
- Preview command: `npx wrangler preview`
