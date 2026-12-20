import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CandidateAssistant from '../src/components/assistant/CandidateAssistant';
import { ApiError } from '../src/lib/api';
import { assistantApi } from '../src/lib/assistantApi';

vi.mock('../src/auth/AuthContext', () => ({
  useAuth: () => ({
    user: { _id: 'cand-1', role: 'USER', email: 'cand@talentpulse.vn' },
    accessToken: 'cand-token',
  }),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { resolvedLanguage: 'vi', language: 'vi' },
  }),
}));

describe('CandidateAssistant live quota refresh', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('refreshes and decrements remaining AI quota immediately after sending a chat message', async () => {
    let remaining = 10;
    const quotaSpy = vi
      .spyOn(assistantApi, 'quota')
      .mockImplementation(async () => ({
        usedToday: 10 - remaining,
        limit: 10,
        remaining,
        isUnlimited: false,
        timezone: 'Asia/Ho_Chi_Minh',
      }));

    vi.spyOn(assistantApi, 'currentConsent').mockResolvedValue({
      _id: 'consent-1',
      consentVersion: 'v1',
      policyHash: 'hash',
      status: 'GRANTED',
    });
    vi.spyOn(assistantApi, 'listCvOptions').mockResolvedValue([]);
    vi.spyOn(assistantApi, 'createSession').mockResolvedValue({
      _id: 'sess-1',
      mode: 'JOB_SEARCH',
    });
    vi.spyOn(assistantApi, 'sendMessage').mockImplementation(async () => {
      remaining = 9;
      return {
        userMessage: {
          _id: 'u-1',
          role: 'USER',
          status: 'COMPLETED',
          content: 'Tìm việc Backend',
          clientMessageId: 'c-1',
          blocks: null,
          citations: null,
          generationMetadata: null,
          createdAt: new Date().toISOString(),
        },
        assistantMessage: {
          _id: 'a-1',
          role: 'ASSISTANT',
          status: 'COMPLETED',
          content: 'Đây là gợi ý công việc Backend phù hợp.',
          clientMessageId: null,
          blocks: [{ type: 'TEXT', text: 'Đây là gợi ý công việc Backend phù hợp.' }],
          citations: [],
          generationMetadata: { source: 'llm', fallbackReason: null },
          createdAt: new Date().toISOString(),
        },
      };
    });

    render(
      <MemoryRouter>
        <CandidateAssistant />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Mở trợ lý/i }));

    await waitFor(() => {
      expect(screen.getByText(/10\/10 lượt còn lại/i)).toBeTruthy();
    });

    const countBeforeSend = quotaSpy.mock.calls.length;
    const input = screen.getByLabelText('Câu hỏi cho trợ lý');
    fireEvent.change(input, { target: { value: 'Tìm việc Backend' } });
    fireEvent.submit(input.closest('form')!);

    await waitFor(() => {
      expect(screen.getByText(/Đây là gợi ý công việc Backend phù hợp\./)).toBeTruthy();
      expect(screen.getByText(/9\/10 lượt còn lại/i)).toBeTruthy();
    });
    expect(quotaSpy.mock.calls.length).toBeGreaterThan(countBeforeSend);
  });

  it('shows clear quota exceeded error and updates remaining count to 0/10 on 429', async () => {
    let remaining = 1;
    vi.spyOn(assistantApi, 'quota').mockImplementation(async () => ({
      usedToday: 10 - remaining,
      limit: 10,
      remaining,
      isUnlimited: false,
      timezone: 'Asia/Ho_Chi_Minh',
    }));
    vi.spyOn(assistantApi, 'currentConsent').mockResolvedValue({
      _id: 'consent-1',
      consentVersion: 'v1',
      policyHash: 'hash',
      status: 'GRANTED',
    });
    vi.spyOn(assistantApi, 'listCvOptions').mockResolvedValue([]);
    vi.spyOn(assistantApi, 'createSession').mockResolvedValue({
      _id: 'sess-1',
      mode: 'JOB_SEARCH',
    });
    vi.spyOn(assistantApi, 'sendMessage').mockImplementation(async () => {
      remaining = 0;
      throw new ApiError('Daily AI quota exceeded', 429, 'AI_DAILY_QUOTA_EXCEEDED');
    });

    render(
      <MemoryRouter>
        <CandidateAssistant />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Mở trợ lý/i }));

    await waitFor(() => {
      expect(screen.getByText(/1\/10 lượt còn lại/i)).toBeTruthy();
    });

    const input = screen.getByLabelText('Câu hỏi cho trợ lý');
    fireEvent.change(input, { target: { value: 'Test quota' } });
    fireEvent.submit(input.closest('form')!);

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('hết hạn mức trợ lý AI hôm nay');
      expect(screen.getByText(/0\/10 lượt còn lại/i)).toBeTruthy();
    });
  });
});
