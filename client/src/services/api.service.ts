import {
  assessScope,
  draftAssessedReply,
  AnalyzeAgreementInput,
  AnalyzeAgreementResponse,
  CompareRequestInput,
  ScopeAssessment,
  DraftReplyInput,
  DraftReplyResponse
} from '@scopesentry/shared';

export interface BackendHealth {
  status: string;
  service: string;
  processingMode?: 'hosted-deterministic';
  privacy: {
    boundHost: string;
    isLoopback: boolean;
    externalThirdPartyAiApis: boolean;
    telemetry: boolean;
  };
  ollama: {
    isRunning: boolean;
    version?: string;
    configuredModel: string;
    isConfiguredModelInstalled: boolean;
    availableModels: string[];
    error?: string;
  };
}

import { StorageService } from './storage.service.js';

export class ApiService {
  public static getBaseUrl(): string {
    const custom = StorageService.getCustomApiUrl();
    if (custom) return custom;
    const envUrl = (import.meta as any).env?.VITE_API_URL;
    if (envUrl) return String(envUrl).replace(/\/+$/, '');
    return '';
  }

  private static authorizeTransmission(): void {
    const endpoint = new URL(this.getBaseUrl() || window.location.origin, window.location.origin);
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
    if (!loopback && !window.confirm(`Send this agreement or assessment to ${endpoint.origin} for processing? Do not proceed with confidential material unless authorized. Cancel to keep the data in this browser.`)) {
      throw new Error('Cancelled. No agreement or assessment was transmitted.');
    }
  }

  public static async getHealth(): Promise<BackendHealth> {
    const res = await fetch(`${this.getBaseUrl()}/api/health`);
    if (!res.ok) {
      throw new Error(`Backend health check failed with status ${res.status}`);
    }
    return res.json();
  }

  public static async getModels(): Promise<{ models: string[]; configured: string; isConfiguredAvailable: boolean }> {
    const res = await fetch(`${this.getBaseUrl()}/api/models`);
    if (!res.ok) {
      throw new Error(`Failed to fetch models from local backend`);
    }
    return res.json();
  }

  public static async analyzeAgreement(
    input: AnalyzeAgreementInput,
    isDemoMode: boolean
  ): Promise<AnalyzeAgreementResponse> {
    if (isDemoMode) {
      return {
        extractedScope: {
          deliverables: [], explicitInclusions: [], explicitExclusions: [], constraints: [],
          revisionPolicy: null, milestonesAndDeadlines: [], assumptions: [],
          ambiguousOrConflictingClauses: [], evidenceExcerpts: []
        },
        verifiedQuotesCount: 0, unverifiedQuotesCount: 0, warnings: ['Demo extraction: manually enter and verify clauses.']
      };
    }
    this.authorizeTransmission();

    const res = await fetch(`${this.getBaseUrl()}/api/agreements/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      throw new Error(errorData.error || `Agreement analysis failed (HTTP ${res.status})`);
    }

    return res.json();
  }

  public static async compareRequest(
    input: CompareRequestInput,
    isDemoMode: boolean
  ): Promise<ScopeAssessment> {
    if (isDemoMode) {
      return assessScope(input, 'demo');
    }
    this.authorizeTransmission();

    const res = await fetch(`${this.getBaseUrl()}/api/compare`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      throw new Error(errorData.error || `Scope comparison failed (HTTP ${res.status})`);
    }

    return res.json();
  }

  public static async draftReply(
    input: DraftReplyInput,
    isDemoMode: boolean
  ): Promise<DraftReplyResponse> {
    if (isDemoMode) {
      return draftAssessedReply(input);
    }
    this.authorizeTransmission();

    const res = await fetch(`${this.getBaseUrl()}/api/replies/draft`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      throw new Error(errorData.error || `Reply generation failed (HTTP ${res.status})`);
    }

    return res.json();
  }
}
