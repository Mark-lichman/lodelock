// Picks how an AI step runs, and shows the chooser the first time a person needs one.
// Order: the person's own key if saved, then a search pass the person chose, then the site's key if the site
// offers it to everyone, then the chooser.
// The chooser follows docs/design/open-access.md, screens 1 and 2.
import { getKey, saveKey, forgetKey, remembered, checkKey, aiChoice, setChoice } from "./anthropic.js";

export const ACCOUNT_PAGE = "account.html";
let status = null;

// Asks the Worker how it runs AI steps: { site, pass }. A static copy has no Worker, so the answer is no to both.
export async function aiStatus(fetchFn = globalThis.fetch) {
  if (status) return status;
  try {
    const r = await fetchFn("/api/lodelock/ai");
    status = r.ok && r.headers.get("Content-Type")?.includes("json") ? await r.json() : null;
  } catch { status = null; }
  status = { site: status?.site === true, pass: status?.pass ?? { enabled: false } };
  return status;
}
export const siteHasAi = async (fetchFn) => (await aiStatus(fetchFn)).site;
// The Worker said no after all (it answered 403), so ask it again next time.
export const siteSaysNo = () => { status = null; };

// Returns { via: "key", key }, { via: "pass" }, { via: "site" }, { via: "free" } or null when the person closes the dialog.
// "pass" and "site" both post to the Worker's route. step.site false: only a pass or the person's own key runs it.
export async function aiRoute(step) {
  const key = getKey();
  if (key) return { via: "key", key };
  const { site, pass } = await aiStatus();
  if (aiChoice() === "pass" && pass.active) return { via: "pass" };
  if (step.site !== false && site) return { via: "site" };
  return choose(step, pass);
}

// The message for a 403 from a site route, and whether the page should fall back to the free version.
export function passProblem(data) {
  if (["cap", "pass_ended", "no_pass"].includes(data?.code)) { siteSaysNo(); return true; }
  return false;
}

const CSS = `
.ai-dlg { border: 1px solid var(--line, #ccc); border-radius: var(--radius, 14px); padding: 22px; max-width: 560px; width: calc(100% - 32px); background: var(--surface, #fff); color: var(--ink, #16202e); }
.ai-dlg::backdrop { background: rgba(10, 16, 26, .45); }
.ai-dlg h2 { margin: 0 0 8px; }
.ai-dlg .ai-card { border: 1px solid var(--line, #ccc); border-radius: 12px; padding: 12px 14px; margin: 10px 0; }
.ai-dlg .ai-card h3 { font-size: 17px; margin: 0 0 4px; }
.ai-dlg .ai-card p { margin: 0 0 8px; }
.ai-dlg input[type=password] { width: 100%; font: inherit; padding: 9px 12px; border: 1.5px solid var(--line, #ccc); border-radius: 10px; }
.ai-dlg .ai-later { margin-top: 14px; }
.ai-dlg .ai-err { color: var(--bad, #9b2c1f); }
.ai-keybar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
`;

function addCss() {
  if (document.getElementById("ai-css")) return;
  const s = document.createElement("style");
  s.id = "ai-css"; s.textContent = CSS;
  document.head.append(s);
}

const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") e.className = v; else if (k in e) e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...kids.filter((k) => k != null));
  return e;
};

// The search pass card's button: use the pass, buy one, or sign in first. Off until the site sets the pass up.
function passAction(step, pass, done) {
  if (!pass.enabled) return el("p", { class: "small muted", textContent: "Coming later." });
  if (pass.active && (pass.left?.[step.name] ?? 0) > 0) {
    const use = el("button", { type: "button", class: "btn", textContent: "Use my pass" });
    use.onclick = () => { setChoice("pass"); done({ via: "pass" }); };
    return use;
  }
  if (pass.active) return el("p", { class: "small", textContent: "You used all of this step in your pass. Renew it on your account page." });
  const here = encodeURIComponent(location.pathname.split("/").pop() + location.search);
  return el("a", { class: "btn", href: `${ACCOUNT_PAGE}?next=${here}`, textContent: pass.signed_in ? "Get a pass" : "Sign in to get a pass" });
}

