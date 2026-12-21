import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import InterviewRoomPage from '../src/pages/interview/InterviewRoomPage';
import { employerApi } from '../src/lib/employerApi';
import {
  buildRtcConfiguration,
  getAudioConstraints,
  hasTurnRelayServer,
  isPolitePeer,
  segmentChatMessageWithLinks,
  tuneOpusSdp,
} from '../src/lib/interviewRoomUtils';

const mockNavigate = vi.fn();
const mockToastError = vi.fn();
const mockToastInfo = vi.fn();

const socketHandlers: Record<string, Array<(...args: any[]) => void>> = {};
const mockSocket = {
  id: 'sock-local',
  connected: true,
  on: vi.fn((event: string, cb: (...args: any[]) => void) => {
    socketHandlers[event] = socketHandlers[event] || [];
    socketHandlers[event].push(cb);
  }),
  off: vi.fn((event: string, cb?: (...args: any[]) => void) => {
    if (!cb) {
      delete socketHandlers[event];
      return;
    }
    socketHandlers[event] = (socketHandlers[event] || []).filter((fn) => fn !== cb);
  }),
  emit: vi.fn(),
};

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>(
    'react-router-dom',
  );
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('../src/auth/AuthContext', () => ({
  useAuth: () => ({
    user: { _id: 'hr-1', role: 'HR', name: 'Nguyen Van A', email: 'hr@tp.vn' },
    accessToken: 'token-123',
  }),
}));

vi.mock('../src/context/ToastContext', () => ({
  useToast: () => ({
    error: mockToastError,
    info: mockToastInfo,
    success: vi.fn(),
  }),
}));

const mockDisconnectSocket = vi.fn();

vi.mock('../src/lib/socket', () => ({
  getInterviewRoomSocket: () => mockSocket,
  disconnectInterviewRoomSocket: () => mockDisconnectSocket(),
}));

function createMockTrack(kind: 'audio' | 'video', id: string): MediaStreamTrack {
  return {
    id,
    kind,
    label: `${kind}-${id}`,
    enabled: true,
    readyState: 'live',
    stop: vi.fn(),
    onended: null,
    onunmute: null,
  } as unknown as MediaStreamTrack;
}

function createMockStream(id: string, tracks: MediaStreamTrack[]): MediaStream {
  let trackList = [...tracks];
  return {
    id,
    getTracks: () => trackList,
    getAudioTracks: () => trackList.filter((t) => t.kind === 'audio'),
    getVideoTracks: () => trackList.filter((t) => t.kind === 'video'),
    addTrack: (t: MediaStreamTrack) => {
      trackList.push(t);
    },
    removeTrack: (t: MediaStreamTrack) => {
      trackList = trackList.filter((x) => x !== t);
    },
  } as unknown as MediaStream;
}

