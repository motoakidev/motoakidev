import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import readme from "../../README.md?raw";
import {
  clearActivityCache,
  countFromSearch,
  countFromSearchHtml,
  countsAreMonotonic,
  loadActivity,
  publicPullRequestQuery,
} from "../src/activity";
import {
  clearContributionCache,
  contributionAllowlist,
  loadContributions,
  statusFromPull,
  statusFromPullHtml,
} from "../src/contributions";
import {
  measureSvgText,
  renderActivityCard,
  renderCard,
  renderContributionsCard,
  renderPage,
  renderTimelineCard,
  timelineCardSize,
  wrapSvgText,
} from "../src/render";
import { timelineEntries, timelineTitle } from "../src/timeline";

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

function joinedSvgText(svg: string): string {
  return svgText(svg).replace(/\n/g, " ");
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
    for (const fact of facts) expect(joinedSvgText(body)).toContain(fact);
  });

  it("renders a light card that differs from the dark one", async () => {
    const dark = await get("/card.svg?theme=dark");
    const light = await get("/card.svg?theme=light");

    expect(light.response.status).toBe(200);
    expect(light.body).not.toBe(dark.body);
    for (const fact of facts) expect(joinedSvgText(light.body)).toContain(fact);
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
      expect(svgText(body).replace(/\s+/g, "")).toContain(
        `${item.owner}/${item.repo} #${item.number}`.replace(/\s+/g, ""),
      );
      expect(svgText(body).replace(/\s+/g, "")).toContain(item.summary.replace(/\s+/g, ""));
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

const timelineFacts = [
  timelineTitle,
  "2023.03–Present",
  "VirtualWall",
  "Tech Lead",
  "2023.03–2023",
  "Backend-centered product work across frontend, infrastructure, CI/CD, and smart contracts.",
  "2024–2026.04",
  "Platform release and reliability; later security work and organization-wide AI coding tools.",
  "2026.05–Present",
  "System integration after a business transfer; security and development guardrails for AI-assisted work.",
  "2020.04–2023.02",
  "Lestas",
  "Backend Engineer",
  "In-house e-commerce. Backend in Rails and Go; later frontend, infrastructure, and CI.",
  "2018.04–2020.01",
  "NSC",
  "Manufacturing",
];

describe("GET /timeline.svg", () => {
  it("serves the hardcoded career timeline as a publicly cacheable SVG card", async () => {
    const { response, body } = await get("/timeline.svg");
    const text = joinedSvgText(body);

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/svg+xml");
    expect(response.headers.get("Cache-Control")).toContain("public");
    expect(maxAge(response)).toBeGreaterThan(0);
    expect(body).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    for (const fact of timelineFacts) expect(text.replace(/\s+/g, "")).toContain(fact.replace(/\s+/g, ""));
    expect(text).not.toContain("Rails backend first");
    expect(body).not.toContain("github.com");
  });

  it("renders a light timeline card that differs from the dark one", async () => {
    const dark = await get("/timeline.svg?theme=dark");
    const light = await get("/timeline.svg?theme=light");

    expect(light.response.status).toBe(200);
    expect(light.body).not.toBe(dark.body);
    expect(joinedSvgText(light.body)).toContain("Experience");
    expect(joinedSvgText(light.body)).toContain(
      "In-house e-commerce. Backend in Rails and Go; later frontend, infrastructure, and CI.",
    );
  });

  it.each(["/timeline.svg", "/timeline.svg?theme=", "/timeline.svg?theme=sepia"])(
    "falls back to the dark timeline card for %s",
    async (path) => {
      const dark = await get("/timeline.svg?theme=dark");

      expect((await get(path)).body).toBe(dark.body);
    },
  );

  it("wraps long lines so they stay inside the card", () => {
    const svg = renderTimelineCard("light");
    const { width } = timelineCardSize();
    const texts = Array.from(svg.matchAll(/<text x="(\d+(?:\.\d+)?)"[^>]*font-size="(\d+)"[^>]*>([^<]*)<\/text>/g));

    expect(texts.length).toBeGreaterThan(timelineFacts.length);
    for (const match of texts) {
      const x = Number(match[1]);
      const fontSize = Number(match[2]);
      const value = match[3] ?? "";
      const bold = match[0].includes('font-weight="700"');
      expect(x + measureSvgText(value, fontSize, bold)).toBeLessThanOrEqual(width - 20);
    }
  });

  it("keeps VirtualWall as one company block with period items", () => {
    expect(timelineEntries[0]?.company).toBe("VirtualWall");
    expect(timelineEntries[0]?.items).toHaveLength(3);
    expect(timelineEntries.map((entry) => entry.company)).toEqual(["VirtualWall", "Lestas", "NSC"]);
  });
});

describe("svg text wrapping", () => {
  it("breaks a long sentence onto more than one line", () => {
    const lines = wrapSvgText(
      "Backend-centered product work across frontend, infrastructure, CI/CD, and smart contracts.",
      220,
      13,
    );

    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(" ")).toBe(
      "Backend-centered product work across frontend, infrastructure, CI/CD, and smart contracts.",
    );
    for (const line of lines) expect(measureSvgText(line, 13)).toBeLessThanOrEqual(220);
  });
});

describe("GET /activity.svg", () => {
  async function seedCounts() {
    await clearActivityCache();
    await loadActivity(async (input) => {
      const url = String(input);
      if (url.includes("created%3A%3E%3D") || url.includes("created:>=")) {
        if (url.includes("api.github.com")) {
          return Response.json({ total_count: 4, incomplete_results: false });
        }
      }
      return Response.json({ total_count: 4, incomplete_results: false });
    });
  }

  it("serves public pull request counts as a publicly cacheable SVG card", async () => {
    await seedCounts();
    const { response, body } = await get("/activity.svg");

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/svg+xml");
    expect(response.headers.get("Cache-Control")).toContain("public");
    expect(maxAge(response)).toBeGreaterThan(0);
    expect(body).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    expect(svgText(body)).toContain("Public pull requests");
    expect(svgText(body)).toContain("Past 24 hours");
    expect(svgText(body)).toContain("Past 7 days");
    expect(svgText(body)).toContain("Past 30 days");
    expect(joinedSvgText(body)).toContain("Created by @motoakidev in public repositories, including his own");
    expect(svgText(body)).toContain("4");
    expect(body).not.toContain("repository_url");
    expect(joinedSvgText(body)).toContain("including his own");
  });

  it("renders a light activity card that differs from the dark one", async () => {
    await seedCounts();
    const dark = await get("/activity.svg?theme=dark");
    const light = await get("/activity.svg?theme=light");

    expect(light.response.status).toBe(200);
    expect(light.body).not.toBe(dark.body);
    expect(svgText(light.body)).toContain("Public pull requests");
  });

  it.each(["/activity.svg", "/activity.svg?theme=", "/activity.svg?theme=sepia"])(
    "falls back to the dark activity card for %s",
    async (path) => {
      await seedCounts();
      const dark = await get("/activity.svg?theme=dark");

      expect((await get(path)).body).toBe(dark.body);
    },
  );
});

describe("public pull request counts", () => {
  it("always searches public pull requests authored by motoakidev", () => {
    expect(publicPullRequestQuery("2026-12-01T00:00:00Z")).toBe(
      "is:pr author:motoakidev is:public created:>=2026-12-01T00:00:00Z",
    );
  });

  it("reads total_count and rejects incomplete search results", () => {
    expect(countFromSearch({ total_count: 11, incomplete_results: false })).toBe(11);
    expect(() => countFromSearch({ total_count: 11, incomplete_results: true })).toThrow(
      /incomplete/,
    );
  });

  it("reads the result count from public search HTML", () => {
    expect(countFromSearchHtml('{"result_count":11}')).toBe(11);
    expect(countFromSearchHtml("<span>1,024 results</span>")).toBe(1024);
    expect(() => countFromSearchHtml("<html>no count</html>")).toThrow(/no result count/);
  });

  it("rejects windows that are not nested", () => {
    expect(countsAreMonotonic({ pastDay: 10, pastWeek: 10, pastMonth: 11 })).toBe(true);
    expect(countsAreMonotonic({ pastDay: 11, pastWeek: 10, pastMonth: 11 })).toBe(false);
  });

  it("loads the three windows from the Search API and reuses the cache", async () => {
    await clearActivityCache();
    const queries: string[] = [];
    const fetcher: typeof fetch = async (input) => {
      const url = new URL(String(input));
      queries.push(url.searchParams.get("q") ?? "");
      return Response.json({ total_count: queries.length, incomplete_results: false });
    };

    const first = await loadActivity(fetcher, caches.default, Date.parse("2026-12-31T08:00:00Z"));
    const second = await loadActivity(fetcher, caches.default, Date.parse("2026-12-31T08:00:00Z"));

    expect(first.counts).toEqual({ pastDay: 1, pastWeek: 2, pastMonth: 3 });
    expect(second).toEqual(first);
    expect(queries).toHaveLength(3);
    expect(queries.every((query) => query.includes("is:public"))).toBe(true);
    expect(queries.every((query) => query.includes("author:motoakidev"))).toBe(true);
  });

  it("falls back to public search HTML when the API is rate limited", async () => {
    await clearActivityCache();
    const fetcher: typeof fetch = async (input) => {
      const url = String(input);
      if (url.startsWith("https://api.github.com/")) {
        return new Response("API rate limit exceeded", {
          status: 403,
          statusText: "Forbidden",
          headers: { "x-ratelimit-remaining": "0" },
        });
      }
      return new Response('<script type="application/json">{"result_count":7}</script>');
    };

    const snapshot = await loadActivity(fetcher);
    expect(snapshot.counts).toEqual({ pastDay: 7, pastWeek: 7, pastMonth: 7 });
    expect(snapshot.unavailable).toBe(false);
    expect(snapshot.stale).toBe(false);
  });

  it("does not mix Search API counts with HTML counts in one refresh", async () => {
    await clearActivityCache();
    const sources: string[] = [];
    const fetcher: typeof fetch = async (input) => {
      const url = String(input);
      sources.push(url.startsWith("https://api.github.com/") ? "api" : "html");
      if (url.startsWith("https://api.github.com/")) {
        return new Response("rate limited", { status: 403 });
      }
      return new Response('{"result_count":5}');
    };

    const snapshot = await loadActivity(fetcher);
    expect(snapshot.counts).toEqual({ pastDay: 5, pastWeek: 5, pastMonth: 5 });
    expect(sources.filter((source) => source === "api")).toHaveLength(3);
    expect(sources.filter((source) => source === "html")).toHaveLength(3);
  });

  it("does not send the GitHub token to the public HTML search fallback", async () => {
    await clearActivityCache();
    const htmlAuthorizations: Array<string | null> = [];
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.startsWith("https://api.github.com/")) {
        return new Response("rate limited", { status: 403 });
      }
      htmlAuthorizations.push(new Headers(init?.headers).get("Authorization"));
      return new Response('{"result_count":3}');
    };

    await loadActivity(fetcher, caches.default, Date.now(), "test-token");
    expect(htmlAuthorizations).toEqual([null, null, null]);
  });

  it("labels cached counts as stale when a refresh fails", async () => {
    await clearActivityCache();
    const startedAt = Date.parse("2026-12-31T08:00:00Z");
    const fetcher: typeof fetch = async () =>
      Response.json({ total_count: 9, incomplete_results: false });

    await loadActivity(fetcher, caches.default, startedAt);
    const stale = await loadActivity(
      async () => {
        throw new Error("network down");
      },
      caches.default,
      startedAt + 60 * 60 * 1000 + 1,
    );

    expect(stale.stale).toBe(true);
    expect(stale.counts).toEqual({ pastDay: 9, pastWeek: 9, pastMonth: 9 });
    expect(joinedSvgText(renderActivityCard(stale, "light"))).toContain("Showing cached counts");
    expect(joinedSvgText(renderActivityCard(stale, "light"))).not.toContain("Updated hourly");
  });

  it("stops serving in-memory counts after the seven-day stale window", async () => {
    await clearActivityCache();
    const startedAt = Date.parse("2026-12-31T08:00:00Z");
    await loadActivity(
      async () => Response.json({ total_count: 4, incomplete_results: false }),
      caches.default,
      startedAt,
    );

    const expired = await loadActivity(
      async () => {
        throw new Error("network down");
      },
      caches.default,
      startedAt + 7 * 24 * 60 * 60 * 1000 + 1,
    );

    expect(expired.unavailable).toBe(true);
    expect(expired.counts).toBeUndefined();
  });

  it("does not keep a partial refresh when one window fails", async () => {
    await clearActivityCache();
    let apiCalls = 0;
    const fetcher: typeof fetch = async (input) => {
      const url = String(input);
      if (url.startsWith("https://api.github.com/")) {
        apiCalls += 1;
        if (apiCalls === 1) {
          return Response.json({ total_count: 2, incomplete_results: false });
        }
        return new Response("rate limited", { status: 403 });
      }
      throw new Error("html down");
    };

    const snapshot = await loadActivity(fetcher);
    expect(snapshot.unavailable).toBe(true);
    expect(snapshot.counts).toBeUndefined();
  });

  it("shows an em dash instead of zero when GitHub cannot be reached", async () => {
    await clearActivityCache();
    const snapshot = await loadActivity(async () => {
      throw new Error("network down");
    });

    expect(snapshot.unavailable).toBe(true);
    expect(snapshot.counts).toBeUndefined();
    const svg = renderActivityCard(snapshot, "light");
    expect(joinedSvgText(svg)).toContain("—");
    expect(joinedSvgText(svg)).toContain("Counts unavailable");
    expect(svgText(svg)).not.toMatch(/(^|\n)0(\n|$)/);
  });

  it("sends the optional GitHub token on Search API requests", async () => {
    await clearActivityCache();
    const authorizations: string[] = [];
    const fetcher: typeof fetch = async (_input, init) => {
      authorizations.push(new Headers(init?.headers).get("Authorization") ?? "");
      return Response.json({ total_count: 2, incomplete_results: false });
    };

    await loadActivity(fetcher, caches.default, Date.now(), "test-token");
    expect(authorizations).toEqual(["Bearer test-token", "Bearer test-token", "Bearer test-token"]);
  });
});

