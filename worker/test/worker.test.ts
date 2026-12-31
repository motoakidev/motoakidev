import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  clearContributionCache,
  contributionAllowlist,
  loadContributions,
  statusFromPull,
  statusFromPullHtml,
} from "../src/contributions";
import { renderCard, renderContributionsCard, renderPage } from "../src/render";

const facts = ["Motoaki", "motoakidev", "Japan", "https://github.com/motoakidev"];

async function get(path: string, ip = "203.0.113.10") {
  const response = await exports.default.fetch(`https://profile.example${path}`, {
    headers: { "CF-Connecting-IP": ip },
  });
  return { response, body: await response.text() };
}

function svgText(svg: string): string {
  return Array.from(svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g), (match) => match[1]).join("\n");
}

function htmlBodyText(html: string): string {
  return html.slice(html.indexOf("<body>")).replace(/<[^>]*>/g, "");
}

function maxAge(response: Response): number {
  const match = /max-age=(\d+)/.exec(response.headers.get("Cache-Control") ?? "");
  return Number(match?.[1]);
}

describe("GET /", () => {
  it("serves the profile facts as a publicly cacheable HTML page", async () => {
    const { response, body } = await get("/");

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    expect(response.headers.get("Cache-Control")).toContain("public");
    expect(maxAge(response)).toBeGreaterThan(0);
    for (const fact of facts) expect(htmlBodyText(body)).toContain(fact);
  });
});

describe("GET /card.svg", () => {
  it("serves the profile facts as a publicly cacheable SVG card", async () => {
    const { response, body } = await get("/card.svg");

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/svg+xml");
    expect(response.headers.get("Cache-Control")).toContain("public");
    expect(maxAge(response)).toBeGreaterThan(0);
    expect(body).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    for (const fact of facts) expect(svgText(body)).toContain(fact);
  });

  it("renders a light card that differs from the dark one", async () => {
    const dark = await get("/card.svg?theme=dark");
    const light = await get("/card.svg?theme=light");

    expect(light.response.status).toBe(200);
    expect(light.body).not.toBe(dark.body);
    for (const fact of facts) expect(svgText(light.body)).toContain(fact);
  });

  it.each(["/card.svg", "/card.svg?theme=", "/card.svg?theme=sepia"])(
    "falls back to the dark card for %s",
    async (path) => {
      const dark = await get("/card.svg?theme=dark");

      expect((await get(path)).body).toBe(dark.body);
    },
  );
});

describe("GET /contributions.svg", () => {
  it("serves the allowlisted pull requests as a publicly cacheable SVG card", async () => {
    const { response, body } = await get("/contributions.svg");

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/svg+xml");
    expect(response.headers.get("Cache-Control")).toContain("public");
    expect(maxAge(response)).toBeGreaterThan(0);
    expect(body).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    for (const item of contributionAllowlist) {
      expect(svgText(body)).toContain(`${item.owner}/${item.repo} #${item.number}`);
      expect(svgText(body)).toContain(item.summary);
    }
  });

  it("renders a light contributions card that differs from the dark one", async () => {
    const dark = await get("/contributions.svg?theme=dark");
    const light = await get("/contributions.svg?theme=light");

    expect(light.response.status).toBe(200);
    expect(light.body).not.toBe(dark.body);
    expect(svgText(light.body)).toContain("Upstream contributions");
  });

  it.each(["/contributions.svg", "/contributions.svg?theme=", "/contributions.svg?theme=sepia"])(
    "falls back to the dark contributions card for %s",
    async (path) => {
      const dark = await get("/contributions.svg?theme=dark");

      expect((await get(path)).body).toBe(dark.body);
    },
  );
});