describe('interviewRoomUtils', () => {
  it('returns natural studio voice constraints with autoGainControl volume boost and no word-clipping gates', () => {
    const audio = getAudioConstraints('mic-usb') as Record<string, any>;
    expect(audio.deviceId).toEqual({ exact: 'mic-usb' });
    expect(audio.echoCancellation).toEqual({ ideal: true });
    expect(audio.noiseSuppression).toEqual({ ideal: false });
    expect(audio.autoGainControl).toEqual({ ideal: true });
    expect(audio.googAutoGainControl).toBe(true);
    expect(audio.googHighpassFilter).toBe(false);
    expect(audio.googTypingNoiseDetection).toBe(false);
    expect(audio.sampleRate).toEqual({ ideal: 48000 });
    expect(audio.channelCount).toEqual({ ideal: 1 });
  });

  it('tunes Opus SDP to 128kbps 48kHz RFC 7587 parameters without non-fmtp ptime/cbr keys', () => {
    const sdp = [
      'v=0',
      'm=audio 9 UDP/TLS/RTP/SAVPF 111',
      'a=rtpmap:111 opus/48000/2',
      'a=fmtp:111 minptime=10;useinbandfec=1',
    ].join('\r\n');

    const tuned = tuneOpusSdp(sdp);
    expect(tuned).toContain('maxaveragebitrate=128000');
    expect(tuned).toContain('maxplaybackrate=48000');
    expect(tuned).toContain('useinbandfec=1');
    expect(tuned).toContain('usedtx=0');
    expect(tuned).toContain('stereo=0');
    expect(tuned).not.toContain('sprop-maxcapturerate');
    expect(tuned).not.toContain('ptime=20');
    expect(tuned).not.toContain('cbr=0');
  });

  it('parses custom ICE/TURN servers JSON and falls back cleanly on invalid config', () => {
    const fallback = buildRtcConfiguration('not-json');
    expect(fallback.iceServers?.some((s) => String(s.urls).includes('stun.l.google.com'))).toBe(true);

    const withTurn = buildRtcConfiguration(
      JSON.stringify([{ urls: 'turn:turn.talentpulse.vn:3478', username: 'u', credential: 'p' }]),
    );
    expect(
      withTurn.iceServers?.some((s) => s.urls === 'turn:turn.talentpulse.vn:3478'),
    ).toBe(true);

    const runtimeConfig = buildRtcConfiguration(undefined, [
      {
        urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turns:turn.cloudflare.com:443?transport=tcp'],
        username: 'cf-user',
        credential: 'cf-pass',
      },
    ]);
    expect(hasTurnRelayServer(runtimeConfig.iceServers)).toBe(true);
    expect(hasTurnRelayServer(fallback.iceServers)).toBe(false);
    expect(runtimeConfig.iceServers?.[0]).toEqual(
      expect.objectContaining({
        username: 'cf-user',
        credential: 'cf-pass',
      }),
    );
  });

  it('computes deterministic Perfect Negotiation polarity and segments URLs in chat', () => {
    expect(isPolitePeer('sock-a', 'sock-b')).toBe(false);
    expect(isPolitePeer('sock-b', 'sock-a')).toBe(true);

    const segments = segmentChatMessageWithLinks('Xem CV https://talentpulse.vn/cv/123, cảm ơn!');
    expect(segments).toEqual([
      { type: 'text', value: 'Xem CV ' },
      { type: 'link', value: 'https://talentpulse.vn/cv/123' },
      { type: 'text', value: ', cảm ơn!' },
    ]);
  });
});

