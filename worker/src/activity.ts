export interface ActivityCounts {
  pastDay: number;
  pastWeek: number;
  pastMonth: number;
}

export interface ActivitySnapshot {
  counts: ActivityCounts | undefined;
  fetchedAt: number | undefined;
  unavailable: boolean;
  stale: boolean;
}

interface CachedActivity {
  counts: ActivityCounts;
  fetchedAt: number;
}

interface SearchResponse {
  total_count?: unknown;
  incomplete_results?: unknown;
}

const author = "motoakidev";
const freshTtlMs = 60 * 60 * 1000;
const staleTtlSeconds = 7 * 24 * 60 * 60;
const staleTtlMs = staleTtlSeconds * 1000;
const cacheKey = "https://activity.cache/public-pr-counts-v1";
const maxHtmlBytes = 512 * 1024;
const githubApiHeaders = {
  Accept: "application/vnd.github+json",
  "User-Agent": "motoakidev-profile",
  "X-GitHub-Api-Version": "2022-11-28",
};
const githubHtmlHeaders = {
  Accept: "text/html",
  "User-Agent": "motoakidev-profile",
};

const windows = [
  { key: "pastDay", ms: 24 * 60 * 60 * 1000 },
  { key: "pastWeek", ms: 7 * 24 * 60 * 60 * 1000 },
  { key: "pastMonth", ms: 30 * 24 * 60 * 60 * 1000 },
] as const;

let memoryCache: CachedActivity | undefined;
let inFlight: Promise<ActivitySnapshot> | undefined;
let apiBlockedUntil = 0;

export function publicPullRequestQuery(sinceIso: string): string {
  return `is:pr author:${author} is:public created:>=${sinceIso}`;
}

export function sinceIso(now: number, windowMs: number): string {
  return new Date(now - windowMs).toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function countFromSearch(payload: SearchResponse): number {
  if (payload.incomplete_results === true) {
    throw new Error("GitHub search returned incomplete results");
  }
  if (
    typeof payload.total_count !== "number" ||
    !Number.isInteger(payload.total_count) ||
    payload.total_count < 0
  ) {
    throw new Error("GitHub search returned no total_count");
  }
  return payload.total_count;
}

export function countFromSearchHtml(html: string): number {
  const embedded = /"result_count"\s*:\s*(\d+)/.exec(html)?.[1];
  if (embedded !== undefined) return Number(embedded);
  const labeled = /([\d,]+)\s+results/.exec(html)?.[1];
  if (labeled !== undefined) return Number(labeled.replace(/,/g, ""));
  throw new Error("GitHub search HTML had no result count");
}

function apiHeaders(token?: string): HeadersInit {
  if (!token) return githubApiHeaders;
  return {
    ...githubApiHeaders,
    Authorization: `Bearer ${token}`,
  };
}

function isCachedActivity(value: unknown): value is CachedActivity {
  if (!value || typeof value !== "object") return false;
  const cached = value as CachedActivity;
  const counts = cached.counts;
  return (
    typeof cached.fetchedAt === "number" &&
    Boolean(counts) &&
    typeof counts.pastDay === "number" &&
    typeof counts.pastWeek === "number" &&
    typeof counts.pastMonth === "number"
  );
}

function isFresh(cached: CachedActivity | undefined, now: number): boolean {
  return cached !== undefined && now - cached.fetchedAt < freshTtlMs;
}

function isWithinStaleWindow(cached: CachedActivity | undefined, now: number): boolean {
  return cached !== undefined && now - cached.fetchedAt < staleTtlMs;
}

async function readCache(cache: Cache, now: number): Promise<CachedActivity | undefined> {
  if (memoryCache) {
    if (isWithinStaleWindow(memoryCache, now)) return memoryCache;
    memoryCache = undefined;
  }
  try {
    const hit = await cache.match(cacheKey);
    if (!hit) return undefined;
    const parsed: unknown = await hit.json();
    if (!isCachedActivity(parsed) || !isWithinStaleWindow(parsed, now)) return undefined;
    memoryCache = parsed;
    return parsed;
  } catch {
    return undefined;
  }
}

async function writeCache(cache: Cache, payload: CachedActivity): Promise<void> {
  memoryCache = payload;
  try {
    await cache.put(
      cacheKey,
      new Response(JSON.stringify(payload), {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": `max-age=${staleTtlSeconds}`,
        },
      }),
    );
  } catch {
    // Cache API can be unavailable; the in-memory copy still serves this isolate.
  }
}

