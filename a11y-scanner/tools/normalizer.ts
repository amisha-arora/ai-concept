import type { Result } from 'axe-core';

export interface NormalizedFinding {
  id: string;
  url: string;
  viewport: { width: number; height: number } | null;
  state: string;
  ruleId: string;
  severity: string;
  wcagTags: string[];
  selector: string;
  snippet: string;
  help: string;
  helpUrl: string;
  source: 'axe-core';
  confidence: 'high';
  screenshotPath: string;
}

function sanitizeSnippet(html: string): string {
  return html.replace(/value="[^"]*"/gi, 'value="[REDACTED]"');
}

export function normalizeFindings(
  violations: Result[],
  context: {
    url: string;
    viewport: { width: number; height: number } | null;
    state: string;
    screenshotPath: string;
  }
): NormalizedFinding[] {
  const findings: NormalizedFinding[] = [];

  for (const violation of violations) {
    const wcagTags = violation.tags.filter((tag) => tag.startsWith('wcag'));

    for (const node of violation.nodes) {
      const selector = node.target.join(', ');
      findings.push({
        id: `${violation.id}::${context.state}::${selector}`,
        url: context.url,
        viewport: context.viewport,
        state: context.state,
        ruleId: violation.id,
        severity: violation.impact ?? 'unknown',
        wcagTags,
        selector,
        snippet: sanitizeSnippet(node.html),
        help: violation.help,
        helpUrl: violation.helpUrl,
        source: 'axe-core',
        confidence: 'high',
        screenshotPath: context.screenshotPath,
      });
    }
  }

  return findings;
}
