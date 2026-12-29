import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'fs';
import { normalizeFindings } from '../tools/normalizer.js';

test('checkout accessibility', async ({ page }) => {
  await page.goto('http://localhost:3000/checkout');

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();

  const screenshotPath = 'checkout.png';
  await page.screenshot({ path: screenshotPath });

  const normalized = normalizeFindings(results.violations, {
    url: page.url(),
    viewport: page.viewportSize(),
    state: 'default',
    screenshotPath,
  });

  // Save both raw and normalized outputs
  fs.writeFileSync('scan-results.json', JSON.stringify(results, null, 2));
  fs.writeFileSync('normalized-findings.json', JSON.stringify(normalized, null, 2));
  console.log(JSON.stringify(normalized, null, 2));

  expect(results.violations).toEqual([]);
});
