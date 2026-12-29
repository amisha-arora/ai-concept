import { z } from 'zod';

export const ReviewFindingSchema = z.object({
  finding_id: z.string(),
  status: z.enum([
    'confirmed_rule_violation',
    'review_candidate',
    'needs_manual_check',
  ]),
  category: z.string(),
  severity: z.enum(['critical', 'serious', 'moderate', 'minor', 'unknown']),
  selector: z.string(),
  evidence_ids: z.array(z.string()).min(1),
  user_impact: z.string(),
  plain_language_explanation: z.string(),
  recommended_fix: z.string(),
  verification: z.string(),
});

export type ReviewFinding = z.infer<typeof ReviewFindingSchema>;

export interface ValidationResult {
  valid: boolean;
  reason?: string;
  data?: ReviewFinding;
}

/**
 * Server-side guardrail: validates schema, evidence IDs, and selector
 * against the actual deterministic scan evidence.
 */
export function validateReviewOutput(
  raw: unknown,
  allowedEvidenceIds: Set<string>,
  allowedSelectors: Set<string>
): ValidationResult {
  const parsed = ReviewFindingSchema.safeParse(raw);
  if (!parsed.success) {
    return { valid: false, reason: `Schema mismatch: ${parsed.error.message}` };
  }

  const data = parsed.data;

  // Reject hallucinated evidence IDs
  const invalidIds = data.evidence_ids.filter((id) => !allowedEvidenceIds.has(id));
  if (invalidIds.length > 0) {
    return {
      valid: false,
      reason: `Rejected unknown evidence_ids: ${invalidIds.join(', ')}`,
    };
  }

  // Reject selectors not present in the page evidence
  if (!allowedSelectors.has(data.selector)) {
    return {
      valid: false,
      reason: `Rejected selector not in page evidence: ${data.selector}`,
    };
  }

  return { valid: true, data };
}
