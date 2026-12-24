# Contributing

Thank you for helping. The registry is only as good as its sources.

## Add or update a company

1. Read [docs/signals.md](docs/signals.md).
2. Copy [registry/devoted-health.yaml](registry/devoted-health.yaml) to `registry/<company-id>.yaml`. The id is lowercase words joined by hyphens.
3. Fill in the signals you can source. Leave out the ones nobody has checked.
4. Run the checks:

   ```
   npm ci
   npm run validate
   npm test
   ```

5. Open a pull request. CI runs the same checks.

## Evidence rules

- Every claim cites a source with a URL, a title, a publisher, an access date and a kind.
- `verified` needs a primary or company source that you read in full.
- If you searched and found nothing, use `unknown` and list where you looked.
- Quote the exact supporting words when you can.
- Use neutral words. Report what a record says, never a judgment.

## Corrections

If a company file is wrong, open an issue with the signal, what it says and a source that shows the fix. Companies can request corrections the same way. We fix sourced errors fast.

## Licenses

By contributing you agree that your code is MIT licensed and your registry data is CC BY 4.0 licensed.
