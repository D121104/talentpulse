import { afterEach, expect, it, vi } from 'vitest';
import { assistantApi } from '../src/lib/assistantApi';
import { ApiError, configureRefreshHandler } from '../src/lib/api';

afterEach(() => { vi.unstubAllGlobals(); configureRefreshHandler(null); });
const input = { content: 'Tìm việc', clientMessageId: 'message-1' };
const result = { userMessage: { content: 'Tìm việc' }, assistantMessage: { content: 'Công việc phù hợp' } };
it('creates a session with an empty body and no mode in its response', async () => {
  const session = { _id: 'session' };
  const fetcher = vi.fn().mockResolvedValue(new Response(new TextEncoder().encode(JSON.stringify({ data: session })), { headers: { 'Content-Type': 'application/json' } }));
  vi.stubGlobal('fetch', fetcher);
  expect(await assistantApi.createSession('token')).toEqual(session);
  expect(fetcher.mock.calls[0][1].body).toBe('{}');
  expect(fetcher.mock.calls[0][1].headers.Authorization).toBe('Bearer token');
});
function stream(text: string) {
  const bytes = new TextEncoder().encode(text);
  return new Response(new ReadableStream({ start(controller) {
    for (const byte of bytes) controller.enqueue(new Uint8Array([byte]));
    controller.close();
  } }), { headers: { 'Content-Type': 'text/event-stream' } });
}

it('parses UTF8, split CRLF, comments, multiline data and ignores unknown stages/events', async () => {
  const fetcher = vi.fn().mockResolvedValue(stream(`: heartbeat\r\n\r\nevent: token\ndata: not json\n\nevent: progress\r\ndata: {"stage":"future"}\r\n\r\nevent: progress\ndata: {"stage":"retrieving"}\n\nevent: result\ndata: {"userMessage":${JSON.stringify(result.userMessage)},\ndata: "assistantMessage":${JSON.stringify(result.assistantMessage)}}\n\n`));
  vi.stubGlobal('fetch', fetcher);
  const progress = vi.fn();
  expect(await assistantApi.sendMessage('s/1', input, 'token', { onProgress: progress })).toEqual(result);
  expect(progress.mock.calls).toEqual([['retrieving']]);
  expect(fetcher.mock.calls[0][0]).toContain('s%2F1/messages');
  expect(fetcher.mock.calls[0][1].headers.Accept).toBe('text/event-stream');
});

it('uses ApiError for in-stream errors and rejects premature EOF', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(stream('event: error\ndata: {"status":429,"code":"AI_RATE_LIMITED","message":"Busy"}\n\n')).mockResolvedValueOnce(stream(': heartbeat\n\n')));
  await expect(assistantApi.sendMessage('s', input, 'token', {})).rejects.toMatchObject({ name: 'ApiError', status: 429, code: 'AI_RATE_LIMITED' });
  await expect(assistantApi.sendMessage('s', input, 'token', {})).rejects.toBeInstanceOf(ApiError);
});

it('reuses refresh transport and supports JSON fallback and legacy consumers', async () => {
  const refresh = vi.fn().mockResolvedValue('renewed');
  configureRefreshHandler(refresh);
  const json = () => new Response(new TextEncoder().encode(JSON.stringify({ data: result })), { headers: { 'Content-Type': 'application/json' } });
  const fetcher = vi.fn().mockResolvedValueOnce(new Response(null, { status: 401 })).mockResolvedValueOnce(json()).mockResolvedValueOnce(json());
  vi.stubGlobal('fetch', fetcher);
  expect(await assistantApi.sendMessage('s', input, 'old', {})).toEqual(result);
  expect(fetcher.mock.calls[1][1].headers.Authorization).toBe('Bearer renewed');
  expect(await assistantApi.sendMessage('s', input, 'token')).toEqual(result);
  expect(fetcher.mock.calls[2][1].headers.Accept).toBeUndefined();
});

it('cancels a pending stream on abort', async () => {
  const cancel = vi.fn();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(new ReadableStream({ cancel }), { headers: { 'Content-Type': 'text/event-stream' } })));
  const controller = new AbortController();
  const pending = assistantApi.sendMessage('s', input, 'token', { signal: controller.signal });
  await vi.waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(cancel).toHaveBeenCalled();
});
