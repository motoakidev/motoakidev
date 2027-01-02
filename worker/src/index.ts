import { loadActivity } from "./activity";
import { contributionAllowlist, loadContributions } from "./contributions";
import { profile } from "./profile";
import {
  renderActivityCard,
  renderCard,
  renderContributionsCard,
  renderPage,
  renderTimelineCard,
} from "./render";

const cacheControl = "public, max-age=3600";

function githubToken(env: Env): string | undefined {
  const token = (env as Env & { GITHUB_TOKEN?: string }).GITHUB_TOKEN;
  return typeof token === "string" && token.length > 0 ? token : undefined;
}

function allowGetOrHead(request: Request): Response | undefined {
  if (request.method === "GET" || request.method === "HEAD") return undefined;
  return new Response("Method Not Allowed", {
    status: 405,
    headers: {
      Allow: "GET, HEAD",
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function respond(request: Request, body: string, headers: Record<string, string>): Response {
  return new Response(request.method === "HEAD" ? null : body, { headers });
}

function clientKey(request: Request): string {
  return request.headers.get("CF-Connecting-IP") ?? "unknown";
}

async function rejectWhenLimited(request: Request, env: Env): Promise<Response | undefined> {
  const { success } = await env.PROFILE_RATE_LIMITER.limit({ key: clientKey(request) });
  if (success) return undefined;
  return new Response("Too Many Requests", {
    status: 429,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "Retry-After": "60",
    },
  });
}

export default {
  async fetch(request, env) {
    const limited = await rejectWhenLimited(request, env);
    if (limited) return limited;

    const url = new URL(request.url);
    switch (url.pathname) {
      case "/": {
        const rejected = allowGetOrHead(request);
        if (rejected) return rejected;
        return respond(request, renderPage(profile), {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": cacheControl,
          "X-Content-Type-Options": "nosniff",
        });
      }
      case "/card.svg": {
        const rejected = allowGetOrHead(request);
        if (rejected) return rejected;
        const theme = url.searchParams.get("theme") === "light" ? "light" : "dark";
        return respond(request, renderCard(profile, theme), {
          "Content-Type": "image/svg+xml",
          "Cache-Control": cacheControl,
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; sandbox",
        });
      }
      case "/contributions.svg": {
        const rejected = allowGetOrHead(request);
        if (rejected) return rejected;
        const theme = url.searchParams.get("theme") === "light" ? "light" : "dark";
        const items = await loadContributions(
          fetch,
          caches.default,
          contributionAllowlist,
          Date.now(),
          githubToken(env),
        );
        return respond(request, renderContributionsCard(items, theme), {
          "Content-Type": "image/svg+xml",
          "Cache-Control": cacheControl,
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; sandbox",
        });
      }
      case "/timeline.svg": {
        const rejected = allowGetOrHead(request);
        if (rejected) return rejected;
        const theme = url.searchParams.get("theme") === "light" ? "light" : "dark";
        return respond(request, renderTimelineCard(theme), {
          "Content-Type": "image/svg+xml",
          "Cache-Control": cacheControl,
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; sandbox",
        });
      }
      case "/activity.svg": {
        const rejected = allowGetOrHead(request);
        if (rejected) return rejected;
        const theme = url.searchParams.get("theme") === "light" ? "light" : "dark";
        const snapshot = await loadActivity(fetch, caches.default, Date.now(), githubToken(env));
        const activityCache = snapshot.unavailable
          ? "public, max-age=60"
          : snapshot.stale
            ? "public, max-age=300"
            : cacheControl;
        return respond(request, renderActivityCard(snapshot, theme), {
          "Content-Type": "image/svg+xml",
          "Cache-Control": activityCache,
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; sandbox",
        });
      }
      default:
        return new Response("Not found", {
          status: 404,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-store",
          },
        });
    }
  },
} satisfies ExportedHandler<Env>;
