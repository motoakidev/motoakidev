import { profile } from "./profile";
import { renderCard, renderPage } from "./render";

const cacheControl = "public, max-age=3600";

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

export default {
  fetch(request) {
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
