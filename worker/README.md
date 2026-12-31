# Profile Worker

A Cloudflare Worker that serves the public GitHub profile of `motoakidev` as an HTML page, an SVG introduction card, and an SVG card of selected upstream pull requests.

The profile `README.md` shows both cards from `https://motoakidev-profile.ms-voyage.workers.dev`.

## Routes

| Route | Response |
| --- | --- |
| `GET /` | HTML introduction page. |
| `GET /card.svg` | SVG introduction card. `?theme=light` selects the light card. Any other value, or no value, selects the dark card. |
| `GET /contributions.svg` | SVG card of the pull requests in the allowlist in `src/contributions.ts`. `?theme=light` selects the light card. Any other value, or no value, selects the dark card. |
| Any other path | 404. |
| Other methods on `/`, `/card.svg`, or `/contributions.svg` | 405. |
| Any request after one client IP exceeds 60 requests in 60 seconds | 429. |

The introduction page and `/card.svg` render the `profile` object in `src/profile.ts`. Edit that object to change what the page and the introduction card show.

`/contributions.svg` shows only the pull requests listed in `contributionAllowlist`. The Worker asks the GitHub API for each pull request's current state and maps it to `OPEN`, `MERGED`, or `CLOSED`. If the API returns an error, including the unauthenticated rate limit on shared Cloudflare IPs, the Worker reads the same state from the public pull request page. The summaries on the card are the strings in the allowlist. Successful status lookups are cached for one hour. If both lookups fail, the card still renders: it uses a cached status when one exists, otherwise `UNKNOWN`. Failed GitHub responses are written to Workers Logs with the status code and response body.

An optional Worker secret named `GITHUB_TOKEN` raises the API rate limit. The card still works without it. To set the secret:

1. Create a GitHub personal access token that can read public repositories. A classic token with no scopes is enough for these public pull requests.
2. In the Cloudflare dashboard, open Worker `motoakidev-profile`, then Settings, then Variables and Secrets. Add a secret named `GITHUB_TOKEN`.
3. Previews do not inherit production secrets. Add the same secret to Previews Base, or to the individual Preview, if the Preview should use the token.

Do not put the token in `cloudflare.config.ts` or in git.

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

Deploy this Worker before the profile README starts pointing at `/contributions.svg`. Until that route is live, the new image URL returns 404.
