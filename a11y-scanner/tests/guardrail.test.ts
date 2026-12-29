import assert from 'node:assert/strict';
import { validateReviewOutput } from '../investigator/schema.js';

const allowedEvidenceIds = new Set(['axe-button-name', 'shot-checkout-default']);
const allowedSelectors = new Set(['button', '#email']);

const baseFinding = {
  finding_id: 'test-001',
  status: 'confirmed_rule_violation',
  category: 'form-label',
  severity: 'serious',
  selector: '#email',
  evidence_ids: ['axe-button-name', 'shot-checkout-default'],
  user_impact: 'Screen-reader users cannot identify this field.',
  plain_language_explanation: 'The input has no accessible label.',
  recommended_fix: 'Add a <label> linked with for="email".',
  verification: 'Verify the accessible name and re-run axe.',
};

// 1. Valid output should pass
const validResult = validateReviewOutput(baseFinding, allowedEvidenceIds, allowedSelectors);
assert.equal(validResult.valid, true, 'Expected valid finding to pass');
console.log('PASS: Valid finding accepted');

// 2. Hallucinated evidence ID should be rejected
const badEvidence = validateReviewOutput(
  { ...baseFinding, evidence_ids: ['axe-button-name', 'fake-shot-999'] },
  allowedEvidenceIds,
  allowedSelectors
);
assert.equal(badEvidence.valid, false, 'Expected unknown evidence_id to be rejected');
console.log(`PASS: Fake evidence ID rejected -> ${badEvidence.reason}`);

// 3. Invented selector not in page evidence should be rejected
const badSelector = validateReviewOutput(
  { ...baseFinding, selector: '#non-existent-btn' },
  allowedEvidenceIds,
  allowedSelectors
);
assert.equal(badSelector.valid, false, 'Expected unknown selector to be rejected');
console.log(`PASS: Fake selector rejected -> ${badSelector.reason}`);

// 4. Schema mismatch (invalid severity) should be rejected
const badSchema = validateReviewOutput(
  { ...baseFinding, severity: 'catastrophic' },
  allowedEvidenceIds,
  allowedSelectors
);
assert.equal(badSchema.valid, false, 'Expected invalid schema to be rejected');
console.log(`PASS: Invalid schema rejected -> ${badSchema.reason}`);

console.log('\nAll guardrail tests passed!');
