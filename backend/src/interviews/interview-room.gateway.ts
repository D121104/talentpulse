import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import {
  Logger,
  Injectable,
  Inject,
  forwardRef,
  OnModuleDestroy,
} from '@nestjs/common';
import { InterviewsService } from './interviews.service';
import { evaluateInterviewRoomAccess } from './interview-schedule.utils';
import { InterviewRoundStatus } from './entities/interview-round.entity';

export interface RoomParticipant {
  socketId: string;
  userId: string;
  userName: string;
  userRole: string; // 'INTERVIEWER' | 'CANDIDATE'
  hasVideo: boolean;
  hasAudio: boolean;
  isMuted: boolean;
  isCameraOff: boolean;
  isScreenSharing?: boolean;
  screenStreamId?: string | null;
  screenTrackId?: string | null;
  joinedAt: Date;
}

export interface RoomChatMessage {
  id: string;
  senderId: string;
  senderSocketId: string;
  senderName: string;
  senderRole: string;
  message: string;
  timestamp: string;
}

@WebSocketGateway({
  cors: {
    origin: (process.env.URL_FRONTEND || 'http://localhost:5173')
      .split(',')
      .map((u) => u.trim()),
    credentials: true,
  },
  namespace: '/interview-room',
  pingInterval: 5000,
  pingTimeout: 6000,
})
@Injectable()
export class InterviewRoomGateway
  implements
    OnGatewayConnection,
    OnGatewayDisconnect,
    OnGatewayInit,
    OnModuleDestroy
{
  private readonly logger = new Logger(InterviewRoomGateway.name);
  // On-demand targeted timer per active room: roomId -> Timeout (Zero polling intervals!)
  private roomTimers: Map<string, NodeJS.Timeout> = new Map();

  constructor(
    @Inject(forwardRef(() => InterviewsService))
    private readonly interviewsService: InterviewsService,
  ) {}

  @WebSocketServer()
  server: Server;

  // Track room state: roomId -> Map<socketId, RoomParticipant>
  private rooms: Map<string, Map<string, RoomParticipant>> = new Map();
  // Reverse lookup: socketId -> roomId
  private socketToRoom: Map<string, string> = new Map();
  // Ephemeral in-room chat history for reconnects & late joiners
  private roomChats: Map<string, RoomChatMessage[]> = new Map();

  afterInit() {
    this.logger.log(
      '[InterviewRoom] Gateway initialized with event-driven on-demand room lifecycle (no polling interval).',
    );
  }

  onModuleDestroy() {
    // Clear all active timers on module shutdown
    for (const timer of this.roomTimers.values()) {
      clearTimeout(timer);
    }
    this.roomTimers.clear();
  }

  /**
   * Schedule exact auto-close timer only when a room is active.
   * If no rooms are open, 0 timers exist in memory and 0 CPU/DB cycles are consumed.
   */
  private scheduleRoomAutoClose(roomId: string, scheduledEndAt: Date | string) {
    if (this.roomTimers.has(roomId)) return;

    const remainingMs = new Date(scheduledEndAt).getTime() - Date.now();
    if (remainingMs <= 0) {
      // Past scheduled endTime: close room immediately
      this.closeRoomDueToEndTime(roomId);
      return;
    }

    // Node.js setTimeout maximum 32-bit signed integer is ~24.8 days
    const timeoutDuration = Math.min(remainingMs, 2147483647);

    this.logger.log(
      `[InterviewRoom] Scheduled auto-close for active room ${roomId} in ${Math.round(
        remainingMs / 1000,
      )}s (at ${new Date(scheduledEndAt).toLocaleTimeString()}).`,
    );

    const timer = setTimeout(() => {
      this.closeRoomDueToEndTime(roomId);
    }, timeoutDuration);

    this.roomTimers.set(roomId, timer);
  }

  /**
   * Cancel pending auto-close timer when room is ended by HR or becomes empty.
   */
  private cancelRoomAutoClose(roomId: string) {
    const timer = this.roomTimers.get(roomId);
    if (timer) {
      clearTimeout(timer);
      this.roomTimers.delete(roomId);
    }
  }

  /**
   * Executed exactly when scheduled endTime is reached for an active room.
   */
  private async closeRoomDueToEndTime(roomId: string) {
    this.cancelRoomAutoClose(roomId);

    if (!this.rooms.has(roomId)) return;

    this.server.to(`room:${roomId}`).emit('room-ended', {
      endedBy: 'Hệ thống TalentPulse',
      message:
        'Thời gian phỏng vấn theo lịch đã kết thúc. Phòng họp đã tự động đóng.',
    });

    this.rooms.delete(roomId);
    this.roomChats.delete(roomId);

    try {
      await this.interviewsService.internalCompleteRoundByRoomId(
        roomId,
        'Tự động kết thúc do quá giờ lịch hẹn (endTime)',
      );
      this.logger.log(
        `[InterviewRoom] Room ${roomId} was cleanly auto-closed at scheduled endTime.`,
      );
    } catch (err: any) {
      this.logger.error(
        `[InterviewRoom] Failed to complete round in DB for ${roomId}: ${err?.message}`,
      );
    }
  }

  handleConnection(client: Socket) {
    this.logger.log(`[InterviewRoom] Client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.handleLeave(client);
    this.logger.log(`[InterviewRoom] Client disconnected: ${client.id}`);
  }

  broadcastRoomEnded(roomId: string, endedBy: string) {
    this.cancelRoomAutoClose(roomId);
    if (this.server) {
      this.server.to(`room:${roomId}`).emit('room-ended', {
        endedBy: endedBy || 'Người phỏng vấn (HR)',
        message: 'Buổi phỏng vấn đã được người phỏng vấn kết thúc.',
      });
    }
    this.rooms.delete(roomId);
    this.roomChats.delete(roomId);
  }

  @SubscribeMessage('join-room')
  async handleJoinRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    payload: {
      roomId: string;
      userId: string;
      userName: string;
      userRole?: string;
      hasVideo?: boolean;
      hasAudio?: boolean;
      isMuted?: boolean;
      isCameraOff?: boolean;
      isScreenSharing?: boolean;
      screenStreamId?: string | null;
      screenTrackId?: string | null;
    },
  ) {
    const {
      roomId,
      userId,
      userName,
      userRole,
      hasVideo,
      hasAudio,
      isMuted,
      isCameraOff,
      isScreenSharing,
      screenStreamId,
      screenTrackId,
    } = payload;
    if (!roomId || !userId) {
      return { success: false, message: 'Thiếu roomId hoặc userId' };
    }

    // Strict gate: room must exist, user must be authorized, and time must be inside [scheduledAt, scheduledEndAt]
    const round = await this.interviewsService.findRawByRoomId(roomId);
    if (!round) {
      client.emit('room-ended', {
        endedBy: 'Hệ thống TalentPulse',
        message: 'Phòng phỏng vấn không tồn tại hoặc đã bị hủy.',
      });
      return {
        success: false,
        code: 'INTERVIEW_NOT_FOUND',
        message: 'Phòng phỏng vấn không tồn tại.',
      };
    }

    let resolvedRole = userRole || 'CANDIDATE';
    if (typeof this.interviewsService.canUserJoinRoom === 'function') {
      const membership = await this.interviewsService.canUserJoinRoom(
        round,
        userId,
      );
      if (!membership.allowed) {
        client.emit('room-access-denied', {
          code: 'INTERVIEW_FORBIDDEN',
          message: 'Bạn không được phân quyền tham gia phòng phỏng vấn này.',
        });
        return {
          success: false,
          code: 'INTERVIEW_FORBIDDEN',
          message: 'Bạn không được phân quyền tham gia phòng phỏng vấn này.',
        };
      }
      if (membership.roleInRoom) {
        resolvedRole = membership.roleInRoom;
      }
    }

    const now = new Date();
    const access = evaluateInterviewRoomAccess(round, now, {
      requireOnline: true,
    });

    if (!access.allowed) {
      if (
        access.code === 'INTERVIEW_ENDED' &&
        round.status !== InterviewRoundStatus.COMPLETED
      ) {
        await this.interviewsService.internalCompleteRoundByRoomId(
          roomId,
          'Tự động kết thúc do quá giờ lịch hẹn (endTime)',
        );
      }

      if (
        access.code === 'INTERVIEW_ENDED' ||
        access.code === 'INTERVIEW_COMPLETED' ||
        access.code === 'INTERVIEW_CANCELLED'
      ) {
        client.emit('room-ended', {
          endedBy: 'Hệ thống TalentPulse',
          message: access.message,
        });
      } else {
        client.emit('room-access-denied', {
          code: access.code,
          message: access.message,
          scheduledAt: access.scheduledAt,
          scheduledEndAt: access.scheduledEndAt,
        });
      }

      return {
        success: false,
        code: access.code,
        message: access.message,
      };
    }

    // Leave any previous room
    this.handleLeave(client);

    client.join(`room:${roomId}`);
    this.socketToRoom.set(client.id, roomId);

    if (!this.rooms.has(roomId)) {
      this.rooms.set(roomId, new Map());
    }

    const participant: RoomParticipant = {
      socketId: client.id,
      userId,
      userName: userName || 'Người tham gia',
      userRole: resolvedRole,
      hasVideo: hasVideo !== false,
      hasAudio: hasAudio !== false,
      isMuted: Boolean(isMuted),
      isCameraOff: isCameraOff !== undefined ? Boolean(isCameraOff) : !hasVideo,
      isScreenSharing: Boolean(isScreenSharing),
      screenStreamId: screenStreamId || null,
      screenTrackId: screenTrackId || null,
      joinedAt: new Date(),
    };

    const roomParticipants = this.rooms.get(roomId)!;

    // Evict any stale/ghost connections for the same userId before listing active peers
    for (const [oldSocketId, existing] of Array.from(roomParticipants.entries())) {
      if (existing.userId === userId && oldSocketId !== client.id) {
        roomParticipants.delete(oldSocketId);
        this.socketToRoom.delete(oldSocketId);
        try {
          (this.server as any)?.in?.(oldSocketId)?.socketsLeave?.(`room:${roomId}`);
        } catch {
          // Safe fallback when unit tests mock Socket.IO partially
        }
        client.to(`room:${roomId}`).emit('user-left', {
          socketId: oldSocketId,
          userId: existing.userId,
          userName: existing.userName,
        });
      }
    }

    // Get list of other participants currently in room
    const existingParticipants = Array.from(roomParticipants.values());

    // Register this participant
    roomParticipants.set(client.id, participant);

    // Tell newcomer about existing participants, buffered chat history, and server clock
    client.emit('room-users', {
      participants: existingParticipants,
      roomId,
      chatHistory: this.roomChats.get(roomId) || [],
      serverNow: now.toISOString(),
    });

    // Notify all other participants in the room that a new user has joined
    client.to(`room:${roomId}`).emit('user-joined', {
      participant,
    });

    // Schedule exact on-demand auto-close timer if round has scheduledEndAt
    if (round?.scheduledEndAt) {
      this.scheduleRoomAutoClose(roomId, round.scheduledEndAt);
    }

    this.logger.log(
      `[InterviewRoom] ${userName} (${userId}) joined room ${roomId}. Total: ${roomParticipants.size}`,
    );

    return { success: true, participantCount: roomParticipants.size };
  }

  @SubscribeMessage('offer')
  handleOffer(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    payload: {
      toSocketId: string;
      offer: any;
      fromUser: { userId: string; userName: string; userRole?: string };
    },
  ) {
    client.to(payload.toSocketId).emit('offer', {
      fromSocketId: client.id,
      offer: payload.offer,
      fromUser: payload.fromUser,
    });
  }

  @SubscribeMessage('answer')
  handleAnswer(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    payload: {
      toSocketId: string;
      answer: any;
    },
  ) {
    client.to(payload.toSocketId).emit('answer', {
      fromSocketId: client.id,
      answer: payload.answer,
    });
  }

  @SubscribeMessage('ice-candidate')
  handleIceCandidate(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    payload: {
      toSocketId: string;
      candidate: any;
    },
  ) {
    client.to(payload.toSocketId).emit('ice-candidate', {
      fromSocketId: client.id,
      candidate: payload.candidate,
    });
  }

  @SubscribeMessage('toggle-media')
  handleToggleMedia(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    payload: {
      isMuted?: boolean;
      isCameraOff?: boolean;
      isScreenSharing?: boolean;
      screenStreamId?: string | null;
      screenTrackId?: string | null;
    },
  ) {
    const roomId = this.socketToRoom.get(client.id);
    if (!roomId || !this.rooms.has(roomId)) return;

    const participant = this.rooms.get(roomId)!.get(client.id);
    if (participant) {
      if (payload.isMuted !== undefined) participant.isMuted = payload.isMuted;
      if (payload.isCameraOff !== undefined)
        participant.isCameraOff = payload.isCameraOff;
      if (payload.isScreenSharing !== undefined)
        participant.isScreenSharing = payload.isScreenSharing;
      if (payload.screenStreamId !== undefined)
        participant.screenStreamId = payload.screenStreamId;
      if (payload.screenTrackId !== undefined)
        participant.screenTrackId = payload.screenTrackId;

      client.to(`room:${roomId}`).emit('user-media-toggled', {
        socketId: client.id,
        isMuted: participant.isMuted,
        isCameraOff: participant.isCameraOff,
        isScreenSharing: participant.isScreenSharing,
        screenStreamId: participant.screenStreamId,
        screenTrackId: participant.screenTrackId,
      });
    }
  }

  @SubscribeMessage('chat-message')
  handleChatMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    payload: {
      roomId: string;
      message: string;
      senderName?: string;
      senderRole?: string;
    },
  ) {
    const joinedRoomId = this.socketToRoom.get(client.id);
    const roomId = payload?.roomId || joinedRoomId;
    if (!roomId || roomId !== joinedRoomId) return;

    const trimmed = payload?.message?.trim();
    if (!trimmed) return;

    const sender = this.rooms.get(roomId)?.get(client.id);
    if (!sender) return;

    const chatPayload: RoomChatMessage = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      message: trimmed.slice(0, 2000),
      senderId: sender.userId,
      senderSocketId: client.id,
      senderName: sender.userName || payload.senderName || 'Thành viên',
      senderRole: sender.userRole || payload.senderRole || 'CANDIDATE',
      timestamp: new Date().toISOString(),
    };

    const history = this.roomChats.get(roomId) || [];
    history.push(chatPayload);
    if (history.length > 200) {
      history.shift();
    }
    this.roomChats.set(roomId, history);

    // Broadcast message to everyone in the room (including sender)
    this.server.to(`room:${roomId}`).emit('chat-message', chatPayload);
  }

  @SubscribeMessage('end-room')
  async handleEndRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload?: { roomId?: string },
  ) {
    const joinedRoomId = this.socketToRoom.get(client.id);
    const roomId = payload?.roomId || joinedRoomId;
    if (!roomId) return { success: false, message: 'Thiếu roomId' };

    const roomParticipants = this.rooms.get(roomId);
    const sender = roomParticipants?.get(client.id);
    if (!sender || sender.userRole !== 'INTERVIEWER') {
      return {
        success: false,
        code: 'FORBIDDEN',
        message: 'Chỉ người phỏng vấn (HR) mới có quyền kết thúc cuộc họp.',
      };
    }

    const senderName = sender.userName || 'Người phỏng vấn (HR)';

    this.broadcastRoomEnded(roomId, senderName);
    this.logger.log(
      `[InterviewRoom] Room ${roomId} was ended by ${senderName} (${client.id}). Cleaned up.`,
    );

    // Update database status
    try {
      await this.interviewsService.internalCompleteRoundByRoomId(
        roomId,
        `Kết thúc bởi ${senderName}`,
      );
    } catch (err: any) {
      this.logger.error(
        `[InterviewRoom] Failed to complete round in DB for ${roomId}: ${err?.message}`,
      );
    }

    return { success: true };
  }

  @SubscribeMessage('leave-room')
  handleLeave(@ConnectedSocket() client: Socket) {
    const roomId = this.socketToRoom.get(client.id);
    if (!roomId) return;

    const roomParticipants = this.rooms.get(roomId);
    if (roomParticipants) {
      const participant = roomParticipants.get(client.id);
      roomParticipants.delete(client.id);

      if (participant) {
        client.to(`room:${roomId}`).emit('user-left', {
          socketId: client.id,
          userId: participant.userId,
          userName: participant.userName,
        });
        this.logger.log(
          `[InterviewRoom] ${participant.userName} left room ${roomId}. Remaining: ${roomParticipants.size}`,
        );
      }

      if (roomParticipants.size === 0) {
        this.rooms.delete(roomId);
        this.roomChats.delete(roomId);
        this.cancelRoomAutoClose(roomId);
        this.logger.log(`[InterviewRoom] Room ${roomId} cleaned up.`);
      }
    }

    client.leave(`room:${roomId}`);
    this.socketToRoom.delete(client.id);
  }
}
