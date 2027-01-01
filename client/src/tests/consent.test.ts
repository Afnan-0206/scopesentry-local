import { it, expect, vi } from 'vitest';
import { ApiService } from '../services/api.service.js';
import { StorageService } from '../services/storage.service.js';
import { AnalyzeAgreementInputSchema } from '@scopesentry/shared';

it('asks before transmitting to a remote endpoint and cancels without fetch', async () => {
  StorageService.setCustomApiUrl('https://synthetic.invalid');
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const network = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) });
  vi.stubGlobal('fetch', network);
  try {
    const input = AnalyzeAgreementInputSchema.parse({ projectName: 'Synthetic', originalAgreementText: 'A synthetic agreement for testing.' });
    await expect(ApiService.analyzeAgreement(input, false)).rejects.toThrow('No agreement or assessment was transmitted');
    expect(network).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    await ApiService.analyzeAgreement(input, false);
    expect(network).toHaveBeenCalledTimes(1);
    expect(network.mock.calls[0][0]).toBe('https://synthetic.invalid/api/agreements/analyze');
    await ApiService.analyzeAgreement(input, true);
    expect(network).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
    confirm.mockRestore();
    StorageService.setCustomApiUrl('');
  }
});
