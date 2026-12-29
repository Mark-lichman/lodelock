// "Ask Lodelock to score a company" (docs/plan-launch-jointlc.md, phase 2). The form posts to
// POST /api/lodelock/v1/intake/request. The free checks run at once, and enrichment waits in the queue.
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
const pageLink = (id) => `company.html?id=${encodeURIComponent(id)}`;

// What the page says after a request. Returns { html, ok }. Pure, so tests read it without a page.
export function requestMessage(status, data = {}) {
  if (data.state === "accepted") {
    const checks = data.checks?.legal_purpose ? " The free checks are done, and its own site says it is a benefit corporation." : " The free checks are done.";
    const watch = data.watching ? " We will email you when it is scored." : data.watch_note ? ` ${data.watch_note}` : "";
    return { ok: true, html: `Thanks. ${esc(data.name)} is in the queue, number ${Number(data.queue) || 1}.${checks}${esc(watch)} <a href="${pageLink(data.company_id)}">See its page</a>` };
  }
  if (data.state === "known") {
    const watch = data.watching ? " We will email you when it is scored." : "";
    const note = data.review === "unreviewed" ? ` A maintainer has not reviewed it yet.${watch}` : "";
    return { ok: true, html: `Lodelock already has ${esc(data.name)}.${esc(note)} <a href="${pageLink(data.company_id)}">See its page</a>` };
  }
  if (status === 404 || status === 503) return { ok: false, html: "Requests are not open on this copy of Lodelock. Open an issue on GitHub to ask for a company." };
  return { ok: false, html: esc(data.error || "The request did not go through. Try again in a minute.") };
}

const STYLE = `.reqForm label { display: block; margin: 12px 0 4px; font-weight: 600; }
.reqForm label.reqWatch { font-weight: 400; }
.reqForm input[type=text], .reqForm input[type=url] { width: 100%; box-sizing: border-box; font: inherit; padding: 9px 11px; border: 1.5px solid #c9c2b4; border-radius: 8px; }
.reqForm .reqOk { border-left: 4px solid #1f6b4a; background: #eef7f1; padding: 10px 12px; border-radius: 8px; }`;

// Draws the form in node. name fills the company name box.
export async function requestForm(node, { name = "" } = {}) {
  if (!node) return;
  if (!document.getElementById("reqStyle")) document.head.insertAdjacentHTML("beforeend", `<style id="reqStyle">${STYLE}</style>`);
  node.classList.add("reqForm");
  node.innerHTML = `
    <label for="reqName">Company name</label><input type="text" id="reqName" maxlength="120" autocomplete="organization" value="${esc(name)}">
    <label for="reqSite">Website</label><input type="url" id="reqSite" maxlength="200" placeholder="https://">
    <label for="reqBoard">Job board link (optional)</label><input type="url" id="reqBoard" maxlength="500" placeholder="https://jobs.ashbyhq.com/...">
    <label class="reqWatch"><input type="checkbox" id="reqNotify" disabled> Email me when it is scored <span class="small muted" id="reqWatchNote">Sign in to turn this on.</span></label>
    <p><button class="btn" type="button" id="reqSend">Send the request</button></p>
    <p class="small" id="reqMsg" role="status"></p>`;
  const $ = (id) => node.querySelector(`#${id}`);
  try {
    const r = await fetch("/api/lodelock/ai");
    const pass = r.ok ? (await r.json())?.pass : null;
    if (pass?.signed_in) { $("reqNotify").disabled = false; $("reqNotify").checked = true; $("reqWatchNote").textContent = ""; }
    else if (pass?.enabled) $("reqWatchNote").innerHTML = '<a href="account.html">Sign in</a> to turn this on.';
    else $("reqWatchNote").textContent = "Email needs a member account on this site.";
  } catch { /* The page works without accounts. */ }
  $("reqSend").addEventListener("click", async () => {
    const msg = $("reqMsg");
    const body = { name: $("reqName").value.trim(), website: $("reqSite").value.trim(), notify: $("reqNotify").checked };
    const board = $("reqBoard").value.trim();
    if (board) body.board_url = board;
    $("reqSend").disabled = true;
    msg.className = "small";
    msg.textContent = "Checking the website. This takes a few seconds.";
    let out;
    try {
      const r = await fetch("/api/lodelock/v1/intake/request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      out = requestMessage(r.status, await r.json().catch(() => ({})));
    } catch { out = { ok: false, html: "Could not reach the site. Try again in a minute." }; }
    msg.className = out.ok ? "small reqOk" : "small err";
    msg.innerHTML = out.html;
    $("reqSend").disabled = false;
  });
}
