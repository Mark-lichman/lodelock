// A small D1 stand-in on node:sqlite, so the store and the API run in tests the same way they run in the Worker.
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";

const migrations = new URL("../../worker/db/migrations/", import.meta.url);

export function makeD1() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys = ON");
  for (const f of readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort()) raw.exec(readFileSync(new URL(f, migrations), "utf8"));
  const prepare = (sql) => {
    const make = (args) => ({
      bind: (...a) => make(a.map((v) => (v === undefined ? null : v))),
      all: async () => ({ results: raw.prepare(sql).all(...args).map((r) => ({ ...r })) }),
      first: async () => { const r = raw.prepare(sql).get(...args); return r ? { ...r } : null; },
      run: async () => raw.prepare(sql).run(...args),
      _sql: sql, _args: args,
    });
    return make([]);
  };
  return {
    raw,
    prepare,
    async batch(stmts) {
      raw.exec("BEGIN");
      try {
        for (const s of stmts) raw.prepare(s._sql).run(...s._args);
        raw.exec("COMMIT");
      } catch (e) {
        raw.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
