[![StepSecurity Maintained Action](https://raw.githubusercontent.com/step-security/maintained-actions-assets/main/assets/maintained-action-banner.png)](https://docs.stepsecurity.io/actions/stepsecurity-maintained-actions)

# CalVer Release Versioner

Automatically derive date-stamped version numbers from your calendar and push them as tags or GitHub releases — no manual version bumping required. Follows the [Calendar Versioning](https://calver.org) specification.

---

## How it works

The action reads existing git tags, finds the highest build counter for today's date, increments it by one, and returns the result as a workflow output. Optionally it can push the tag and create a GitHub release in the same step.

---

## Tokens

Build the `dateFormat` string from any combination of the tokens below.

| Token | Meaning | Example |
|-------|---------|---------|
| `YYYY` | Full four-digit year | `2026` |
| `YY` | Short year (no leading zero) | `26` |
| `0Y` | Short year, zero-padded | `06` |
| `MM` | Month (no leading zero) | `1`–`12` |
| `0M` | Month, zero-padded | `01`–`12` |
| `WW` | ISO week number (no leading zero) | `1`–`53` |
| `0W` | ISO week number, zero-padded | `01`–`53` |
| `DD` | Day of month (no leading zero) | `1`–`31` |
| `0D` | Day of month, zero-padded | `01`–`31` |

The `format` string accepts two special placeholders:

- `%NOW%` — replaced with the date segment produced by `dateFormat`
- `%MICRO%` — replaced with an auto-incrementing integer that resets whenever the date segment changes

---

## Inputs

| Name | Required | Default | Description |
|------|----------|---------|-------------|
| `format` | No | `%NOW%-%MICRO%` | Full version template containing `%NOW%` and optionally `%MICRO%` |
| `dateFormat` | No | `YYYY.0M.0D` | Date segment format built from the tokens above |
| `tag` | No | `false` | Push a git tag for the generated version |
| `release` | No | — | GitHub release type: `latest` or `pre`. Leave empty to skip |
| `github-token` | No | — | Required when `tag: true` or `release` is set |

## Outputs

| Name | Description |
|------|-------------|
| `version` | The fully resolved version string, e.g. `2026.01.3` |

---

## Quickstart

```yaml
- name: Checkout
  uses: actions/checkout@v7
  with:
    fetch-depth: 0        # required — action reads all existing tags

- name: Generate version
  id: ver
  uses: step-security/calendar-version-action@v2

- name: Print version
  run: echo "${{ steps.ver.outputs.version }}"
```

---

## Format recipes

### Default  →  `2026.01.07-0`

```yaml
uses: step-security/calendar-version-action@v2
```

Default `dateFormat` is `YYYY.0M.0D`, default `format` is `%NOW%-%MICRO%`.

---

### Ubuntu-style  →  `26.01`

```yaml
uses: step-security/calendar-version-action@v2
with:
  dateFormat: YY.0M
  format: '%NOW%'
```

---

### ElementaryOS-style  →  `2026.1.0`

```yaml
uses: step-security/calendar-version-action@v2
with:
  dateFormat: YYYY.MM
  format: '%NOW%.%MICRO%'
```

---

### API versioning  →  `2026.1.0`

```yaml
uses: step-security/calendar-version-action@v2
with:
  dateFormat: YYYY
  format: '%NOW%.1.%MICRO%'
```

---

### Week-based  →  `2026.02.0`

```yaml
uses: step-security/calendar-version-action@v2
with:
  dateFormat: YYYY.0W
  format: '%NOW%.%MICRO%'
```

---

### Pre-release suffix  →  `2026.01.07-0-beta`

```yaml
uses: step-security/calendar-version-action@v2
with:
  format: '%NOW%-%MICRO%-beta'
```

---

## Full release workflow

```yaml
name: Release
on:
  push:
    branches: [main]

jobs:
  release:
    runs-on: ubuntu-latest
    permissions:
      contents: write

    steps:
      - name: Checkout
        uses: actions/checkout@v7
        with:
          fetch-depth: 0

      - name: Configure git identity
        run: |
          git config user.name  "github-actions[bot]"
          git config user.email "github-actions[bot]@users.noreply.github.com"

      - name: Generate version
        id: ver
        uses: step-security/calendar-version-action@v2
        with:
          dateFormat: YYYY.0M
          format: '%NOW%.%MICRO%'
          tag: true
          release: latest
          github-token: ${{ secrets.GITHUB_TOKEN }}

      - name: Summary
        run: echo "Released ${{ steps.ver.outputs.version }}"
```

---

## Notes

- `fetch-depth: 0` is required so the action can see all existing tags and compute the correct build counter.
- `%MICRO%` resets to `0` whenever the date segment changes (new day, week, or month depending on `dateFormat`).
- `%NOW%` and `%MICRO%` can appear anywhere in `format` and in any order.
- `contents: write` permission is required when `tag: true` or `release` is set.

---

## License

MIT
