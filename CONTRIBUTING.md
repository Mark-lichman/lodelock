# Contributing to Lodelock

Thank you for helping. The registry is only as good as its sources, so most help is research.

## Ways to help

| Task | Start here |
|---|---|
| Fix a wrong claim | [docs/corrections.md](docs/corrections.md) |
| Answer an open question | Search the registry for `open_questions` and pick one |
| Add a company | The "Add a company" issue form, then a pull request |
| Add a WARN state | `SOURCES` in `scripts/update/warn.mjs` |
| Improve the pages | `web/`, then run `npm run serve` |

Issues labeled `good first issue` are small and have a clear source to read.

## Set up

You need Node 20 or later.

```sh
npm ci
npm test
npm run serve
```

Then open http://localhost:5190/?demo=sit to see the tool with a sample mission.

## Edit a company file

Each company is one YAML file in `registry/`. The [signal guide](docs/signals.md) explains each signal, its tags and its sources. To add a company, copy [registry/devoted-health.yaml](registry/devoted-health.yaml) to `registry/<company-id>.yaml`. The id is lowercase words joined by hyphens. Leave out the signals nobody has checked.

1. Read the source yourself, in full. Do not copy a claim from a summary you have not checked.
2. Add the source with `url`, `title`, `publisher`, `accessed` and `kind`. Add `quote` with the exact words when you can.
3. Set `status`:
   - `verified` only if you read a primary or company source that says it
   - `claimed` if only secondary sources say it
   - `unknown` if you looked and found nothing, with `searched` listing where you looked
4. Set `last_reviewed` to today.
5. Run `npm run validate`, `npm run build` and `npm test`.

## Pull requests

- Change one company, or one kind of fix, per pull request.
- Say which sources you read in the description.
- CI must pass. It checks every file against the schema and the source rules.
- A maintainer reviews within 7 days. Registry changes need one approval.

## Neutral words

Write what a source says, not what you think of it. "CMS fined the company $18,668 for overcharges in 2022" is right. "The company cheats members" is not.

## Licenses

Code you contribute is under [MIT](LICENSE). Registry data you contribute is under [CC BY 4.0](LICENSE-DATA).
