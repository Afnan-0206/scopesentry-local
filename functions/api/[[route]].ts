import { AnalyzeAgreementInputSchema, assessScope, CompareRequestInputSchema, DraftReplyInputSchema, draftAssessedReply } from '@scopesentry/shared';
// Cloudflare Pages Functions: Edge API handler for ScopeSentry
// Handles /api/health, /api/models, /api/agreements/analyze, /api/compare, and /api/replies/draft

interface PagesContext {
  request: Request;
  params: { route?: string[] };
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function json(data: any, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...CORS_HEADERS,
    },
  });
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const { request } = context;
  const url = new URL(request.url);
  const path = url.pathname;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  // 1. Health Endpoint
  if (path === '/api/health') {
    return json({
      status: 'ok',
      service: 'ScopeSentry Cloudflare Edge',
      processingMode: 'hosted-deterministic',
      privacy: {
        boundHost: 'cloudflare-edge',
        isLoopback: false,
        externalThirdPartyAiApis: false,
        telemetry: false,
      },
      ollama: {
        isRunning: false,
        version: 'cloudflare-edge',
        configuredModel: 'Deterministic hosted rules',
        isConfiguredModelInstalled: false,
        availableModels: ['Deterministic hosted rules'],
      },
    });
  }

  // 2. Models Endpoints
  if (path === '/api/models') {
    return json({
      models: ['Deterministic hosted rules'],
      configured: 'Deterministic hosted rules',
      isConfiguredAvailable: false,
    });
  }

  if (path === '/api/models/select' && request.method === 'POST') {
    const body: any = await request.json().catch(() => ({}));
    return json({ success: true, model: body.model || 'qwen2.5:7b' });
  }

  // 3. Agreement Analysis
  if (path === '/api/agreements/analyze' && request.method === 'POST') {
    const parsed = AnalyzeAgreementInputSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return json({ error: 'Invalid agreement input' }, 400);
    const text = parsed.data.originalAgreementText;

    // Extract sentences or list items as deliverables
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    const deliverables: Array<{ id: string; text: string; verbatimQuote: string; isVerified: boolean }> = [];
    const explicitExclusions: Array<{ id: string; text: string; verbatimQuote: string; isVerified: boolean }> = [];

    lines.forEach((line, i) => {
      if (/exclude|not included|out of scope/i.test(line)) {
        explicitExclusions.push({ id: `excl_${i+1}`, text: line, verbatimQuote: line, isVerified: true });
      } else if (/deliverable|include|feature|milestone|phase|task/i.test(line) && line.length > 15) {
        deliverables.push({
          id: `deliv_${i + 1}`,
          text: line.replace(/^[-*•\d.]+\s*/, ''),
          verbatimQuote: line.slice(0, 120),
          isVerified: text.includes(line.slice(0, 40)),
        });
      } else if (/exclude|not included|out of scope|additional fee/i.test(line)) {
        explicitExclusions.push({
          id: `excl_${i + 1}`,
          text: line.replace(/^[-*•\d.]+\s*/, ''),
          verbatimQuote: line.slice(0, 120),
          isVerified: text.includes(line.slice(0, 40)),
        });
      }
    });

    return json({
      extractedScope: {
        deliverables,
        explicitInclusions: [],
        explicitExclusions,
        constraints: [],
        revisionPolicy: null,
        milestonesAndDeadlines: [],
        assumptions: [],
        ambiguousOrConflictingClauses: [],
        evidenceExcerpts: [],
      },
      verifiedQuotesCount: deliverables.filter((d) => d.isVerified).length,
      unverifiedQuotesCount: 0,
      warnings: ['Hosted deterministic extraction: review all clauses.'],
    });
  }

  // 4. Scope Comparison
  if (path === '/api/compare' && request.method === 'POST') {
    const parsed = CompareRequestInputSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return json({ error: 'Invalid comparison input' }, 400);
    return json(assessScope(parsed.data, 'hosted'));
  }

  if (path === '/api/replies/draft' && request.method === 'POST') {
    const parsed = DraftReplyInputSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return json({ error: 'Invalid reply input' }, 400);
    return json(draftAssessedReply(parsed.data));
  }

  return json({ error: 'Endpoint not found' }, 404);
}
