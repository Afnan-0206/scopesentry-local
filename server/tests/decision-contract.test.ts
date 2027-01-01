import { describe, it, expect } from 'vitest';
import { assessScope, CompareRequestInputSchema, draftAssessedReply } from '@scopesentry/shared';

const make = (quote: string, request: string, excluded = false) => CompareRequestInputSchema.parse({
  projectId: 'synthetic', originalAgreementText: 'Agreement: Payment gateway integration is excluded.',
  approvedScope: { [excluded ? 'explicitExclusions' : 'deliverables']: [{ id: 's1', text: 'Payment gateway', verbatimQuote: quote, isVerified: true }] },
  newClientRequest: request,
});

describe('Shared conservative decision contract', () => {
  it('all modes produce matching status, summary, next step and reply with whitespace evidence', () => {
    const input = make('Payment gateway   integration is excluded.', 'Please add payment gateway integration.', true);
    const results = (['local','hosted','demo'] as const).map(mode => assessScope(input, mode));
    for (const result of results) {
      expect(result.primaryStatus).toBe('POTENTIAL SCOPE CHANGE');
      expect(result.supportingQuotations).toHaveLength(1);
      expect(result.shortSummary).toBe(results[0].shortSummary);
      expect(result.suggestedNextStep).toBe(results[0].suggestedNextStep);
      expect(result.draftReply).toBe(results[0].draftReply);
    }
  });

  it('rejects fabricated, unrelated or partial evidence and does not quote a fee', () => {
    for (const input of [
      make('Invented guaranteed delivery.', 'Please add payment gateway integration.'),
      make('Payment gateway integration is excluded.', 'Please add payment gateway integration and analytics.', true),
      make('Payment gateway integration is excluded.', 'Please add marketing dashboard.', true),
    ]) {
      const result = assessScope(input, 'local');
      expect(result.primaryStatus).toBe('NEEDS CLARIFICATION');
      expect(result.supportingQuotations).toHaveLength(0);
      expect(draftAssessedReply({ assessment: result }).draftReply).not.toMatch(/\$\d+|\d+ days/);
    }
  });

  it('conflicting approved clauses require clarification and ignore pricing fields', () => {
    const input = make('Payment gateway integration is excluded.', 'Please add payment gateway integration.', true);
    input.approvedScope.ambiguousOrConflictingClauses = ['Conflicting terms'];
    const result = assessScope(input, 'local');
    expect(result.primaryStatus).toBe('NEEDS CLARIFICATION');
    expect(draftAssessedReply({ assessment: result, proposedFee: '$400', proposedTimeline: '5 days' }).includesUserFee).toBe(false);
  });
});

it('a cropped inclusion quote cannot override a clear exclusion in source context', () => {
  const input = make('Payment gateway integration', 'Please add payment gateway integration.');
  expect(assessScope(input, 'local').primaryStatus).toBe('NEEDS CLARIFICATION');
});

it('hosted handler uses same validated contract and does not invent revision terms', async () => {
  const { onRequest } = await import('../../functions/api/[[route]].ts');
  const request = (path: string, data: unknown) => new Request('https://synthetic.invalid' + path, {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)
  });
  const input = make('Payment gateway integration is excluded.', 'Please add payment gateway integration.', true);
  const response = await onRequest({ request: request('/api/compare', input), params: {} });
  expect(response.status).toBe(200);
  const body = await response.json();
  const local = assessScope(input, 'local');
  expect(body.primaryStatus).toBe(local.primaryStatus);
  expect(body.draftReply).toBe(local.draftReply);
  const extraction = await onRequest({ request: request('/api/agreements/analyze', {
    projectName: 'Synthetic', originalAgreementText: 'This is a vague agreement.'
  }), params: {} });
  const extracted = await extraction.json();
  expect(extracted.extractedScope.revisionPolicy).toBeNull();
  expect(extracted.extractedScope.deliverables).toHaveLength(0);
});
