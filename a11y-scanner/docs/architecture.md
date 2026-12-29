# Architecture

This project combines deterministic accessibility scanning with multimodal AI review and a human-in-the-loop reviewer workflow.

## Data Flow

```text
fixtures/demo-site (broken / fixed)
        │
        ▼
tests/site-scan.spec.ts (Playwright + @axe-core/playwright)
        │  saves screenshots + normalized-findings.json + incomplete-review.json
        ▼
evals/results/
        ├──► investigator/review.ts (Gemini 3.5 Flash-Lite + Zod guardrails)
        │         └──► evals/results/ai-review.json (confirmed_rule_violation)
        │
        ├──► investigator/vision-review.ts (Gemini 3.5 Flash-Lite + selector whitelist)
        │         └──► evals/results/vision-candidates.json (review_candidate)
        │
        └──► app/server.ts + app/index.html (http://localhost:4000)
                  └──► evals/results/human-decisions.json (human_decision)
