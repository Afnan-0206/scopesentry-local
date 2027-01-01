import type { CompareRequestInput, ScopeAssessment } from './schemas/comparison.schema.js';
import type { DraftReplyInput, DraftReplyResponse } from './schemas/reply.schema.js';
import type { ScopeItem } from './schemas/agreement.schema.js';

const normalize = (text: string) => text.replace(/\s+/g, ' ').trim();
const stopWords = new Set('a an the and or as with of for to in on from our your we you us can could please would do it is are be been this that these those will should want need send deliver configure add handle discussed directly request integration integrate setup included excluded agreement contract'.split(' '));
const tokens = (text: string) => new Set(normalize(text).toLowerCase().match(/[a-z0-9]+/g)?.filter(word => !stopWords.has(word)).map(word => word.length > 4 && word.endsWith('s') ? word.slice(0, -1) : word) || []);
const relevant = (request: Set<string>, clause: string) => {
  const words = tokens(clause);
  const common = [...request].filter(word => words.has(word));
  // A single overlapping word isn't a basis for a scope decision.
  return common.length >= 2 && common.length === request.size;
};

export function draftAssessedReply(input: DraftReplyInput): DraftReplyResponse {
  const { assessment, proposedFee, proposedTimeline, userCustomNote } = input;
  let response = 'Hi there,\n\nThanks for sharing your request.\n\n';
  const status = assessment.primaryStatus;
  if (status === 'INCLUDED') {
    response += 'This appears consistent with the cited agreed scope. I can confirm the details with you before proceeding.';
  } else if (status === 'POTENTIAL SCOPE CHANGE') {
    response += 'This may require a scope change based on the cited agreement clause. Let us review it before committing to additional work.';
  } else {
    response += 'Could you clarify the requirements and which agreement clause should apply before we decide whether this is included?';
  }
  const fee = status === 'POTENTIAL SCOPE CHANGE' ? proposedFee?.trim() : '';
  const timeline = status === 'POTENTIAL SCOPE CHANGE' ? proposedTimeline?.trim() : '';
  // The substantive request and custom note were entered by the user, not generated estimates.
  response += '\n\nRequest: ' + assessment.requestedChangesIdentified.join('; ');
  if (fee) response += '\nProposed fee: ' + fee;
  if (timeline) response += '\nProposed timeline: ' + timeline;
  if (userCustomNote?.trim()) response += '\n\n' + userCustomNote.trim();
  return { draftReply: response + '\n\nBest regards,', includesUserFee: Boolean(fee), includesUserTimeline: Boolean(timeline), warnings: [] };
}

/** Conservative deterministic review of approved clauses, not a legal determination. */
export function assessScope(input: CompareRequestInput, mode: 'local' | 'hosted' | 'demo'): ScopeAssessment {
  const words = tokens(input.newClientRequest);
  const source = normalize(input.originalAgreementText);
  const matches = (items: ScopeItem[]) => items.filter(item => {
    const quote = normalize(item.verbatimQuote);
    return item.isVerified && quote.length >= 8 && source.includes(quote) && relevant(words, quote);
  });
  const scope = input.approvedScope;
  const contradictorySource = input.originalAgreementText.split(/\n+|(?<=[.!?])\s+/).some(line =>
    relevant(words, line) && /\b(?:excluded|exclusions?|not included|out of scope|solely responsible)\b/i.test(line));
  const included = matches([...scope.deliverables, ...scope.explicitInclusions]).filter(item =>
    !/\b(?:excluded|exclusions?|not included|out of scope)\b/i.test(item.verbatimQuote));
  const excluded = matches(scope.explicitExclusions).filter(item =>
    /\b(?:excluded|exclusions?|not included|out of scope|solely responsible)\b/i.test(item.verbatimQuote));

  const conflicts = scope.ambiguousOrConflictingClauses.length > 0 || (included.length > 0 && (excluded.length > 0 || contradictorySource));
  // Scope references can be partial; whenever an ambiguous or contradictory clause exists, abstain.
  const primaryStatus = conflicts ? 'NEEDS CLARIFICATION' : excluded.length ? 'POTENTIAL SCOPE CHANGE' : included.length ? 'INCLUDED' : 'NEEDS CLARIFICATION';
  const assessment: ScopeAssessment = {
    id: `assess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    projectId: input.projectId,
    primaryStatus,
    shortSummary: primaryStatus === 'INCLUDED' ? 'The request appears consistent with a matching verified scope clause.'
      : primaryStatus === 'POTENTIAL SCOPE CHANGE' ? 'A matching verified exclusion suggests a potential scope change.'
      : 'The available evidence is missing, ambiguous, conflicting, or not sufficiently relevant to establish a decision.',
    requestedChangesIdentified: [input.newClientRequest],
    relevantOriginalScopeItems: [...included, ...excluded].map(item => item.verbatimQuote),
    supportingQuotations: [...included, ...excluded].map((item, i) => ({
      id: `evidence_${i + 1}`,
      quote: item.verbatimQuote,
      whyItMatters: 'Verified source clause with matching request terms; confirm meaning manually.',
      isVerified: true,
    })),
    missingOrAmbiguousInfo: primaryStatus === 'NEEDS CLARIFICATION' ? ['Confirm the intended scope and provide a relevant agreement clause.'] : [],
    suggestedNextStep: primaryStatus === 'INCLUDED' ? 'Confirm the details against the cited clause before proceeding.'
      : primaryStatus === 'POTENTIAL SCOPE CHANGE' ? 'Discuss the exclusion and agree any changes before starting work.'
      : 'Ask for clarification before confirming scope, fees, or timeline.',
    draftReply: '',
    evidenceValidationWarnings: [
      ...(primaryStatus === 'NEEDS CLARIFICATION' ? ['Insufficient or conflicting matching evidence.'] : []),
      ...(mode === 'demo' ? ['Demo data: not a live model judgment.'] : mode === 'hosted' ? ['Hosted deterministic assessment; no model inference.'] : []),
    ],
    evaluatedAt: new Date().toISOString(),
  };
  assessment.draftReply = draftAssessedReply({ assessment }).draftReply;
  return assessment;
}
