// Business registries that confirm where a company is based. Lodelock's scripts read the open ones.
// The blocked ones refuse automated reads, so a person checks them by hand. See docs/corrections.md#check-a-headquarters.

// Registries the review scripts read with no person: each publishes its records as open data.
export const OPEN_REGISTRIES = [
  { name: "New York Department of State", url: "https://data.ny.gov/Economic-Development/Active-Corporations-Beginning-1800/n9v6-gdp6" },
  { name: "Colorado Secretary of State", url: "https://data.colorado.gov/Business/Business-Entities-in-Colorado/4ykn-tg5h" },
  { name: "Oregon Secretary of State", url: "https://data.oregon.gov/Business/Active-Businesses-ALL/tckn-sxa6" },
  { name: "Texas Comptroller", url: "https://data.texas.gov/dataset/Active-Franchise-Tax-Permit-Holders/9cir-efmm" },
];

// Registries that block automated reads. Many US tech companies incorporate in Delaware or work from California.
export const BLOCKED_REGISTRIES = [
  { state: "California", name: "California Secretary of State, bizfile Online", url: "https://bizfileonline.sos.ca.gov/search/business" },
  { state: "Delaware", name: "Delaware Division of Corporations, entity search", url: "https://icis.corp.delaware.gov/ecorp/entitysearch/namesearch.aspx" },
];

export const REPO = "https://github.com/Mark-lichman/lodelock";

// A link to the correction form, filled in for a company's headquarters.
export function countryCorrectionUrl(company) {
  const q = new URLSearchParams({
    template: "correction.yml",
    title: `Correction: ${company.name}, headquarters country`,
    company: company.id,
    wrong: `The country is unknown (XX). The company is based in: `,
    source: "A link to the registry record, and the state and address it shows.",
  });
  return `${REPO}/issues/new?${q}`;
}
