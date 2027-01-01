import { DraftReplyInput, DraftReplyResponse, draftAssessedReply } from '@scopesentry/shared';
import { OllamaService, defaultOllamaService } from './ollama.service.js';

export class ReplyDraftingService {
  constructor(private ollamaService: OllamaService = defaultOllamaService) {}

  /**
   * Deterministic template generator guaranteed to never invent prices or deadlines.
   */
  public generateDeterministicReply(input: DraftReplyInput): DraftReplyResponse {
    return draftAssessedReply(input);
  }

  /**
   * Drafts an editable reply using the local LLM if available, falling back to deterministic template.
   */
  public async draftReply(input: DraftReplyInput, useModel = false): Promise<DraftReplyResponse> {
    void useModel;
    return this.generateDeterministicReply(input);
  }
}

export const defaultReplyDraftingService = new ReplyDraftingService();
