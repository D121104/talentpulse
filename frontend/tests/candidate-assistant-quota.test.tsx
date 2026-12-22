import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CandidateAssistant from '../src/components/assistant/CandidateAssistant';
import { ApiError } from '../src/lib/api';
import { assistantApi, type AssistantMessage } from '../src/lib/assistantApi';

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
          blocks: [{ type: 'MATCH_RESULT', data: { assessment: {
            version: 'requirement-evidence-v1', criteria: [],
            required: { met: 2, not_met: 1, unknown: 1, total: 4 },
            preferred: { met: 0, not_met: 0, unknown: 0, total: 0 },
            required_score: 0.5, extraction_degraded: false,
          } } }],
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
      expect(screen.getByText('CV đã chứng minh 2/4 yêu cầu bắt buộc')).toBeTruthy();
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

describe('CandidateAssistant error feedback and retry', () => {
  const completed: AssistantMessage = {
    _id: 'answer', role: 'ASSISTANT', status: 'COMPLETED', content: 'Câu trả lời mới',
    clientMessageId: null, blocks: null, citations: null, generationMetadata: null, createdAt: '',
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    vi.spyOn(assistantApi, 'quota').mockResolvedValue({ usedToday: 0, limit: 10, remaining: 10, isUnlimited: false, timezone: 'Asia/Ho_Chi_Minh' });
    vi.spyOn(assistantApi, 'currentConsent').mockResolvedValue({ _id: 'consent', consentVersion: 'v1', policyHash: 'hash', status: 'GRANTED' });
    vi.spyOn(assistantApi, 'listCvOptions').mockResolvedValue([]);
    vi.spyOn(assistantApi, 'createSession').mockResolvedValue({ _id: 'session' });
  });

  async function send() {
    render(<MemoryRouter><CandidateAssistant /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Mở trợ lý' }));
    const input = screen.getByLabelText('Câu hỏi cho trợ lý');
    await waitFor(() => expect((input as HTMLTextAreaElement).disabled).toBe(false));
    fireEvent.change(input, { target: { value: 'Tìm việc Backend' } });
    fireEvent.submit(input.closest('form')!);
    return screen.findByRole('alert');
  }

  it('keeps one session while CV context is selected and cleared, using the job detail context per turn', async () => {
    vi.mocked(assistantApi.listCvOptions).mockResolvedValue([{ key: 'online:cv', id: 'cv', source: 'online', title: 'My CV', disabled: false }]);
    let answerId = 0;
    const api = vi.spyOn(assistantApi, 'sendMessage').mockImplementation(async () => ({ userMessage: { ...completed, role: 'USER' }, assistantMessage: { ...completed, _id: `answer-${++answerId}` } }));
    render(<MemoryRouter initialEntries={['/jobs/job-1']}><CandidateAssistant /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Mở trợ lý' }));
    const input = screen.getByLabelText('Câu hỏi cho trợ lý');
    await waitFor(() => expect((input as HTMLTextAreaElement).disabled).toBe(false));
    expect(screen.queryByText('Chế độ')).toBeNull();
    expect(assistantApi.createSession).toHaveBeenCalledWith('cand-token');
    fireEvent.click(screen.getByRole('button', { name: /CV, việc làm & bộ lọc/ }));
    const cv = screen.getByLabelText('Chọn CV');
    const submit = async (text: string, count: number) => {
      fireEvent.change(input, { target: { value: text } });
      fireEvent.submit(input.closest('form')!);
      await waitFor(() => expect(api).toHaveBeenCalledTimes(count));
      await waitFor(() => expect((input as HTMLTextAreaElement).disabled).toBe(false));
    };
    await submit('Hỏi về việc này', 1);
    expect(api.mock.calls[0][1]).toMatchObject({ jobIds: ['job-1'] });
    expect(api.mock.calls[0][1].cvId).toBeUndefined();
    fireEvent.change(cv, { target: { value: 'online:cv' } });
    await submit('So sánh CV của tôi', 2);
    expect(api.mock.calls[1][1]).toMatchObject({ cvId: 'cv', cvSource: 'online', jobIds: ['job-1'] });
    fireEvent.change(cv, { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Mã việc làm (tùy chọn)'), { target: { value: '' } });
    await submit('Tư vấn phỏng vấn', 3);
    expect(api.mock.calls[2][1].cvId).toBeUndefined();
    expect(api.mock.calls[2][1].cvSource).toBeUndefined();
    expect(api.mock.calls[2][1].jobIds).toBeUndefined();
    expect(assistantApi.createSession).toHaveBeenCalledTimes(1);
    expect(api.mock.calls.every(([id]) => id === 'session')).toBe(true);
  });

  it('shows progress and aborts on panel unmount without displaying a late result', async () => {
    let finish!: (value: Awaited<ReturnType<typeof assistantApi.sendMessage>>) => void;
    const api = vi.spyOn(assistantApi, 'sendMessage').mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const view = render(<MemoryRouter><CandidateAssistant /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Mở trợ lý' }));
    const input = screen.getByLabelText('Câu hỏi cho trợ lý');
    await waitFor(() => expect((input as HTMLTextAreaElement).disabled).toBe(false));
    fireEvent.change(input, { target: { value: 'Tìm việc' } });
    fireEvent.submit(input.closest('form')!);
    act(() => api.mock.calls[0][3]?.onProgress?.('retrieving'));
    expect(screen.getByRole('status').textContent).toContain('Đang tìm dữ liệu');
    const signal = api.mock.calls[0][3]?.signal;
    view.unmount();
    expect(signal?.aborted).toBe(true);
    await act(async () => finish({ userMessage: { ...completed, role: 'USER' }, assistantMessage: completed }));
    expect(screen.queryByText('Câu trả lời mới')).toBeNull();
  });

  it.each([
    ['AI_INVALID_RESPONSE', 502, 'câu trả lời không hợp lệ', true],
    ['AI_PROVIDER_ERROR', 502, 'Dịch vụ AI gặp lỗi', true],
    ['AI_TIMEOUT', 504, 'quá thời gian chờ', true],
    ['AI_RATE_LIMITED', 429, 'quá nhiều yêu cầu', true],
    ['AI_UNAVAILABLE', 503, 'tạm thời không khả dụng', true],
    ['AI_REQUEST_INTERRUPTED', 409, 'bị gián đoạn', true],
    ['AI_CONSENT_REQUIRED', 403, 'không còn hiệu lực', false],
    ['AI_DAILY_QUOTA_EXCEEDED', 429, 'hết hạn mức', false],
    ['CV_NOT_READY', 409, 'CV chưa có nội dung đọc được', false],
    ['ASSISTANT_CV_REQUIRED', 400, 'Hãy chọn CV', false],
    ['ASSISTANT_JOB_REQUIRED', 400, 'Hãy chọn một việc làm', false],
    ['ASSISTANT_INVALID_SALARY', 400, 'Bộ lọc mức lương chưa hợp lệ', false],
    ['AI_SESSION_ARCHIVED', 409, 'đã được lưu trữ', false],
    [null, 400, 'Thông tin gửi lên chưa hợp lệ', false],
    [null, 422, 'Thông tin gửi lên chưa hợp lệ', false],
    [null, 404, 'Không tìm thấy cuộc trò chuyện hoặc dữ liệu', false],
    [null, 409, 'đã lưu trữ', false],
    [null, 401, 'đăng nhập lại', false],
    [null, 403, 'không có quyền', false],
    [null, 500, 'Máy chủ gặp sự cố', true],
  ] as const)('classifies %s/%s without a misleading retry', async (code, status, copy, retry) => {
    vi.spyOn(assistantApi, 'sendMessage').mockRejectedValue(new ApiError('Server detail must not leak', status, code));
    const alert = await send();
    expect(alert.textContent).toContain(copy);
    expect(alert.textContent).not.toContain('Server detail');
    expect(Boolean(screen.queryByRole('button', { name: 'Thử lại' }))).toBe(retry);
    if (code === 'AI_CONSENT_REQUIRED') expect((screen.getByLabelText('Câu hỏi cho trợ lý') as HTMLTextAreaElement).disabled).toBe(true);
  });

  it('does not re-fetch consent when creating a session after the server rejects consent', async () => {
    const consentCheck = vi.mocked(assistantApi.currentConsent);
    vi.spyOn(assistantApi, 'sendMessage').mockRejectedValue(new ApiError('Consent expired', 403, 'AI_CONSENT_REQUIRED'));

    const alert = await send();
    expect(alert.textContent).toContain('không còn hiệu lực');
    expect(consentCheck).toHaveBeenCalledTimes(1);
    expect((screen.getByLabelText('Câu hỏi cho trợ lý') as HTMLTextAreaElement).disabled).toBe(true);
  });

  it('retries a genuine network failure with the same id and explicit UI locale, then refreshes quota', async () => {
    const api = vi.spyOn(assistantApi, 'sendMessage')
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue({ userMessage: { ...completed, role: 'USER' }, assistantMessage: completed });
    expect((await send()).textContent).toContain('kiểm tra kết nối mạng');
    const quotaCalls = vi.mocked(assistantApi.quota).mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await screen.findByText('Câu trả lời mới');
    expect(api.mock.calls[1].slice(0, 3)).toEqual(api.mock.calls[0].slice(0, 3));
    expect(api.mock.calls[1][3]?.signal).toBeInstanceOf(AbortSignal);
    expect(api.mock.calls[1][1].locale).toBe('vi');
    expect(screen.getAllByText('Tìm việc Backend')).toHaveLength(1);
    await waitFor(() => expect(vi.mocked(assistantApi.quota).mock.calls.length).toBeGreaterThan(quotaCalls));
  });

  it.each(['missing', 'processing', 'failed', 'interrupted'] as const)('handles a persisted %s response without mislabeling it as no evidence', async (kind) => {
    const api = vi.spyOn(assistantApi, 'sendMessage').mockResolvedValue({
      userMessage: { ...completed, role: 'USER' },
      ...(kind === 'missing' ? {} : { assistantMessage: { ...completed, content: null,
        status: kind === 'processing' ? 'PROCESSING' : 'FAILED',
        errorCode: kind === 'interrupted' ? 'REQUEST_INTERRUPTED' : 'AI_INVALID_RESPONSE',
      } as AssistantMessage }),
    });
    const alert = await send();
    expect(alert.textContent).toContain(kind === 'missing' ? 'chưa trả về câu trả lời' : kind === 'processing' ? 'vẫn đang được xử lý' : kind === 'interrupted' ? 'bị gián đoạn' : 'câu trả lời không hợp lệ');
    expect(screen.queryByText('Chưa đủ dữ liệu để kết luận.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: kind === 'missing' || kind === 'processing' ? 'Kiểm tra lại' : 'Thử lại' }));
    await waitFor(() => expect(api).toHaveBeenCalledTimes(2));
    expect(api.mock.calls[1][1].clientMessageId).toBe(api.mock.calls[0][1].clientMessageId);
  });

  it('does not claim consent was revoked when setup fails after consent loads', async () => {
    vi.spyOn(assistantApi, 'quota').mockRejectedValue(new ApiError('provider unavailable', 503, 'AI_UNAVAILABLE'));
    render(<MemoryRouter><CandidateAssistant /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Mở trợ lý' }));
    expect((await screen.findByRole('alert')).textContent).toContain('tạm thời không khả dụng');
    expect(screen.queryByText(/Bạn cần đồng ý cho trợ lý AI/)).toBeNull();
  });
});
