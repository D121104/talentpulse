import 'reflect-metadata';
import { ConflictException, StreamableFile } from '@nestjs/common';
import { EventEmitter } from 'node:events';
import { CandidateAssistantController } from 'src/candidate-assistant/candidate-assistant.controller';
import { Role, ROLES_KEY } from 'src/decorator/customize';

describe('CandidateAssistantController', () => {
  it('streams progress before the persisted result', async () => {
    let finish: (value: unknown) => void;
    const pending = new Promise((resolve) => {
      finish = resolve;
    });
    const service = {
      sendMessage: jest.fn((_id, _dto, _user, _language, _signal, progress) => {
        progress('routing');
        return pending;
      }),
    };
    const controller = new CandidateAssistantController(service as any);
    const response = Object.assign(new EventEmitter(), {
      status: jest.fn(),
      vary: jest.fn(),
      setHeader: jest.fn(),
    });
    const stream = await controller.send(
      'session',
      {} as any,
      {} as any,
      undefined,
      response as any,
      'text/event-stream',
    );
    expect(stream).toBeInstanceOf(StreamableFile);
    const events = (stream as StreamableFile)
      .getStream()
      [Symbol.asyncIterator]();
    expect(String((await events.next()).value)).toContain(
      'event: progress\ndata: {"stage":"routing"}',
    );
    finish!({ assistantMessage: { content: 'saved' } });
    expect(String((await events.next()).value)).toContain(
      'event: result\ndata: {"assistantMessage":{"content":"saved"}}',
    );
    expect((await events.next()).done).toBe(true);
  });

  it('sends business errors in the stream with their stable code', async () => {
    const service = {
      sendMessage: jest
        .fn()
        .mockRejectedValue(
          new ConflictException({
            code: 'AI_SESSION_ARCHIVED',
            message: 'Archived',
          }),
        ),
    };
    const controller = new CandidateAssistantController(service as any);
    const response = Object.assign(new EventEmitter(), {
      status: jest.fn(),
      vary: jest.fn(),
      setHeader: jest.fn(),
    });
    const stream = await controller.send(
      'session',
      {} as any,
      {} as any,
      undefined,
      response as any,
      'text/event-stream',
    );
    const frames: string[] = [];
    for await (const chunk of (stream as StreamableFile).getStream())
      frames.push(String(chunk));
    expect(frames.join('')).toContain(
      'event: error\ndata: {"status":409,"code":"AI_SESSION_ARCHIVED","message":"Archived"}',
    );
  });
  it('protects quota access with JWT and candidate role guards', async () => {
    const service = {
      getQuota: jest.fn().mockResolvedValue({ remaining: 10 }),
    };
    const controller = new CandidateAssistantController(service as any);

    await expect(
      controller.quota({ _id: 'user-1', role: Role.USER } as any),
    ).resolves.toEqual({ remaining: 10 });
    expect(service.getQuota).toHaveBeenCalledWith({
      _id: 'user-1',
      role: Role.USER,
    });
    expect(
      Reflect.getMetadata(ROLES_KEY, CandidateAssistantController),
    ).toEqual([Role.USER, Role.ADMIN]);
    expect(
      Reflect.getMetadata('__guards__', CandidateAssistantController),
    ).toHaveLength(2);
  });
});
