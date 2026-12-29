import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import { SYSTEM_PROMPT } from './prompts.js';
import { validateReviewOutput, type ReviewFinding } from './schema.js';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

async function generateWithRetry<T>(
  call: () => Promise<T>,
  retries = 3,
  delayMs = 2000
): Promise<T> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await call();
    } catch (err: any) {
      const is503 = err?.status === 503 || String(err).includes('503');
      if (!is503 || attempt === retries) throw err;
      console.warn(`503 busy (attempt ${attempt}/${retries}). Retrying in ${delayMs / 1000}s...`);
      await new Promise((r) => setTimeout(r, delayMs));
      delayMs *= 2;
    }
  }
  throw new Error('Exhausted retries');
}

interface VisionTarget {
  state: string;
  screenshotPath: string;
  allowedSelectors: string[];
}

const TARGETS: VisionTarget[] = [
  {
    state: 'home-default',
    screenshotPath: 'home-default.png',
    allowedSelectors: ['#menu-btn', 'img', '#open-modal'],
  },
  {
    state: 'home-menu-open',
    screenshotPath: 'home-menu-open.png',
    allowedSelectors: ['#menu-btn', 'a', 'img', '#open-modal'],
  },
  {
    state: 'checkout-default',
    screenshotPath: 'checkout-default.png',
    allowedSelectors: ['button', 'div', 'input'],
  },
];

async function inspectScreenshot(target: VisionTarget): Promise<ReviewFinding[]> {
  const shotEvidenceId = `shot-${path.basename(target.screenshotPath, '.png')}`;
  const allowedEvidenceIds = new Set([shotEvidenceId]);
  const allowedSelectors = new Set(target.allowedSelectors);

  const imgPath = path.join('evals', 'results', target.screenshotPath);
  if (!fs.existsSync(imgPath)) {
    console.warn(`Screenshot not found: ${imgPath}`);
    return [];
  }

  const imgBytes = fs.readFileSync(imgPath).toString('base64');

  const prompt = `
Inspect this rendered UI screenshot for accessibility questions that automated rule engines cannot resolve alone:
1. Does any image appear to lack a meaningful description in context?
2. Does any visible label or button text look unclear or ambiguous in context?
3. Is any important information or state conveyed by color alone?

TRUSTED EVIDENCE ID:
- ${shotEvidenceId} (rendered screenshot for state "${target.state}")

ALLOWED SELECTORS (you MUST only use selectors from this exact list):
${target.allowedSelectors.map((s) => `- ${s}`).join('\n')}

Return a JSON array of 0 to 3 review candidates. If nothing suspicious is visible, return [].
Each object MUST use these exact keys:
{
  "finding_id": "vision-${target.state}-001",
  "status": "review_candidate",
  "category": "alt-text-meaning | label-clarity | color-only-cue",
  "severity": "critical | serious | moderate | minor | unknown",
  "selector": "<exact selector from allowed list>",
  "evidence_ids": ["${shotEvidenceId}"],
  "user_impact": "...",
  "plain_language_explanation": "...",
  "recommended_fix": "...",
  "verification": "..."
}
`.trim();

  const response = await generateWithRetry(() =>
    ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      config: {
        systemInstruction: SYSTEM_PROMPT,
        responseMimeType: 'application/json',
      },
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            { inlineData: { mimeType: 'image/png', data: imgBytes } },
          ],
        },
      ],
    })
  );

  const text = response.text ?? '[]';
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    console.warn(`Invalid JSON for ${target.state}`);
    return [];
  }

  if (!Array.isArray(parsed)) {
    console.warn(`Expected JSON array for ${target.state}`);
    return [];
  }

  const validated: ReviewFinding[] = [];
  for (const item of parsed) {
    const check = validateReviewOutput(item, allowedEvidenceIds, allowedSelectors);
    if (!check.valid) {
      console.warn(`Rejected candidate on ${target.state}: ${check.reason}`);
      continue;
    }
    validated.push(check.data!);
  }

  return validated;
}

async function main() {
  const allCandidates: ReviewFinding[] = [];

  for (const target of TARGETS) {
    console.log(`Inspecting screenshot: ${target.state}`);
    const candidates = await inspectScreenshot(target);
    allCandidates.push(...candidates);
  }

  const outputPath = path.join('evals', 'results', 'vision-candidates.json');
  fs.writeFileSync(outputPath, JSON.stringify(allCandidates, null, 2));
  console.log(`Saved ${allCandidates.length} validated vision candidates to ${outputPath}`);
}

main().catch(console.error);
