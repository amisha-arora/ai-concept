import { test, expect, Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeFindings, type NormalizedFinding } from '../tools/normalizer.js';

const RESULTS_DIR = path.resolve('evals', 'results');

async function scanState(page: Page, state: string, screenshotFile: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();

  const screenshotFullPath = path.join(RESULTS_DIR, screenshotFile);
  await page.screenshot({ path: screenshotFullPath });

  const findings = normalizeFindings(results.violations, {
    url: page.url(),
    viewport: page.viewportSize(),
    state,
    screenshotPath: screenshotFile, // keep filename only so dashboard/reviewers resolve it from evals/results/
  });

  return { findings, incomplete: results.incomplete };
}

test('full site accessibility scan', async ({ page }) => {
  fs.mkdirSync(RESULTS_DIR, { recursive: true });

  const allFindings: NormalizedFinding[] = [];
  const allIncomplete: unknown[] = [];

  // 1. Homepage (default)
  await page.goto('http://localhost:3000/');
  let res = await scanState(page, 'home-default', 'home-default.png');
  allFindings.push(...res.findings);
  allIncomplete.push({ state: 'home-default', items: res.incomplete });

  // 2. Homepage (menu open)
  await page.click('#menu-btn');
  res = await scanState(page, 'home-menu-open', 'home-menu-open.png');
  allFindings.push(...res.findings);
  allIncomplete.push({ state: 'home-menu-open', items: res.incomplete });

  // 3. Homepage (modal open)
  await page.click('#open-modal');
  res = await scanState(page, 'home-modal-open', 'home-modal-open.png');
  allFindings.push(...res.findings);
  allIncomplete.push({ state: 'home-modal-open', items: res.incomplete });

  // 4. Checkout page
  await page.goto('http://localhost:3000/checkout');
  res = await scanState(page, 'checkout-default', 'checkout-default.png');
  allFindings.push(...res.findings);
  allIncomplete.push({ state: 'checkout-default', items: res.incomplete });

  // Save directly to evals/results/
  fs.writeFileSync(
    path.join(RESULTS_DIR, 'normalized-findings.json'),
    JSON.stringify(allFindings, null, 2)
  );
  fs.writeFileSync(
    path.join(RESULTS_DIR, 'incomplete-review.json'),
    JSON.stringify(allIncomplete, null, 2)
  );

  console.log(`Violations: ${allFindings.length}, Incomplete (manual review): ${allIncomplete.length}`);
  expect(allFindings).toEqual([]);
});
