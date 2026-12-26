// Reads the first sheet of an .xlsx file into rows of strings. Enough for the state WARN files:
// shared strings, inline strings, numbers and Excel date serials. No formulas, no styles.
import { unzipSync, strFromU8 } from "fflate";

const decode = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, "&");
const col = (ref) => [...ref.replace(/\d+$/, "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

// sheet: the sheet name to read. Without it, the first sheet.
export function readXlsx(bytes, { sheet = null } = {}) {
  const files = unzipSync(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  const text = (name) => (files[name] ? strFromU8(files[name]) : "");
  const shared = [...text("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map((m) => decode([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join("")));
  let sheetName = Object.keys(files).filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/.test(f)).sort()[0];
  if (sheet) {
    const rid = [...text("xl/workbook.xml").matchAll(/<sheet [^>]*>/g)].map((m) => m[0])
      .find((t) => decode(/name="([^"]*)"/.exec(t)?.[1] ?? "") .trim() === sheet.trim())?.match(/r:id="([^"]+)"/)?.[1];
    const target = rid && [...text("xl/_rels/workbook.xml.rels").matchAll(/<Relationship [^>]*>/g)].map((m) => m[0])
      .find((t) => t.includes(`Id="${rid}"`))?.match(/Target="([^"]+)"/)?.[1];
    if (!target) throw new Error(`no sheet named ${sheet}`);
    sheetName = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
  }
  const rows = [];
  for (const r of text(sheetName).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const c of r[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /r="([A-Z]+\d+)"/.exec(c[1])?.[1];
      const type = /t="(\w+)"/.exec(c[1])?.[1];
      const v = /<v>([\s\S]*?)<\/v>/.exec(c[2] ?? "")?.[1];
      const inline = /<is>[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>/.exec(c[2] ?? "")?.[1];
      const value = type === "s" ? shared[Number(v)] : type === "inlineStr" ? decode(inline ?? "") : v != null ? decode(v) : "";
      if (ref) row[col(ref)] = String(value ?? "").trim();
    }
    rows.push(Array.from(row, (x) => x ?? ""));
  }
  return rows;
}

// An Excel date serial (days since 1899-12-30) or a date string, as YYYY-MM-DD.
export function xlsxDate(v) {
  if (/^\d+(\.\d+)?$/.test(v) && Number(v) > 20000 && Number(v) < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.round(Number(v)) * 86400000).toISOString().slice(0, 10);
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}
