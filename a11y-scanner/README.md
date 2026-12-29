# a11y-scanner

Automated end-to-end web accessibility auditing pipeline built with **Playwright**, **@axe-core/playwright**, **TypeScript**, **Zod**, and **Google Gemini** (`gemini-3.5-flash-lite`).

## Features

- **Deterministic Scanning:** Audits multiple UI states against WCAG 2.0/2.1/2.2 A/AA rules, saving normalized JSON findings and rendered screenshots to `evals/results/`.
- **Multimodal AI Reviewer:** Explains confirmed `axe-core` violations (`ai-review.json`) and flags vision-only review candidates (`vision-candidates.json`) such as alt-text meaning, label clarity, and color-only cues.
- **Server-Side Guardrails:** Validates every AI response against a strict Zod schema, whitelisted `evidence_ids`, and page-verified selectors (`tests/guardrail.test.ts`).
- **Reviewer Dashboard:** Local web UI at `http://localhost:4000` with separated Scanner Severity, AI Priority, and Human Decision badges, linked evidence screenshots, and an async scan runner.
- **CI Integration:** GitHub Actions workflow (`.github/workflows/a11y.yml`) runs deterministic scans on pull requests and publishes `a11y-evidence` artifacts.

## Setup

```bash
npm install
```

Create a local `.env` file (ignored by Git):

```env
GEMINI_API_KEY=your_gemini_api_key_here
```

## Usage

1. **Run the accessibility scanner** (outputs to `evals/results/`):
   ```bash
   npx playwright test tests/site-scan.spec.ts --project=chromium
   ```

2. **Generate AI explanations for rule violations:**
   ```bash
   npx tsx investigator/review.ts
   ```

3. **Generate vision-only review candidates:**
   ```bash
   npx tsx investigator/vision-review.ts
   ```

4. **Run the guardrail validation test:**
   ```bash
   npx tsx tests/guardrail.test.ts
   ```

5. **Start the reviewer dashboard:**
   ```bash
   npx tsx app/server.ts
   ```
   Open `http://localhost:4000` in your browser.

## Project Structure

- `app/` — Local HTTP API and reviewer dashboard (`server.ts`, `index.html`)
- `investigator/` — Prompts, Zod schema/guardrails, and Gemini reviewers (`prompts.ts`, `schema.ts`, `review.ts`, `vision-review.ts`)
- `tests/` — Playwright site scanner (`site-scan.spec.ts`) and guardrail unit test (`guardrail.test.ts`)
- `tools/` — Findings normalizer (`normalizer.ts`)
- `fixtures/demo-site/` — `broken` and `fixed` test sites
- `evals/results/` — Generated JSON reports, screenshots, and saved human decisions
- `.github/workflows/a11y.yml` — CI workflow

## Milestone 4 — Evaluation Results

### Dataset
30 labeled HTML fixtures (`evals/ground-truth.json`), split into **15 `tuning`** and **15 `held-out`** pages:
- 5 accessible controls per split (negative cases)
- 7 broken controls per split (deterministic `axe-core` failures)
- 3 tricky context-dependent cases per split (weak/filename `alt`, ambiguous link text, clickable `<div>`, color-only cues)

### Rule-Only vs. Text-Only vs. Multimodal (`gemini-3.5-flash-lite`)

| Split | Mode | Broken Caught | Tricky Caught | Accessible FP | Evidence Accuracy | Avg Runtime/Page | Total Tokens (in / out) | Est. Cost/Page* |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `tuning` | Rule-only (`axe-core`) | 7 / 7 | 0 / 3 | 0 / 5 | 7 / 7 (100.0%) | 267 ms | — | $0.000000 |
| `tuning` | Text-only (HTML) | 7 / 7 | 3 / 3 | 0 / 5 | 10 / 10 (100.0%) | 5,615 ms | 4,352 / 741 | $0.000211 |
| `tuning` | Multimodal (HTML + PNG) | 7 / 7 | 3 / 3 | 0 / 5 | — | 3,740 ms | 20,852 / 678 | $0.000530 |
| `held-out` | Rule-only (`axe-core`) | 6 / 7 | 0 / 3 | 0 / 5 | 6 / 6 (100.0%) | 336 ms | — | $0.000000 |
| `held-out` | Text-only (HTML) | 7 / 7 | 3 / 3 | 0 / 5 | — | 3,553 ms | 4,380 / 890 | $0.000236 |
| `held-out` | Multimodal (HTML + PNG) | 7 / 7 | 3 / 3 | 0 / 5 | — | 3,868 ms | 20,880 / 813 | $0.000553 |

*\*Cost estimates are modeled from the configured `gemini-3.5-flash-lite` token rates ($0.30/1M input, $2.50/1M output).*

### Remediation Verification
Local fixes applied in `evals/fixed/` (`tools/eval-remediation.ts`) cleared all `axe-core` violations with verified target selectors:
- `t06-broken-button-name` (`aria-label="Open menu"`): 0 violations, `targetExists=true`
- `t08-broken-input-label` (explicit `<label for="full-name">`): 0 violations, `targetExists=true`
- `t10-broken-contrast` (`#374151` on `#ffffff`): 0 violations, `targetExists=true`
- `t15-tricky-fake-button` (semantic `<button type="button">`): 0 violations, `targetExists=true`

### Key Takeaways
- **Rule-only (`axe-core`)** is ~10–15× faster and free, making it ideal as a first pass for deterministic violations, though it missed `h11-broken-label-input` (placeholder-only input) and all 6 context-dependent `tricky` fixtures.
- **Text-only Gemini** caught every broken and tricky case on both `tuning` and `held-out` with **0 / 5** accessible false positives and **10 / 10 (100.0%)** selector resolution on the verified `tuning` run.
- **Multimodal (vision)** used ~4.8× more input tokens and cost ~2.3× more per page on `held-out` (`$0.000553` vs. `$0.000236`) without beating `text-only` on these minimal HTML fixtures; screenshots are most likely to add real value on complex production layouts where visual styling or rendering diverges from the raw DOM.
- This pipeline is designed as an **evidence-grounded audit assistant**, not an automated accessibility certification tool.
