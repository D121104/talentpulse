import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpException,
  Param,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { PassThrough } from 'node:stream';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { RolesGuard } from 'src/guards/roles.guard';
import { Role, Roles, User } from 'src/decorator/customize';
import { IUser } from 'src/users/users.interface';
import { CandidateAssistantService } from './candidate-assistant.service';
import { CreateAiChatSessionDto } from './dto/create-ai-chat-session.dto';
import {
  ListAiChatMessagesDto,
  SendAiChatMessageDto,
} from './dto/send-ai-chat-message.dto';
@Controller('ai/candidate-assistant')
@ApiTags('Candidate Assistant')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.USER, Role.ADMIN)
export class CandidateAssistantController {
  constructor(private readonly service: CandidateAssistantService) {}
  @Get('quota') quota(@User() user: IUser) {
    return this.service.getQuota(user);
  }
  @Post('sessions') create(
    @Body() dto: CreateAiChatSessionDto,
    @User() user: IUser,
  ) {
    return this.service.createSession(dto, user);
  }
  @Get('sessions') list(@User() user: IUser) {
    return this.service.listSessions(user);
  }
  @Patch('sessions/:id/archive') archive(
    @Param('id') id: string,
    @User() user: IUser,
  ) {
    return this.service.archiveSession(id, user);
  }
  @Get('sessions/:id/messages') messages(
    @Param('id') id: string,
    @Query() dto: ListAiChatMessagesDto,
    @User() user: IUser,
  ) {
    return this.service.listMessages(id, dto, user);
  }
  @Post('sessions/:id/messages') async send(
    @Param('id') id: string,
    @Body() dto: SendAiChatMessageDto,
    @User() user: IUser,
    @Headers('accept-language') acceptLanguage?: string,
    @Res({ passthrough: true }) response?: Response,
    @Headers('accept') accept?: string,
  ) {
    response?.vary('Accept');
    if (
      response &&
      accept?.split(',').some((range) => {
        const [type, ...parameters] = range.toLowerCase().split(';');
        return (
          type.trim() === 'text/event-stream' &&
          !parameters.some((part) => /^\s*q\s*=\s*0(?:\.0+)?\s*$/.test(part))
        );
      })
    ) {
      return this.streamMessage(id, dto, user, acceptLanguage, response);
    }
    const controller = new AbortController();
    const onClose = () => {
      if (response && !response.writableEnded) controller.abort();
    };
    response?.once('close', onClose);
    try {
      return await this.service.sendMessage(
        id,
        dto,
        user,
        acceptLanguage,
        controller.signal,
      );
    } finally {
      response?.removeListener('close', onClose);
    }
  }

  private streamMessage(
    id: string,
    dto: SendAiChatMessageDto,
    user: IUser,
    acceptLanguage: string | undefined,
    response: Response,
  ): StreamableFile {
    const stream = new PassThrough();
    const controller = new AbortController();
    const onClose = () => {
      if (!response.writableEnded) controller.abort();
      stream.destroy();
    };
    response.once('close', onClose);
    response.status(200);
    response.setHeader('Cache-Control', 'no-store, no-transform');
    response.setHeader('X-Accel-Buffering', 'no');
    stream.write(': connected\n\n');
    const heartbeat = setInterval(() => {
      if (!stream.destroyed && stream.writableLength === 0) {
        stream.write(': heartbeat\n\n');
      }
    }, 15_000);
    heartbeat.unref();
    const emit = (event: 'progress' | 'result' | 'error', data: unknown) => {
      if (!stream.destroyed) {
        stream.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };
    void this.service
      .sendMessage(id, dto, user, acceptLanguage, controller.signal, (stage) =>
        emit('progress', { stage }),
      )
      .then((result) => emit('result', result))
      .catch((error: unknown) => {
        const status = error instanceof HttpException ? error.getStatus() : 500;
        const body =
          error instanceof HttpException ? error.getResponse() : null;
        const detail =
          body && typeof body === 'object'
            ? (body as { code?: unknown; message?: unknown })
            : null;
        emit('error', {
          status,
          code: typeof detail?.code === 'string' ? detail.code : undefined,
          message:
            typeof detail?.message === 'string'
              ? detail.message
              : typeof body === 'string'
              ? body
              : 'Candidate assistant request failed',
        });
      })
      .finally(() => {
        clearInterval(heartbeat);
        response.removeListener('close', onClose);
        stream.end();
      });
    return new StreamableFile(stream, {
      type: 'text/event-stream; charset=utf-8',
    });
  }
}