describe("any other path", () => {
  it.each(["/card", "/card.svg/", "/contributions.svg/", "/timeline.svg/", "/activity.svg/", "/index.html", "/favicon.ico"])(
    "returns 404 for %s",
    async (path) => {
      expect((await get(path)).response.status).toBe(404);
    },
  );
});

describe("HTTP methods", () => {
  it.each(["/", "/card.svg", "/contributions.svg", "/timeline.svg", "/activity.svg"])("returns an empty body for HEAD %s", async (path) => {
    const response = await exports.default.fetch(`https://profile.example${path}`, {
      method: "HEAD",
      headers: { "CF-Connecting-IP": "203.0.113.10" },
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("");
  });

  it.each(["/", "/card.svg", "/contributions.svg", "/timeline.svg", "/activity.svg"])("returns 405 for POST %s", async (path) => {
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
    [
      "light activity card",
      renderActivityCard(
        {
          counts: { pastDay: 1, pastWeek: 2, pastMonth: 3 },
          fetchedAt: 0,
          unavailable: false,
          stale: false,
        },
        "light",
      ),
    ],
    ["light timeline card", renderTimelineCard("light")],
    ["dark timeline card", renderTimelineCard("dark")],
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

describe("profile card layout rules", () => {
  const mobileCardWidth = 330;
  const minEffectiveFont = 12;

  async function renderedCards() {
    await clearActivityCache();
    await loadActivity(async () => Response.json({ total_count: 4, incomplete_results: false }));
    const paths = ["/card.svg", "/contributions.svg", "/activity.svg", "/timeline.svg"];
    const cards = [];
    for (const path of paths) {
      const { body } = await get(`${path}?theme=light`, "203.0.113.77");
      cards.push({ path, svg: body });
    }
    return cards;
  }

  it("keeps README images responsive by omitting fixed heights", () => {
    const images = Array.from(readme.matchAll(/<img\b[^>]*>/g), (match) => match[0]);
    expect(images.length).toBeGreaterThan(0);
    for (const image of images) {
      expect(image).toMatch(/\swidth="\d+"/);
      expect(image).not.toMatch(/\sheight=/);
    }
  });

  it("keeps every profile card on the same width", async () => {
    const cards = await renderedCards();
    const widths = cards.map(({ svg }) => {
      const match = /<svg\b[^>]*\swidth="(\d+)"/.exec(svg);
      return Number(match?.[1]);
    });
    expect(new Set(widths).size).toBe(1);
    const readmeWidths = Array.from(
      readme.matchAll(/<img\b[^>]*\swidth="(\d+)"/g),
      (match) => Number(match[1]),
    );
    expect(new Set(readmeWidths)).toEqual(new Set(widths));
  });

  it("keeps card text readable after shrinking to a phone-width README", async () => {
    const cards = await renderedCards();
    for (const { path, svg } of cards) {
      const width = Number(/<svg\b[^>]*\swidth="(\d+)"/.exec(svg)?.[1]);
      const sizes = Array.from(
        svg.matchAll(/font-size="(\d+(?:\.\d+)?)"/g),
        (match) => Number(match[1]),
      );
      expect(sizes.length, path).toBeGreaterThan(0);
      const minSize = Math.min(...sizes);
      expect((minSize * mobileCardWidth) / width, path).toBeGreaterThanOrEqual(minEffectiveFont);
    }
  });
});
