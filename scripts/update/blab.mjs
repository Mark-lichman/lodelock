// B Lab check: reads a company's page in the public B Corp directory.
// It reports a lead when the page is gone or no longer shows a certification date.

export const blabUrl = (slug) => `https://www.bcorporation.net/en-us/find-a-b-corp/company/${slug}/`;

// Pure: pull the visible "Certified Since" date and the overall score from the page HTML.
export function readBLabPage(html) {
  const text = String(html).replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, "\n").split("\n").map((s) => s.trim()).filter(Boolean);
  const at = text.findIndex((l) => /^certified since$/i.test(l));
  const since = at >= 0 && /^[A-Z][a-z]+ \d{4}$/.test(text[at + 1] ?? "") ? text[at + 1] : null;
  const score = String(html).match(/overall score of (\d+(?:\.\d+)?)/i);
  return { certifiedSince: since, score: score ? Number(score[1]) : null };
}

export async function checkBLab(company, { fetch }) {
  const slug = company.identifiers?.b_lab_slug;
  const tags = company.signals?.b_corp?.tags ?? [];
  const certified = tags.includes("certified");
  if (!slug) {
    return { leads: [], notes: certified ? ["Tagged certified but has no b_lab_slug, so B Lab was not checked"] : [] };
  }
  const url = blabUrl(slug);
  const res = await fetch(url, { headers: { "User-Agent": "lodelock-registry-check (+https://github.com/Mark-lichman/lodelock)" } });
  if (res.status === 404) {
    return { leads: certified ? [{ source: "blab", title: "B Lab directory page is gone, so the certification may have ended", url, signals: ["b_corp"] }] : [], notes: [] };
  }
  // B Lab's bot filter can refuse automated requests. We do not disguise the client, so check by hand.
  if (!res.ok) return { leads: [], notes: [`B Lab returned HTTP ${res.status}, so check ${url} by hand`] };
  const page = readBLabPage(await res.text());
  if (!page.certifiedSince) {
    return { leads: [{ source: "blab", title: "B Lab page no longer shows a Certified Since date", url, signals: ["b_corp"] }], notes: [] };
  }
  if (!certified) {
    return { leads: [{ source: "blab", title: `B Lab lists the company as certified since ${page.certifiedSince}, but the registry does not`, url, signals: ["b_corp"] }], notes: [] };
  }
  return { leads: [], notes: [], page };
}