describe('InterviewRoomPage mandatory mic, dual screen share, audio settings, and chat', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    Object.keys(socketHandlers).forEach((k) => delete socketHandlers[k]);

    // JSDOM stubs for HTMLMediaElement & scrollIntoView
    Object.defineProperty(HTMLMediaElement.prototype, 'play', {
      configurable: true,
      value: vi.fn(async () => {}),
    });
    Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
      configurable: true,
      value: vi.fn(),
    });
    Element.prototype.scrollIntoView = vi.fn();
    (globalThis as any).MediaStream = class MockMediaStream {
      private tracks: any[];
      id = 'mock-ms';
      constructor(tracks: any[] = []) {
        this.tracks = tracks;
      }
      getTracks() {
        return this.tracks;
      }
      getAudioTracks() {
        return this.tracks.filter((t) => t.kind === 'audio');
      }
      getVideoTracks() {
        return this.tracks.filter((t) => t.kind === 'video');
      }
    };

    (globalThis as any).RTCPeerConnection = vi.fn().mockImplementation(() => {
      const senders: any[] = [];
      const pc: any = {
        signalingState: 'stable',
        iceConnectionState: 'connected',
        getSenders: () => senders,
        getTransceivers: () => [],
        addTrack: vi.fn((track: MediaStreamTrack) => {
          const sender: any = {
            track,
            replaceTrack: vi.fn(async (nextTrack: MediaStreamTrack | null) => {
              sender.track = nextTrack;
            }),
            getParameters: () => ({ encodings: [{}] }),
            setParameters: vi.fn(async () => {}),
          };
          senders.push(sender);
          return sender;
        }),
        removeTrack: vi.fn(),
        createOffer: vi.fn(async () => ({ type: 'offer', sdp: 'v=0\r\na=rtpmap:111 opus/48000/2\r\na=fmtp:111 minptime=10' })),
        createAnswer: vi.fn(async () => ({ type: 'answer', sdp: 'v=0\r\na=rtpmap:111 opus/48000/2\r\na=fmtp:111 minptime=10' })),
        setLocalDescription: vi.fn(async () => {}),
        setRemoteDescription: vi.fn(async () => {}),
        addIceCandidate: vi.fn(async () => {}),
        close: vi.fn(),
      };
      return pc;
    });

    vi.spyOn(employerApi, 'getInterviewRoom').mockResolvedValue({
      round: {
        _id: 'round-1',
        roomId: 'room-1',
        title: 'Phỏng vấn Frontend',
        status: 'IN_PROGRESS',
        scheduledAt: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
        scheduledEndAt: new Date(Date.now() + 55 * 60 * 1000).toISOString(),
      } as any,
      userRoleInRoom: 'INTERVIEWER',
      serverNow: new Date().toISOString(),
      turnEnabled: true,
      iceServers: [
        {
          urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turns:turn.cloudflare.com:443?transport=tcp'],
          username: 'cf-ephemeral',
          credential: 'cf-secret',
        },
      ],
    });
  });

  it('blocks room entry and shows retry screen when microphone permission is denied', async () => {
    const getUserMedia = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('Denied'), { name: 'NotAllowedError' }))
      .mockResolvedValueOnce(
        createMockStream('local-1', [
          createMockTrack('audio', 'a1'),
        ]),
      );

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia,
        enumerateDevices: vi.fn(async () => []),
      },
    });

    render(
      <MemoryRouter initialEntries={['/interview-room/room-1']}>
        <Routes>
          <Route path="/interview-room/:roomId" element={<InterviewRoomPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText('Cần cấp quyền Microphone để vào phòng'),
    ).toBeTruthy();
    expect(mockSocket.emit).not.toHaveBeenCalledWith('join-room', expect.anything());

    fireEvent.click(screen.getByRole('button', { name: 'Thử kết nối lại thiết bị' }));

    await waitFor(() => {
      expect(mockSocket.emit).toHaveBeenCalledWith(
        'join-room',
        expect.objectContaining({ roomId: 'room-1', userId: 'hr-1' }),
      );
    });
  });

  it('keeps local camera visible during screen share, preserves mute on mic switch, omits legacy noise-filter mode, and renders chat links + senderId alignment', async () => {
    const audioTrack1 = createMockTrack('audio', 'a1');
    const audioTrack2 = createMockTrack('audio', 'a2');
    const videoTrack1 = createMockTrack('video', 'v1');
    const screenTrack = createMockTrack('video', 'screen-1');

    const getUserMedia = vi
      .fn()
      .mockResolvedValueOnce(createMockStream('local-init', [audioTrack1]))
      .mockResolvedValueOnce(createMockStream('local-mic-2', [audioTrack2]))
      .mockResolvedValueOnce(createMockStream('local-cam-1', [videoTrack1]));

    const getDisplayMedia = vi.fn(async () =>
      createMockStream('display-stream', [screenTrack]),
    );

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia,
        getDisplayMedia,
        enumerateDevices: vi.fn(async () => [
          { kind: 'audioinput', deviceId: 'mic-1', label: 'Mic 1' },
          { kind: 'audioinput', deviceId: 'mic-2', label: 'Mic 2' },
          { kind: 'audiooutput', deviceId: 'spk-1', label: 'Speaker 1' },
          { kind: 'videoinput', deviceId: 'cam-1', label: 'Cam HD' },
        ]),
      },
    });

    render(
      <MemoryRouter initialEntries={['/interview-room/room-1']}>
        <Routes>
          <Route path="/interview-room/:roomId" element={<InterviewRoomPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(mockSocket.emit).toHaveBeenCalledWith('join-room', expect.anything());
    });

    // Mute mic before opening Audio Settings and switching Microphone device
    fireEvent.click(screen.getByTitle('Tắt microphone'));
    fireEvent.click(screen.getByTitle('Cài đặt Âm thanh (Micro, Loa / Tai nghe)'));

    expect(screen.queryByText('Tiêu chuẩn (Lọc ồn)')).toBeNull();
    expect(screen.queryByText('Chế độ thu âm giọng nói')).toBeNull();

    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: 'mic-2' } });

    await waitFor(() => {
      expect(getUserMedia).toHaveBeenLastCalledWith({
        audio: expect.objectContaining({
          deviceId: { exact: 'mic-2' },
          noiseSuppression: { ideal: false },
          autoGainControl: { ideal: true },
          googAutoGainControl: true,
          googHighpassFilter: false,
          googTypingNoiseDetection: false,
        }),
      });
    });
    // Preserved mute state on newly created audio track
    expect(audioTrack2.enabled).toBe(false);

    // Enable camera explicitly before screen sharing
    fireEvent.click(screen.getByTitle('Bật camera'));
    await waitFor(() => {
      expect(mockSocket.emit).toHaveBeenCalledWith(
        'toggle-media',
        expect.objectContaining({ isCameraOff: false }),
      );
    });

    // Start Screen Share -> shared screen becomes hero while camera tile stays rendered
    // First simulate an existing remote peer so renegotiation offer emission is verified too
    const pcInstances: any[] = [];
    const basePeerCtor = (globalThis as any).RTCPeerConnection;
    (globalThis as any).RTCPeerConnection = vi.fn().mockImplementation((...args: any[]) => {
      const pc = basePeerCtor(...args);
      pcInstances.push(pc);
      return pc;
    });

    const roomUsersCb = socketHandlers['room-users']?.[0];
    expect(roomUsersCb).toBeDefined();
    await roomUsersCb({
      participants: [
        {
          socketId: 'sock-cand',
          userId: 'cand-99',
          userName: 'Ứng viên B',
          userRole: 'CANDIDATE',
          hasVideo: false,
          hasAudio: true,
          isMuted: false,
          isCameraOff: true,
          isScreenSharing: false,
        },
      ],
    });

    fireEvent.click(screen.getByTitle('Chia sẻ màn hình'));
    expect(
      await screen.findByText('Màn hình bạn đang chia sẻ'),
    ).toBeTruthy();
    expect(screen.getByText(/Nguyen Van A \(Tôi\)/)).toBeTruthy();

    // Critical regression check: renegotiated offer MUST synchronously carry isScreenSharing: true
    await waitFor(() => {
      expect(mockSocket.emit).toHaveBeenCalledWith(
        'offer',
        expect.objectContaining({
          toSocketId: 'sock-cand',
          fromUser: expect.objectContaining({
            isScreenSharing: true,
            screenStreamId: 'display-stream',
            screenTrackId: 'screen-1',
          }),
        }),
      );
    });

    // Critical regression check: stopping local share and receiving remote peer's screen offer renders remote screen + cameras
    fireEvent.click(screen.getByRole('button', { name: 'Dừng chia sẻ' }));
    await waitFor(() => {
      expect(mockSocket.emit).toHaveBeenCalledWith(
        'toggle-media',
        expect.objectContaining({ isScreenSharing: false }),
      );
    });
    const offerCb = socketHandlers['offer']?.[0];
    const toggledCb = socketHandlers['user-media-toggled']?.[0];
    expect(offerCb).toBeDefined();
    expect(toggledCb).toBeDefined();

    toggledCb({
      socketId: 'sock-cand',
      isScreenSharing: true,
      screenStreamId: 'cand-display-1',
      screenTrackId: 'cand-screen-track-1',
    });

    const remoteScreenTrack = createMockTrack('video', 'cand-screen-track-1');
    const remotePc = pcInstances[0];
    expect((globalThis as any).RTCPeerConnection).toHaveBeenCalledWith(
      expect.objectContaining({
        iceServers: expect.arrayContaining([
          expect.objectContaining({
            urls: expect.arrayContaining(['turn:turn.cloudflare.com:3478?transport=udp']),
            username: 'cf-ephemeral',
          }),
        ]),
      }),
    );
    remotePc.setRemoteDescription.mockImplementationOnce(async () => {
      remotePc.ontrack?.({
        track: remoteScreenTrack,
        streams: [createMockStream('cand-display-1', [remoteScreenTrack])],
      });
    });

    await offerCb({
      fromSocketId: 'sock-cand',
      offer: { type: 'offer', sdp: 'v=0\r\nm=audio 9 ...\r\nm=video 9 ...\r\n' },
      fromUser: {
        userId: 'cand-99',
        userName: 'Ứng viên B',
        userRole: 'CANDIDATE',
        hasVideo: false,
        isScreenSharing: true,
        screenStreamId: 'cand-display-1',
        screenTrackId: 'cand-screen-track-1',
      },
    });

    expect(await screen.findByText('Màn hình của Ứng viên B')).toBeTruthy();
    expect(screen.getByText(/Nguyen Van A \(Tôi\)/)).toBeTruthy();
    expect(screen.getByText(/Ứng viên B \(Ứng viên\)/)).toBeTruthy();

    // Open Chat and simulate incoming message from another user who shares same name (different senderId)
    fireEvent.click(screen.getByText('Trò chuyện'));
    const chatCb = socketHandlers['chat-message']?.[0];
    expect(chatCb).toBeDefined();
    chatCb({
      id: 'm1',
      senderId: 'cand-99',
      senderName: 'Nguyen Van A',
      senderRole: 'CANDIDATE',
      message: 'Portfolio https://github.com/candidate',
    });

    const link = await screen.findByRole('link', {
      name: 'https://github.com/candidate',
    });
    expect(link.getAttribute('href')).toBe('https://github.com/candidate');
    const wrapper = link.closest('.flex-col');
    expect(wrapper?.className).toContain('items-start');

    // Duplicate userId rejoining via user-joined evicts old stale socketId instead of creating 3 participants
    const userJoinedCb = socketHandlers['user-joined']?.[0];
    expect(userJoinedCb).toBeDefined();
    userJoinedCb({
      participant: {
        socketId: 'sock-cand-2',
        userId: 'cand-99',
        userName: 'Ứng viên B',
        userRole: 'CANDIDATE',
        hasVideo: false,
        hasAudio: true,
        isMuted: false,
        isCameraOff: true,
      },
    });
    await waitFor(() => {
      expect(remotePc.close).toHaveBeenCalled();
      expect(screen.getAllByText(/Ứng viên B \(Ứng viên\)/)).toHaveLength(1);
    });

    // Leaving room flushes leave-room and disconnects singleton interview socket immediately
    fireEvent.click(screen.getByRole('button', { name: /Kết thúc \/ Rời phòng/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Chỉ mình tôi rời phòng/i }));
    expect(mockSocket.emit).toHaveBeenCalledWith('leave-room');
    expect(mockDisconnectSocket).toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard?tab=calendar');
  });

  it('keeps camera hardware off on room entry, stops video track when toggled off, and re-acquires cleanly when turned back on', async () => {
    const audioTrack = createMockTrack('audio', 'a-cam');
    const videoTrack1 = createMockTrack('video', 'v-cam-1');
    const videoTrack2 = createMockTrack('video', 'v-cam-2');

    const getUserMedia = vi
      .fn()
      .mockResolvedValueOnce(createMockStream('init-audio-only', [audioTrack]))
      .mockResolvedValueOnce(createMockStream('cam-on-1', [videoTrack1]))
      .mockResolvedValueOnce(createMockStream('cam-on-2', [videoTrack2]));

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia,
        enumerateDevices: vi.fn(async () => [
          { kind: 'audioinput', deviceId: 'mic-1', label: 'Mic 1' },
          { kind: 'videoinput', deviceId: 'cam-1', label: 'Cam 1' },
          { kind: 'videoinput', deviceId: 'cam-2', label: 'Cam 2' },
        ]),
      },
    });

    const pcInstances: any[] = [];
    const basePeerCtor = (globalThis as any).RTCPeerConnection;
    (globalThis as any).RTCPeerConnection = vi.fn().mockImplementation((...args: any[]) => {
      const pc = basePeerCtor(...args);
      pcInstances.push(pc);
      return pc;
    });

    render(
      <MemoryRouter initialEntries={['/interview-room/room-1']}>
        <Routes>
          <Route path="/interview-room/:roomId" element={<InterviewRoomPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(mockSocket.emit).toHaveBeenCalledWith(
        'join-room',
        expect.objectContaining({
          roomId: 'room-1',
          hasVideo: false,
          isCameraOff: true,
        }),
      );
    });

    // Entering the room must NOT request video at all (LED stays OFF)
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: expect.any(Object),
      video: false,
    });

    // Connect a peer while camera is still off
    const roomUsersCb = socketHandlers['room-users']?.[0];
    await roomUsersCb({
      participants: [
        {
          socketId: 'sock-peer',
          userId: 'cand-2',
          userName: 'Ứng viên Test',
          userRole: 'CANDIDATE',
          hasVideo: false,
          hasAudio: true,
          isMuted: false,
          isCameraOff: true,
        },
      ],
    });
    const peerPc = pcInstances[0];
    expect(peerPc).toBeDefined();

    // Switching camera device while cam is OFF must NOT activate camera hardware
    fireEvent.click(screen.getByTitle('Cài đặt Âm thanh (Micro, Loa / Tai nghe)'));
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[selects.length - 1], { target: { value: 'cam-2' } });
    expect(getUserMedia).toHaveBeenCalledTimes(1);

    // Turning camera ON acquires video track, attaches to peer, and shows "Tắt camera" title
    fireEvent.click(screen.getByTitle('Bật camera'));
    await waitFor(() => {
      expect(screen.getByTitle('Tắt camera')).toBeTruthy();
    });
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(peerPc.addTrack).toHaveBeenCalledWith(videoTrack1, expect.any(Object));
    const camSender = peerPc.getSenders().find((s: any) => s.track === videoTrack1);
    expect(camSender).toBeDefined();

    // Turning camera OFF stops hardware video track (LED turns off) and clears peer sender track
    fireEvent.click(screen.getByTitle('Tắt camera'));
    await waitFor(() => {
      expect(screen.getByTitle('Bật camera')).toBeTruthy();
    });
    expect(videoTrack1.stop).toHaveBeenCalledTimes(1);
    expect(camSender.replaceTrack).toHaveBeenCalledWith(null);
    expect(mockSocket.emit).toHaveBeenCalledWith(
      'toggle-media',
      expect.objectContaining({ isCameraOff: true }),
    );

    // Turning camera back ON re-acquires fresh track and reuses existing camSender
    fireEvent.click(screen.getByTitle('Bật camera'));
    await waitFor(() => {
      expect(screen.getByTitle('Tắt camera')).toBeTruthy();
    });
    expect(getUserMedia).toHaveBeenCalledTimes(3);
    expect(camSender.replaceTrack).toHaveBeenCalledWith(videoTrack2);
  });
});
