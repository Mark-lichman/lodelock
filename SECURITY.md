# Security

## Report a problem

Report a security problem privately through the **Security** tab of this repository ("Report a vulnerability"). Please do not open a public issue for it.

Include the steps to reproduce it and what an attacker gains. You will get a reply within 7 days.

## What counts

- A way to write to the registry without a valid key.
- A way to read a person's resume, profile or email from the server. Lodelock keeps these in the browser, so any server copy is a bug. The one planned exception: a member who ticks "Save my profile to my account".
- A way to make a person's own Anthropic key reach a Lodelock server, or leave the browser for any host but `api.anthropic.com`.
- A way to spend the maintainer's Claude key without the member cookie, without a search pass, past a pass's caps, or past the rate limits.
- A way to make a check publish a quote that the source page does not contain.

## What does not count

- Wrong or stale company data. Open an issue or a pull request with a source.
- Rate limits that a person reaches by normal use.

## Keys

Never paste an API key into an issue, a pull request or a commit. If a key leaks, revoke it at its provider first, then tell us.

How Lodelock treats keys:

- **Your own key in the browser** stays in the tab (`sessionStorage`) unless you tick "Remember on this device" (`localStorage`). The browser sends it only to `api.anthropic.com`. "Forget my key" clears both.
- **Your own copy** reads `ANTHROPIC_API_KEY` from `.dev.vars`, which git ignores.
- **The site's key** lives in a Cloudflare secret. On jointlc.org, `SITE_KEY_AI=off` keeps it away from the resume read and the plan draft: those run on each person's own key. Once the search pass ships, it serves only pass holders, within each pass's caps.
- **Cost counts.** Each AI call logs its step, its model and its token counts in the `ai_usage` table, on the site's key and on a person's own key alike. A row holds no text, no key, no address and no account. `GET /api/lodelock/v1/usage` shows the summary.
- **Accounts.** A member who signs in for the search pass has an account row: the email, the pass end date and the date it was last checked. Sign-in links work once, for 30 minutes, and only their SHA-256 is kept. The account cookie holds a random id and a signature, no email.
- **Writer keys** for the registry are stored as SHA-256 hashes, never in plain text.
- **Lodelock holds no card data.** The search pass is paid on the community's payment page.