async function readCappedText(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  try {
    while (bytes < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return text;
  } finally {
    await reader.cancel();
  }
}

async function discardBody(response: Response): Promise<number> {
  const text = await readCappedText(response, 500);
  return text.length;
}

function logGitHubFailure(details: {
  source: "api" | "html";
  status?: number;
  statusText?: string;
  remaining?: string | null;
  retryAfter?: string | null;
  bodyLength?: number;
  error?: string;
}): void {
  console.error({
    event: "github_activity_count_failed",
    ...details,
  });
}

async function fetchCountFromApi(
  query: string,
  fetcher: typeof fetch,
  token?: string,
): Promise<number> {
  const url = `https://api.github.com/search/issues?${new URLSearchParams({ q: query, per_page: "1" })}`;
  let response: Response;
  try {
    response = await fetcher(url, { headers: apiHeaders(token) });
  } catch (error) {
    logGitHubFailure({
      source: "api",
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
  if (!response.ok) {
    const bodyLength = await discardBody(response);
    const retryAfter = response.headers.get("retry-after");
    const reset = response.headers.get("x-ratelimit-reset");
    logGitHubFailure({
      source: "api",
      status: response.status,
      statusText: response.statusText,
      remaining: response.headers.get("x-ratelimit-remaining"),
      retryAfter,
      bodyLength,
    });
    if (response.status === 403 || response.status === 429) {
      apiBlockedUntil = Math.max(apiBlockedUntil, blockUntil(retryAfter, reset));
    }
    throw new Error(`GitHub search returned ${response.status}`);
  }
  return countFromSearch((await response.json()) as SearchResponse);
}

function blockUntil(retryAfter: string | null, reset: string | null): number {
  const now = Date.now();
  const retrySeconds = retryAfter === null ? Number.NaN : Number(retryAfter);
  if (Number.isFinite(retrySeconds) && retrySeconds > 0) {
    return now + retrySeconds * 1000;
  }
  const resetSeconds = reset === null ? Number.NaN : Number(reset);
  if (Number.isFinite(resetSeconds) && resetSeconds > 0) {
    return resetSeconds * 1000;
  }
  return now + 60 * 1000;
}

export function countsAreMonotonic(counts: ActivityCounts): boolean {
  return counts.pastDay <= counts.pastWeek && counts.pastWeek <= counts.pastMonth;
}

async function fetchCountFromHtml(query: string, fetcher: typeof fetch): Promise<number> {
  const url = `https://github.com/search?${new URLSearchParams({ q: query, type: "pullrequests" })}`;
  let response: Response;
  try {
    response = await fetcher(url, { headers: githubHtmlHeaders });
  } catch (error) {
    logGitHubFailure({
      source: "html",
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
  if (!response.ok) {
    const bodyLength = await discardBody(response);
    logGitHubFailure({
      source: "html",
      status: response.status,
      statusText: response.statusText,
      bodyLength,
    });
    throw new Error(`GitHub search HTML returned ${response.status}`);
  }
  return countFromSearchHtml(await readCappedText(response, maxHtmlBytes));
}

function queriesFor(now: number): string[] {
  return windows.map((window) => publicPullRequestQuery(sinceIso(now, window.ms)));
}

async function fetchCountsFrom(
  source: "api" | "html",
  fetcher: typeof fetch,
  now: number,
  token?: string,
): Promise<ActivityCounts> {
  const counts = await Promise.all(
    queriesFor(now).map((query) =>
      source === "api" ? fetchCountFromApi(query, fetcher, token) : fetchCountFromHtml(query, fetcher),
    ),
  );
  const pastDay = counts[0];
  const pastWeek = counts[1];
  const pastMonth = counts[2];
  if (pastDay === undefined || pastWeek === undefined || pastMonth === undefined) {
    throw new Error("GitHub search did not return all activity windows");
  }
  const countsForWindows = { pastDay, pastWeek, pastMonth };
  if (!countsAreMonotonic(countsForWindows)) {
    throw new Error("GitHub search returned inconsistent activity windows");
  }
  return countsForWindows;
}

async function fetchCounts(
  fetcher: typeof fetch,
  now: number,
  token?: string,
): Promise<ActivityCounts> {
  if (Date.now() >= apiBlockedUntil) {
    try {
      return await fetchCountsFrom("api", fetcher, now, token);
    } catch {
      // Fall through to the public HTML search. A 403 or 429 also blocks later API retries.
    }
  }
  return await fetchCountsFrom("html", fetcher, now);
}

function snapshotFromCache(
  cached: CachedActivity | undefined,
  unavailable: boolean,
  stale: boolean,
): ActivitySnapshot {
  return {
    counts: cached?.counts,
    fetchedAt: cached?.fetchedAt,
    unavailable,
    stale,
  };
}

async function refreshActivity(
  fetcher: typeof fetch,
  cache: Cache,
  now: number,
  token?: string,
): Promise<ActivitySnapshot> {
  const cached = await readCache(cache, now);
  if (isFresh(cached, now)) {
    return snapshotFromCache(cached, false, false);
  }

  try {
    const counts = await fetchCounts(fetcher, now, token);
    const next = { counts, fetchedAt: now };
    await writeCache(cache, next);
    return snapshotFromCache(next, false, false);
  } catch {
    if (cached) return snapshotFromCache(cached, false, true);
    return { counts: undefined, fetchedAt: undefined, unavailable: true, stale: false };
  }
}

export async function loadActivity(
  fetcher: typeof fetch = fetch,
  cache: Cache = caches.default,
  now: number = Date.now(),
  token?: string,
): Promise<ActivitySnapshot> {
  if (inFlight) return inFlight;
  inFlight = refreshActivity(fetcher, cache, now, token).finally(() => {
    inFlight = undefined;
  });
  return inFlight;
}

export async function clearActivityCache(cache: Cache = caches.default): Promise<void> {
  memoryCache = undefined;
  inFlight = undefined;
  apiBlockedUntil = 0;
  try {
    await cache.delete(cacheKey);
  } catch {
    // Tests and local runs still proceed if the Cache API is unavailable.
  }
}
