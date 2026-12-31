// The company records the pages read. They come from the live database API, so a company shows on the match page
// within an hour of its review. A copy of Lodelock with no database reads web/registry.json, built from registry/*.yaml.
// Shared by the pages, the Worker (GET /v1/registry) and the tests.
import { depthOf } from "./evidence.js";

export const REGISTRY_FORMAT = "lodelock-registry/1";
const API = "/api/lodelock/v1";

// What the match needs from one source: its kind, and the date and publisher that a dealbreaker reads.
const slimSource = (s) => ({ kind: s.kind, ...(s.published ? { published: s.published, publisher: s.publisher } : {}) });
const slimPlace = (p) => ({ tags: p.tags ?? [], ...(p.replaces ? { replaces: p.replaces } : {}) });

function slimSignal(s) {
  return {
    status: s.status,
    ...(s.stale_since ? { stale_since: s.stale_since } : {}),
    ...(s.value ? { value: s.value } : {}),
    ...(s.tags ? { tags: s.tags } : {}),
    ...(s.sources?.length ? { sources: s.sources.map(slimSource) } : {}),
    // The layoff caution links the first source of each event.
    ...(s.events ? { events: s.events.map(({ summary, ...e }) => ({ ...e, sources: (e.sources ?? []).map(({ kind, url }) => ({ kind, url })) })) } : {}),
    ...(s.product ? { product: slimPlace(s.product) } : {}),
    ...(s.inside ? { inside: slimPlace(s.inside) } : {}),
    ...(s.counter ? { counter: { sources: (s.counter.sources ?? []).map(slimSource) } } : {}),
  };
}

// One database record without its quotes, titles and summaries. The match gives it the same score as the full record.
export function slimRecord(c) {
  return {
    id: c.id, name: c.name, country: c.country,
    ...(c.website ? { website: c.website } : {}),
    in_incorruptible: c.in_incorruptible?.named === true,
    last_reviewed: c.last_reviewed,
    ...(c.review === "unreviewed" ? { review: "unreviewed" } : {}),
    depth: depthOf(c),
    signals: Object.fromEntries(Object.entries(c.signals ?? {}).map(([k, s]) => [k, slimSignal(s)])),
  };
}

// The body of GET /v1/registry. slim: the evidence behind a company is at GET /v1/companies/<id>.
export const slimRegistry = (docs) => ({ format: REGISTRY_FORMAT, slim: true, companies: docs.map(slimRecord) });

// A database record in the shape of a registry.json record.
export const fromApi = (c) => ({ ...c, mission: c.mission_statement?.text, in_incorruptible: c.in_incorruptible?.named === true });

const isJson = (r) => (r.headers.get("Content-Type") || "").includes("json");
const get = (url) => fetch(url);

async function registryFile(fetchFn) {
  const r = await fetchFn("./registry.json");
  if (!r.ok) throw new Error(`registry.json: ${r.status}`);
  return r.json();
}

// Every company, from the live API or else from the file that ships with the pages. Throws when both fail.
export async function loadRegistry(fetchFn = get) {
  try {
    const r = await fetchFn(`${API}/registry`);
    if (r.ok && isJson(r)) {
      const data = await r.json();
      if (data.format === REGISTRY_FORMAT && data.companies?.length) return data;
    }
  } catch {}
  return registryFile(fetchFn);
}

// One company with all its evidence: { company, candidates }, or null for an unknown id. Throws when both reads fail.
export async function loadCompany(id, fetchFn = get) {
  try {
    const r = await fetchFn(`${API}/companies/${encodeURIComponent(id)}`);
    if (isJson(r)) {
      const data = await r.json();
      if (r.ok && data.company) return { company: fromApi(data.company), candidates: data.candidates ?? [], live: true };
      // The database answered that it has no such company, or that it is hidden. The file can be older, so it does not count.
      if (r.status === 404 && data.error === "No such company.") return null;
    }
  } catch {}
  const company = (await registryFile(fetchFn)).companies.find((c) => c.id === id);
  return company ? { company, candidates: [], live: false } : null;
}

// True when a company's name or website holds every word the person typed.
const plain = (s) => String(s ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function nameMatches(company, query) {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = `${plain(company.name)} ${plain(company.name).replace(/[^a-z0-9]/g, "")} ${plain(company.website).replace(/^https?:\/\/(www\.)?/, "")}`;
  return words.every((w) => text.includes(w));
}
