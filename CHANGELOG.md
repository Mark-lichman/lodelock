# Changelog

## Unreleased

- **Public database:** company records in Cloudflare D1, a public read API, a write API with hashed keys, an append-only change log, seed SQL from YAML or a dump, and a nightly job that copies the database back to git and publishes a release. See docs/database.md.

## 0.1.0 (first release)

- **Registry:** 30 companies with cited governance signals, a schema, a signal guide and a validator.
- **Mission:** reads the jointlc.org/sit/ map, asks ten governance values questions and exports a mission file.
- **Match:** ranks every company against the mission and shows the evidence behind each signal.
- **Evidence update:** a weekly job checks SEC EDGAR, B Lab and Texas WARN notices, marks stale signals and opens a pull request.
- **Strategy:** a 90-day plan per company, from a template or drafted with Claude through the Worker.
- **Launch:** a correction process, issue forms, a pull request checklist and a theme hook for host sites.
