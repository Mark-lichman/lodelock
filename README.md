# Lodelock

Find your guide star, then find companies built to keep theirs.

Lodelock helps technical job seekers find companies whose legal and ownership structure protects their mission. It favors companies that avoid layoffs and serve customers and staff ahead of short-term market pressure. Every claim about a company cites a public source.

Lodelock has five steps:

1. **Profile:** paste your resume and say what you want: titles, kind of work, places, pay floor and how long you can search.
2. **Mission:** name the work you want and the kind of company you want to do it at.
3. **Fit:** compare your mission with the governance signals of real companies, with the evidence for each signal, and see which of them hire people like you.
4. **Plan:** pick one company and get a plan aimed at one role there: what to research, and dated steps to get noticed before a job opens.
5. **Track:** mark steps done, push them, and add them to your calendar.

The idea draws on Eric Ries's book *Incorruptible*. Lodelock also runs at jointlc.org/lodelock/ as a tool of [The Learning Collective](https://jointlc.org).

## Use it

- **Online:** [jointlc.org/lodelock/](https://jointlc.org/lodelock/), for members of The Learning Collective (free, with an email).
- **On your machine:** `npm ci`, then `npm run serve`, then open http://localhost:5190/. Add `?demo=sit` for a sample mission.
- **Your own copy:** fork this repository. The code is MIT and the data is CC BY 4.0. Every copy adds to [one shared registry](CONTRIBUTING.md#one-registry) with `npm run contribute`.

### What is free

| Step | Cost to you |
|---|---|
| Profile, mission, match, keyword check, tracker | Free, runs in your browser |
| Registry and its free checks (B Corp, benefit corporation, state layoff notices) | Free |
| AI steps: resume read, plan draft, company enrichment | Each has a free version. The AI version needs one of the three ways below. |

### Three ways to use the AI steps

| Way | Cost to you | Email needed | Status |
|---|---|---|---|
| Run it yourself: clone this repository and add `ANTHROPIC_API_KEY` to `.dev.vars`, or run `npm run serve` and add your key in the page | Your own Anthropic bill, about $1.57 for a typical search | No | Works today |
| Your own key on jointlc.org: the key stays in your browser and goes only to Anthropic | Your own Anthropic bill, about $1.57 for a typical search | Yes | Works today for the resume read and the plan draft |
| Search pass on jointlc.org | $5.46 for 90 days, about 3 full searches | Yes | Works today ([docs/search-pass.md](docs/search-pass.md)) |

[docs/plan-open-access.md](docs/plan-open-access.md) has the plan and the costs. [docs/design/open-access.md](docs/design/open-access.md) has the screens.

Your resume, profile, mission and plans stay in your browser. Two optional AI steps send text to Claude: the resume read (without your name and contact lines) and the plan draft. Each asks first, and Lodelock stores none of it.

## Where the data comes from

Lodelock compares public facts about companies with private facts about you. The public facts go in one shared registry. Your facts stay in your browser.

```mermaid
flowchart LR
  subgraph public["Public sources"]
    own["Company websites"]
    records["Public records:<br/>SEC, WARN notices, B Lab,<br/>state registries"]
    boards["Job boards"]
    people["Anyone, with a link<br/>and an exact quote"]
  end
  db[("Shared registry<br/>every claim cited")]
  subgraph browser["Your browser"]
    you["Your resume, mission<br/>and plans"]
    pages["Match, plan, track"]
  end
  own --> db
  records --> db
  boards --> db
  people --> db
  db --> pages
  you --> pages
```

[docs/data-sources.md](docs/data-sources.md) lists every source, how Lodelock reads it, and how a web page becomes a verified claim.

## How it works

| Part | Docs |
|---|---|
| Every data source, with diagrams | [data-sources.md](docs/data-sources.md) |
| The registry: every claim cited | [signals.md](docs/signals.md), [seed-list.md](docs/seed-list.md) |
| How evidence grows, from the scout to a review | [evidence.md](docs/evidence.md) |
| Next: AI evidence checks, human review and role alerts (approved design, not built) | [design/evidence-checks.md](docs/design/evidence-checks.md) |
| The public database and its API | [database.md](docs/database.md) |
| Your profile | [profile.md](docs/profile.md) |
| The mission file | [mission-file.md](docs/mission-file.md) |
| The match and its score | [match.md](docs/match.md) |
| Hiring fit, search length and the keyword check | [fit.md](docs/fit.md) |
| The plan and the Worker | [strategy.md](docs/strategy.md) |
| The tracker | [tracker.md](docs/tracker.md) |
| The weekly evidence update | [automation.md](docs/automation.md) |
| Going live | [launch.md](docs/launch.md) |

The plans are in [docs/plan.md](docs/plan.md) (0.1) and [docs/plan-job-search.md](docs/plan-job-search.md) (0.2). Changes are in [CHANGELOG.md](CHANGELOG.md).

## Found a mistake?

Open a "Correct a claim" issue. [docs/corrections.md](docs/corrections.md) explains what happens next, and companies can use it too.

## Help out

Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md). Report a security problem as [SECURITY.md](SECURITY.md) says. Issues labeled `good first issue` are small and come with a source to read.

## Licenses

- Code: [MIT](LICENSE)
- Registry data: [CC BY 4.0](LICENSE-DATA)
