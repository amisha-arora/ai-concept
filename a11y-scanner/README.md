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
