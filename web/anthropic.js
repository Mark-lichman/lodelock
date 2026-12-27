// The person's own Anthropic key, used from this browser only.
// The browser calls api.anthropic.com directly. The key never reaches a Lodelock server.
// The key stays in this tab (sessionStorage) unless the person ticks "Remember on this device" (localStorage).
import { runStep, ownKeyError } from "./ai.js";

export const API = "https://api.anthropic.com/v1";
const KEY = "lodelock_ai_key";
const CHOICE = "lodelock_ai";

const store = (kind) => { try { return globalThis[kind] ?? null; } catch { return null; } };
const read = (kind, k) => { try { return store(kind)?.getItem(k) ?? null; } catch { return null; } };
const write = (kind, k, v) => { try { store(kind)?.setItem(k, v); } catch {} };
const drop = (kind, k) => { try { store(kind)?.removeItem(k); } catch {} };

export const getKey = () => read("sessionStorage", KEY) || read("localStorage", KEY) || "";
export const remembered = () => !!read("localStorage", KEY);

export function saveKey(key, remember = false) {
  forgetKey();
  write(remember ? "localStorage" : "sessionStorage", KEY, key.trim());
  write("localStorage", CHOICE, "key");
}

export function forgetKey() {
  drop("sessionStorage", KEY);
  drop("localStorage", KEY);
  if (read("localStorage", CHOICE) === "key") drop("localStorage", CHOICE);
}

// How AI steps run: "key", "pass" or "ask".
export const aiChoice = () => read("localStorage", CHOICE) || "ask";
export function setChoice(choice) {
  if (choice === "ask") drop("localStorage", CHOICE); else write("localStorage", CHOICE, choice);
}

// A key looks like sk-ant-... with no spaces. The real check is checkKey.
export const looksLikeKey = (k) => /^sk-ant-[A-Za-z0-9_-]{20,}$/.test(String(k ?? "").trim());

const headers = (key, betas) => ({
  "content-type": "application/json",
  "x-api-key": key,
  "anthropic-version": "2023-06-01",
  "anthropic-dangerous-direct-browser-access": "true",
  ...(betas?.length ? { "anthropic-beta": betas.join(",") } : {}),
});

async function apiError(r) {
  const data = await r.json().catch(() => null);
  const e = new Error(data?.error?.message || `Anthropic answered ${r.status}`);
  e.status = r.status;
  e.type = data?.error?.type;
  return e;
}

// One Messages API call. `betas` goes in the header, the rest in the body, as the SDK does.
export async function createMessage(key, params, fetchFn = globalThis.fetch) {
  const { betas, ...body } = params;
  const r = await fetchFn(`${API}/messages`, { method: "POST", headers: headers(key, betas), body: JSON.stringify(body) });
  if (!r.ok) throw await apiError(r);
  return r.json();
}

// Lists models: a free call that proves the key works. Returns { ok } or { ok: false, error }.
export async function checkKey(key, fetchFn = globalThis.fetch) {
  if (!looksLikeKey(key)) return { ok: false, error: "This does not look like an Anthropic key. Keys start with sk-ant-." };
  try {
    const r = await fetchFn(`${API}/models?limit=1`, { method: "GET", headers: headers(key.trim()) });
    if (r.ok) return { ok: true };
    const { data } = ownKeyError({ name: "check" }, await apiError(r));
    return { ok: false, error: data.error };
  } catch {
    return { ok: false, error: "Could not reach Anthropic. Check your connection and try again." };
  }
}

// Sends the token counts of one call to Lodelock, to measure what each step costs (open access phase 3).
// The row holds the step, the model and four numbers: no key, no text and no account. Pages only, never in tests.
export const USAGE_URL = "/api/lodelock/v1/usage";
export function reportUsage(row, fetchFn = globalThis.fetch) {
  if (typeof location === "undefined" || !row) return;
  fetchFn(USAGE_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(row), keepalive: true })
    .catch(() => {});
}

// Runs a step from web/ai.js on the person's key. Returns { status, data }, like the Worker routes.
export const runWithKey = (step, body, key, fetchFn = globalThis.fetch, { onUsage = reportUsage } = {}) =>
  runStep(step, body, (p) => createMessage(key, p, fetchFn), { onError: ownKeyError, onUsage: (row) => onUsage(row) });