// The chooser: own key, search pass or run it yourself. "Not now" runs the free version.
function choose(step, pass = { enabled: false }) {
  addCss();
  return new Promise((resolve) => {
    const dlg = el("dialog", { class: "ai-dlg", "aria-labelledby": "ai-h" });
    let result = null;
    const done = (r) => { result = r; dlg.close(); };
    dlg.addEventListener("close", () => { dlg.remove(); resolve(result); });

    const later = el("button", { type: "button", class: "btn ghost ai-later", textContent: "Not now, use the free version" });
    later.onclick = () => done({ via: "free" });

    const showChooser = () => {
      const add = el("button", { type: "button", class: "btn", textContent: "Add my key" });
      add.onclick = showKey;
      dlg.replaceChildren(
        el("h2", { id: "ai-h", textContent: "This step uses AI" }),
        el("p", { textContent: step.what }),
        el("div", { class: "ai-card" },
          el("h3", { textContent: "Use your own Anthropic key" }),
          el("p", { class: "small", textContent: `You pay Anthropic directly, about ${step.cost} for this step. Your key stays in this browser.` }),
          add),
        el("div", { class: "ai-card" },
          el("h3", { textContent: pass.active ? "Use your search pass" : "Get a search pass" }),
          el("p", { class: "small", textContent: pass.active
            ? `Active until ${pass.until}. ${pass.left?.[step.name] ?? 0} ${step.unit ?? "uses"} left for this step.`
            : "$5.46 for 90 days. Covers about 3 full searches. No key needed." }),
          passAction(step, pass, done)),
        el("div", { class: "ai-card" },
          el("h3", { textContent: "Run Lodelock yourself" }),
          el("p", { class: "small", textContent: "Clone the free code and use your own key on your own computer." }),
          el("a", { href: "https://github.com/Mark-lichman/lodelock#three-ways-to-use-the-ai-steps", target: "_blank", rel: "noopener", textContent: "How to run it" })),
        later,
      );
      add.focus();
    };

    const showKey = () => {
      const input = el("input", { type: "password", id: "ai-key", autocomplete: "off", spellcheck: false, placeholder: "sk-ant-..." });
      const keep = el("input", { type: "checkbox", id: "ai-keep" });
      const err = el("p", { class: "ai-err", role: "alert" });
      const save = el("button", { type: "submit", class: "btn", textContent: "Check and save" });
      const back = el("button", { type: "button", class: "btn ghost", textContent: "Back" });
      back.onclick = showChooser;
      const form = el("form", {},
        el("label", { for: "ai-key", textContent: "Anthropic API key" }),
        input,
        el("p", { class: "small" }, el("a", { href: "https://console.anthropic.com/settings/keys", target: "_blank", rel: "noopener", textContent: "Get a key at console.anthropic.com" })),
        el("div", { class: "checks" }, el("label", {}, keep, " Remember on this device")),
        el("p", { class: "small muted", textContent: "Your key goes from this browser to Anthropic only. Lodelock's server never sees it. Anthropic bills you for each call. Lodelock counts the tokens each call used, never the text, to measure costs." }),
        err,
        el("div", { class: "actions" }, save, back),
      );
      form.onsubmit = async (e) => {
        e.preventDefault();
        save.disabled = true; save.textContent = "Checking...";
        err.textContent = "";
        const key = input.value.trim();
        const res = await checkKey(key);
        save.disabled = false; save.textContent = "Check and save";
        if (!res.ok) { err.textContent = res.error; input.focus(); return; }
        saveKey(key, keep.checked);
        input.value = "";
        done({ via: "key", key });
      };
      dlg.replaceChildren(el("h2", { id: "ai-h", textContent: "Add your own key" }), form, later);
      input.focus();
    };

    showChooser();
    document.body.append(dlg);
    dlg.showModal();
  });
}

// The "Your Anthropic key" line on a page. Shows where the key is kept and lets the person forget it.
export function keyBar(node, onChange = () => {}) {
  addCss();
  const draw = () => {
    const key = getKey();
    if (!key) {
      node.replaceChildren(el("span", { class: "small muted", textContent: "Your Anthropic key: none added. The first AI button asks how you want to run AI steps." }));
      return;
    }
    const forget = el("button", { type: "button", class: "btn ghost small", textContent: "Forget my key" });
    forget.onclick = () => { forgetKey(); draw(); onChange(); };
    node.replaceChildren(
      el("span", { class: "small", textContent: `Your Anthropic key: added, ending ${key.slice(-4)}, kept ${remembered() ? "on this device" : "in this tab only"}. AI steps go from this browser to Anthropic.` }),
      forget,
    );
  };
  node.classList.add("ai-keybar");
  draw();
  return draw;
}

// After a call on the person's key fails with a bad key, forget it, so the next press asks again.
export function afterKeyError(data) {
  if (data?.code === "bad_key") forgetKey();
}