describe("contribution status", () => {
  it("maps GitHub pull request fields to OPEN, MERGED, and CLOSED", () => {
    expect(statusFromPull({ state: "open", merged: false })).toBe("OPEN");
    expect(statusFromPull({ state: "closed", merged: true })).toBe("MERGED");
    expect(statusFromPull({ state: "closed", merged_at: "2023-06-16T09:55:41Z" })).toBe("MERGED");
    expect(statusFromPull({ state: "closed", merged: false })).toBe("CLOSED");
  });

  it("maps GitHub pull request HTML markers to OPEN, MERGED, and CLOSED", () => {
    expect(statusFromPullHtml('<div data-status="pullOpened"></div>')).toBe("OPEN");
    expect(statusFromPullHtml('<div data-status="pullMerged"></div>')).toBe("MERGED");
    expect(statusFromPullHtml('<div data-status="pullClosed"></div>')).toBe("CLOSED");
    expect(statusFromPullHtml('{"state":"MERGED"}')).toBe("MERGED");
  });

  it("keeps the card items when GitHub requests fail", async () => {
    await clearContributionCache();
    const items = await loadContributions(async () => {
      throw new Error("network down");
    });

    expect(items).toHaveLength(contributionAllowlist.length);
    expect(items.every((item) => item.status === "UNKNOWN")).toBe(true);
    expect(renderContributionsCard(items, "light")).toContain("UNKNOWN");
  });

  it("reads OPEN and MERGED from GitHub and reuses the cached statuses", async () => {
    await clearContributionCache();
    let calls = 0;
    const fetcher: typeof fetch = async (input) => {
      calls += 1;
      const url = String(input);
      if (url.includes("/pulls/48404")) {
        return Response.json({ state: "open", merged: false });
      }
      return Response.json({ state: "closed", merged: true });
    };

    const first = await loadContributions(fetcher);
    const second = await loadContributions(fetcher);

    expect(first.find((item) => item.number === 48404)?.status).toBe("OPEN");
    expect(first.filter((item) => item.number !== 48404).every((item) => item.status === "MERGED")).toBe(
      true,
    );
    expect(second).toEqual(first);
    expect(calls).toBe(contributionAllowlist.length);
  });

  it("retries a failed lookup without refreshing its cached age", async () => {
    await clearContributionCache();
    const startedAt = 1_700_000_000_000;
    let renovateShouldFail = false;
    let renovateCalls = 0;
    const fetcher: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("/pulls/48404")) {
        renovateCalls += 1;
        if (renovateShouldFail) return new Response("missing", { status: 404 });
        return Response.json({ state: "open", merged: false });
      }
      return Response.json({ state: "closed", merged: true });
    };

    const first = await loadContributions(fetcher, caches.default, contributionAllowlist, startedAt);
    expect(first.find((item) => item.number === 48404)?.status).toBe("OPEN");

    renovateShouldFail = true;
    const afterHour = startedAt + 60 * 60 * 1000 + 1;
    const stale = await loadContributions(fetcher, caches.default, contributionAllowlist, afterHour);
    expect(stale.find((item) => item.number === 48404)?.status).toBe("OPEN");
    expect(renovateCalls).toBe(2);

    renovateShouldFail = false;
    const retried = await loadContributions(
      fetcher,
      caches.default,
      contributionAllowlist,
      afterHour + 1,
    );
    expect(retried.find((item) => item.number === 48404)?.status).toBe("OPEN");
    expect(renovateCalls).toBe(3);
  });

  it("falls back to the public pull request page when the API is rate limited", async () => {
    await clearContributionCache();
    const fetcher: typeof fetch = async (input) => {
      const url = String(input);
      if (url.startsWith("https://api.github.com/")) {
        return new Response(
          JSON.stringify({
            message:
              "API rate limit exceeded for 104.22.16.97. (But here's the good news: Authenticated requests get a higher rate limit.)",
          }),
          {
            status: 403,
            statusText: "Forbidden",
            headers: { "x-ratelimit-remaining": "0" },
          },
        );
      }
      if (url.includes("/pull/48404")) {
        return new Response('<div data-status="pullOpened"></div>');
      }
      return new Response('<div data-status="pullMerged"></div>');
    };

    const items = await loadContributions(fetcher);
    expect(items.find((item) => item.number === 48404)?.status).toBe("OPEN");
    expect(items.filter((item) => item.number !== 48404).every((item) => item.status === "MERGED")).toBe(
      true,
    );
  });

  it("sends the optional GitHub token on API requests", async () => {
    await clearContributionCache();
    const authorizations: string[] = [];
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.startsWith("https://api.github.com/")) {
        authorizations.push(new Headers(init?.headers).get("Authorization") ?? "");
        return Response.json({ state: "closed", merged: true });
      }
      throw new Error(`unexpected fetch ${url}`);
    };

    await loadContributions(fetcher, caches.default, contributionAllowlist, Date.now(), "test-token");
    expect(authorizations).toEqual(Array(contributionAllowlist.length).fill("Bearer test-token"));
  });
});

describe("any other path", () => {
  it.each(["/card", "/card.svg/", "/contributions.svg/", "/index.html", "/favicon.ico"])(
    "returns 404 for %s",
    async (path) => {
      expect((await get(path)).response.status).toBe(404);
    },
  );
});

describe("HTTP methods", () => {
  it.each(["/", "/card.svg", "/contributions.svg"])("returns an empty body for HEAD %s", async (path) => {
    const response = await exports.default.fetch(`https://profile.example${path}`, {
      method: "HEAD",
      headers: { "CF-Connecting-IP": "203.0.113.10" },
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("");
  });

  it.each(["/", "/card.svg", "/contributions.svg"])("returns 405 for POST %s", async (path) => {
    const response = await exports.default.fetch(`https://profile.example${path}`, {
      method: "POST",
      headers: { "CF-Connecting-IP": "203.0.113.10" },
    });
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("GET, HEAD");
  });
});

describe("rate limit", () => {
  it("returns 429 after one client exceeds 60 requests in a minute", async () => {
    const ip = "198.51.100.20";
    for (let i = 0; i < 60; i += 1) {
      expect((await get("/", ip)).response.status).toBe(200);
    }

    const blocked = await get("/card.svg", ip);
    expect(blocked.response.status).toBe(429);
    expect(blocked.response.headers.get("Retry-After")).toBe("60");
    expect(blocked.response.headers.get("Cache-Control")).toBe("no-store");
    expect(blocked.body).toBe("Too Many Requests");

    expect((await get("/", "198.51.100.21")).response.status).toBe(200);
  });
});

describe("escaping", () => {
  const hostile = {
    login: `x" onload="alert(1)`,
    name: "<script>alert(1)</script>",
    location: "Tom & Jerry's <b>",
    url: `https://example.com/?a=1&b="2"`,
  };

  it.each([
    ["HTML page", renderPage(hostile)],
    ["dark SVG card", renderCard(hostile, "dark")],
    ["light SVG card", renderCard(hostile, "light")],
    [
      "light contributions card",
      renderContributionsCard(
        [
          {
            owner: "<script>",
            repo: "repo",
            number: 1,
            summary: `Tom & Jerry's <b>`,
            status: "OPEN",
          },
        ],
        "light",
      ),
    ],
  ])("keeps profile text from becoming markup in the %s", (_name, output) => {
    expect(output).not.toContain("<script>");
    expect(output).not.toContain("<b>");
    expect(output).not.toContain(`" onload="`);
    expect(output).not.toMatch(/&(?!#?\w+;)/);
  });

  it("does not put a javascript URL in the page link", () => {
    const html = renderPage({
      ...hostile,
      url: "javascript:alert(1)",
    });
    expect(html).toContain('href="#"');
    expect(html).not.toContain('href="javascript:');
  });
});
