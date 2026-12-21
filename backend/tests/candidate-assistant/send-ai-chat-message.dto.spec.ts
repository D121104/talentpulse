import 'reflect-metadata';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SendAiChatMessageDto } from 'src/candidate-assistant/dto/send-ai-chat-message.dto';

describe('SendAiChatMessageDto locale', () => {
  const message = {
    content: 'Find backend jobs',
    clientMessageId: '11111111-1111-4111-8111-111111111111',
  };

  it('accepts explicit CV sources and preserves the legacy canonical-ID contract', async () => {
    for (const cvSource of [undefined, 'upload', 'online']) {
      const dto = plainToInstance(SendAiChatMessageDto, {
        ...message,
        cvId: message.clientMessageId,
        cvSource,
      });
      expect(await validate(dto, { whitelist: true })).toEqual([]);
    }
  });

  it('rejects unknown CV sources', async () => {
    const dto = plainToInstance(SendAiChatMessageDto, {
      ...message,
      cvSource: 'external',
    });
    expect(
      (await validate(dto)).some((error) => error.property === 'cvSource'),
    ).toBe(true);
  });

  it.each(['vi', 'vi-VN', 'en', 'en-US'])(
    'accepts supported locale %s unchanged',
    async (locale) => {
      const dto = plainToInstance(SendAiChatMessageDto, { ...message, locale });

      expect(await validate(dto)).toEqual([]);
      expect(dto.locale).toBe(locale);
    },
  );

  it.each([
    'fr-FR',
    'de',
    'en-GB',
    'vi-US',
    'invalid!loc',
    '',
    ' en-US ',
    'en_US',
    123,
    ['vi'],
    {},
  ])('rejects unsupported or malformed locale %j', async (locale) => {
    const pipe = new ValidationPipe({ transform: true, whitelist: true });

    await expect(
      pipe.transform(
        { ...message, locale },
        { type: 'body', metatype: SendAiChatMessageDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each([undefined, null])(
    'preserves optional locale %s for existing service fallback',
    async (locale) => {
      const dto = plainToInstance(SendAiChatMessageDto, { ...message, locale });

      expect(await validate(dto)).toEqual([]);
      expect(dto.locale).toBe(locale);
    },
  );
});
