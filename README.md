# Lodelock

Find your guide star, then find companies built to keep theirs.

Lodelock helps technical job seekers find companies whose legal and ownership structure protects their mission. It favors companies that avoid layoffs and serve customers and staff ahead of short-term market pressure. Every claim about a company cites a public source.

Lodelock has three steps:

1. **Mission:** name the work you want and the kind of company you want to do it at.
2. **Match:** compare your mission with the governance signals of real companies, with the evidence for each signal.
3. **Strategy:** draft a 90-day plan to build the right skills and get noticed.

The idea draws on Eric Ries's book *Incorruptible*. Lodelock also runs at jointlc.org/lodelock/ as a tool of [The Learning Collective](https://jointlc.org).

## Use it

- **Online:** [jointlc.org/lodelock/](https://jointlc.org/lodelock/), in The Learning Collective's look, with AI plan drafts.
- **On your machine:** `npm ci`, then `npm run serve`, then open http://localhost:5190/. Add `?demo=sit` for a sample mission.

Your answers stay in your browser. Only the optional AI plan draft sends anything, and Lodelock stores none of it.

## How it works

| Part | Docs |
|---|---|
| The registry: 30 companies, every claim cited | [signals.md](docs/signals.md), [seed-list.md](docs/seed-list.md) |
| The mission file | [mission-file.md](docs/mission-file.md) |
| The match and its score | [match.md](docs/match.md) |
| The weekly evidence update | [automation.md](docs/automation.md) |
| The 90-day plan and the Worker | [strategy.md](docs/strategy.md) |

The full plan is in [docs/plan.md](docs/plan.md). Changes are in [CHANGELOG.md](CHANGELOG.md).

## Found a mistake?

Open a "Correct a claim" issue. [docs/corrections.md](docs/corrections.md) explains what happens next, and companies can use it too.

## Help out

Read [CONTRIBUTING.md](CONTRIBUTING.md). Issues labeled `good first issue` are small and come with a source to read.

## Licenses

- Code: [MIT](LICENSE)
- Registry data: [CC BY 4.0](LICENSE-DATA)
