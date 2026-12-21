import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Mic,
  MicOff,
  Video as VideoIcon,
  VideoOff,
  PhoneOff,
  Share2,
  MessageSquare,
  Users,
  ShieldCheck,
  Clock,
  Send,
  X,
  AlertCircle,
  Volume2,
  VolumeX,
  Settings,
  ChevronUp,
  Headphones,
  Pin,
  PinOff,
  Power,
  LogOut,
  AlertTriangle,
  Wifi,
  Monitor,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { useToast } from '../../context/ToastContext';
import { employerApi, InterviewRoundItem } from '../../lib/employerApi';
import {
  disconnectInterviewRoomSocket,
  getInterviewRoomSocket,
} from '../../lib/socket';
import {
  buildRtcConfiguration,
  getAudioConstraints,
  hasTurnRelayServer,
  isPolitePeer,
  segmentChatMessageWithLinks,
  tuneOpusSdp,
} from '../../lib/interviewRoomUtils';

interface ChatMessage {
  id?: string;
  senderId?: string;
  message: string;
  senderSocketId: string;
  senderName: string;
  senderRole: string;
  timestamp: string;
}

interface PeerInfo {
  socketId: string;
  userId: string;
  userName: string;
  userRole: string;
  hasVideo: boolean;
  hasAudio: boolean;
  isMuted: boolean;
  isCameraOff: boolean;
  isScreenSharing?: boolean;
  screenStreamId?: string | null;
  screenTrackId?: string | null;
  isSpeaking?: boolean;
  connectionState?: RTCIceConnectionState;
  stream?: MediaStream;
  screenStream?: MediaStream;
}

const INITIAL_RTC_CONFIG: RTCConfiguration = buildRtcConfiguration(
  import.meta.env.VITE_WEBRTC_ICE_SERVERS,
);

export default function InterviewRoomPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const { user, accessToken } = useAuth();
  const { error, info } = useToast();
  const navigate = useNavigate();

  const rtcConfigRef = useRef<RTCConfiguration>(INITIAL_RTC_CONFIG);
  const [turnEnabled, setTurnEnabled] = useState<boolean>(
    hasTurnRelayServer(INITIAL_RTC_CONFIG.iceServers),
  );
  const [p2pStalled, setP2pStalled] = useState(false);

  const [round, setRound] = useState<InterviewRoundItem | null>(null);
  const [userRoleInRoom, setUserRoleInRoom] = useState<'INTERVIEWER' | 'CANDIDATE'>('CANDIDATE');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [mediaPermissionError, setMediaPermissionError] = useState<string | null>(null);
  const [mediaRetryNonce, setMediaRetryNonce] = useState(0);

  // Local media state
  const [hasCamera, setHasCamera] = useState(true);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);

  // Audio / Video devices (Zoom-like selector)
  const [audioInputDevices, setAudioInputDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioOutputDevices, setAudioOutputDevices] = useState<MediaDeviceInfo[]>([]);
  const [videoInputDevices, setVideoInputDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState<string>('');
  const [selectedSpeakerId, setSelectedSpeakerId] = useState<string>('');
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [isAudioSettingsOpen, setIsAudioSettingsOpen] = useState(false);
  const [isTestingSpeaker, setIsTestingSpeaker] = useState(false);
  const [audioAutoplayBlocked, setAudioAutoplayBlocked] = useState(false);

  // Call duration
  const [callDuration, setCallDuration] = useState(0);

  // Pinning feature (Zoom / Google Meet spotlight)
  const [pinnedId, setPinnedId] = useState<string | null>(null);

  // End Meeting & Room Ended state
  const [isEndMeetingDialogOpen, setIsEndMeetingDialogOpen] = useState(false);
  const [isEndingMeeting, setIsEndingMeeting] = useState(false);
  const [isMeetingEndedModalOpen, setIsMeetingEndedModalOpen] = useState(false);
  const [meetingEndedData, setMeetingEndedData] = useState<{ endedBy?: string; message?: string } | null>(null);
  const [redirectCountdown, setRedirectCountdown] = useState(6);

  // Panels
  const [isChatOpen, setIsChatOpen] = useState(false);
  const isChatOpenRef = useRef(isChatOpen);
  useEffect(() => {
    isChatOpenRef.current = isChatOpen;
  }, [isChatOpen]);

  const [isParticipantsOpen, setIsParticipantsOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [unreadChatCount, setUnreadChatCount] = useState(0);

  // WebRTC Peer connections: socketId -> RTCPeerConnection
  const peersRef = useRef<{ [socketId: string]: RTCPeerConnection }>({});
  // Pending ICE candidates queue: socketId -> candidates[]
  const pendingIceCandidatesRef = useRef<{ [socketId: string]: RTCIceCandidateInit[] }>({});
  // Dedicated programmatic HTMLAudioElement for each remote participant
  const remoteAudioElementsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  // Dedicated MediaStream containing only audio tracks for each remote participant
  const remoteAudioStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  // Combined MediaStream for UI camera rendering
  const remoteCombinedStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  // Separate MediaStream for remote screen sharing (dual stream with camera)
  const remoteScreenStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  // Remote audio analyzers for speaking indicators
  const remoteAudioAnalysersRef = useRef<
    Map<string, { ctx: AudioContext; analyser: AnalyserNode; interval: any }>
  >(new Map());
  // Track separate RTCRtpSender for screen sharing and camera per peer so toggling camera stops hardware cleanly
  const screenSendersRef = useRef<Map<string, RTCRtpSender>>(new Map());
  const cameraSendersRef = useRef<Map<string, RTCRtpSender>>(new Map());
  const isTogglingCameraRef = useRef(false);
  // Perfect negotiation guards per peer
  const makingOfferRef = useRef<{ [socketId: string]: boolean }>({});
  const ignoreOfferRef = useRef<{ [socketId: string]: boolean }>({});
  // Clock drift offset: serverNow - Date.now()
  const serverClockOffsetRef = useRef<number>(0);

  // Remote streams: socketId -> PeerInfo
  const [remotePeers, setRemotePeers] = useState<{ [socketId: string]: PeerInfo }>({});
  const remotePeersRef = useRef<{ [socketId: string]: PeerInfo }>({});
  useEffect(() => {
    remotePeersRef.current = remotePeers;
  }, [remotePeers]);

  // Local media stream refs
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const localScreenVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenTrackRef = useRef<MediaStreamTrack | null>(null);
  const isStreamInitializedRef = useRef(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Socket
  const socketRef = useRef<any>(null);

  // Speaking indicator state
  const [isLocalSpeaking, setIsLocalSpeaking] = useState(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioIntervalRef = useRef<any>(null);
  const isSpeakingRef = useRef<boolean>(false);
  const lastSpeakingTimestampRef = useRef<number>(0);

  // Synchronized refs to avoid recreating callbacks and tearing down WebRTC room
  const isMicMutedRef = useRef(isMicMuted);
  useEffect(() => {
    isMicMutedRef.current = isMicMuted;
  }, [isMicMuted]);

  const isCameraOffRef = useRef(isCameraOff);
  useEffect(() => {
    isCameraOffRef.current = isCameraOff;
  }, [isCameraOff]);

  const hasCameraRef = useRef(hasCamera);
  useEffect(() => {
    hasCameraRef.current = hasCamera;
  }, [hasCamera]);

  const isScreenSharingRef = useRef(isScreenSharing);
  useEffect(() => {
    isScreenSharingRef.current = isScreenSharing;
  }, [isScreenSharing]);

  const selectedMicIdRef = useRef(selectedMicId);
  useEffect(() => {
    selectedMicIdRef.current = selectedMicId;
  }, [selectedMicId]);

  const selectedSpeakerIdRef = useRef(selectedSpeakerId);
  useEffect(() => {
    selectedSpeakerIdRef.current = selectedSpeakerId;
  }, [selectedSpeakerId]);

  const selectedCameraIdRef = useRef(selectedCameraId);
  useEffect(() => {
    selectedCameraIdRef.current = selectedCameraId;
  }, [selectedCameraId]);

  const displayStreamRef = useRef<MediaStream | null>(null);

  const userRef = useRef(user);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const userRoleInRoomRef = useRef(userRoleInRoom);
  useEffect(() => {
    userRoleInRoomRef.current = userRoleInRoom;
  }, [userRoleInRoom]);

  // Synchronize local camera video element strictly with local camera stream
  useEffect(() => {
    if (localVideoRef.current) {
      const targetStream = hasCamera && !isCameraOff ? localStreamRef.current : null;
      if (localVideoRef.current.srcObject !== targetStream) {
        localVideoRef.current.srcObject = targetStream;
      }
    }
  }, [hasCamera, isCameraOff, pinnedId]);

  // Synchronize local screen share preview video element strictly with display stream
  useEffect(() => {
    if (localScreenVideoRef.current) {
      const targetScreenStream = isScreenSharing
        ? displayStreamRef.current ||
          (screenTrackRef.current ? new MediaStream([screenTrackRef.current]) : null)
        : null;
      if (localScreenVideoRef.current.srcObject !== targetScreenStream) {
        localScreenVideoRef.current.srcObject = targetScreenStream;
      }
    }
  }, [isScreenSharing, pinnedId]);

  // Auto-scroll chat drawer when messages arrive or drawer opens
  useEffect(() => {
    if (isChatOpen && chatEndRef.current) {
      chatEndRef.current.scrollIntoView?.({ behavior: 'smooth' });
    }
  }, [chatMessages.length, isChatOpen]);

  const cleanupAudioDetection = useCallback(() => {
    if (audioIntervalRef.current) {
      clearInterval(audioIntervalRef.current);
      audioIntervalRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
  }, []);

  const cleanupRemoteAudioDetection = useCallback((socketId?: string) => {
    if (socketId) {
      const item = remoteAudioAnalysersRef.current.get(socketId);
      if (item) {
        if (item.interval) clearInterval(item.interval);
        if (item.ctx) item.ctx.close().catch(() => {});
        remoteAudioAnalysersRef.current.delete(socketId);
      }
    } else {
      remoteAudioAnalysersRef.current.forEach((item) => {
        if (item.interval) clearInterval(item.interval);
        if (item.ctx) item.ctx.close().catch(() => {});
      });
      remoteAudioAnalysersRef.current.clear();
    }
  }, []);

  const setupRemoteAudioDetection = useCallback(
    (socketId: string, stream: MediaStream) => {
      cleanupRemoteAudioDetection(socketId);
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.4;
        const source = ctx.createMediaStreamSource(stream);
        source.connect(analyser);
        const dataArray = new Uint8Array(analyser.frequencyBinCount);

        let isSpeaking = false;
        let lastSpeaking = 0;

        const interval = setInterval(() => {
          analyser.getByteFrequencyData(dataArray);
          const avg = dataArray.reduce((p, c) => p + c, 0) / dataArray.length;
          const now = Date.now();
          if (avg > 24) {
            lastSpeaking = now;
            if (!isSpeaking) {
              isSpeaking = true;
              setRemotePeers((prev) => {
                const peer = prev[socketId];
                if (!peer || peer.isSpeaking) return prev;
                return { ...prev, [socketId]: { ...peer, isSpeaking: true } };
              });
            }
          } else {
            if (isSpeaking && now - lastSpeaking > 350) {
              isSpeaking = false;
              setRemotePeers((prev) => {
                const peer = prev[socketId];
                if (!peer || !peer.isSpeaking) return prev;
                return { ...prev, [socketId]: { ...peer, isSpeaking: false } };
              });
            }
          }
        }, 100);

        remoteAudioAnalysersRef.current.set(socketId, { ctx, analyser, interval });
      } catch {
        // Ignore audio context error
      }
    },
    [cleanupRemoteAudioDetection],
  );

  // 1. Fetch Room details & verify permissions
  useEffect(() => {
    if (!roomId || !accessToken) return;

    let isMounted = true;
    setErrorMessage(null);
    setMediaPermissionError(null);
    employerApi
      .getInterviewRoom(roomId, accessToken)
      .then((data) => {
        if (!isMounted) return;
        const runtimeServers = Array.isArray(data.iceServers)
          ? data.iceServers
          : undefined;
        const nextConfig = buildRtcConfiguration(
          import.meta.env.VITE_WEBRTC_ICE_SERVERS,
          runtimeServers,
        );
        rtcConfigRef.current = nextConfig;
        setTurnEnabled(
          Boolean(data.turnEnabled) || hasTurnRelayServer(nextConfig.iceServers),
        );
        if (data.serverNow) {
          const serverMs = new Date(data.serverNow).getTime();
          if (!Number.isNaN(serverMs)) {
            serverClockOffsetRef.current = serverMs - Date.now();
          }
        }
        setRound(data.round);
        setUserRoleInRoom(data.userRoleInRoom);
        setIsLoading(false);
      })
      .catch((err) => {
        if (!isMounted) return;
        console.error('Lỗi truy cập phòng phỏng vấn', err);
        setErrorMessage(err?.message || 'Không thể truy cập phòng phỏng vấn này.');
        setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [roomId, accessToken]);

  // 2. Call duration timer
  useEffect(() => {
    const timer = setInterval(() => {
      setCallDuration((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // 2b. Auto-check scheduled endTime and close room when time expires
  useEffect(() => {
    if (!round?.scheduledEndAt) return;
    const checkEndTime = () => {
      const now = Date.now() + serverClockOffsetRef.current;
      const end = new Date(round.scheduledEndAt).getTime();
      if (now >= end && !isMeetingEndedModalOpen) {
        if (localStreamRef.current) {
          localStreamRef.current.getTracks().forEach((track) => track.stop());
        }
        if (displayStreamRef.current) {
          displayStreamRef.current.getTracks().forEach((track) => track.stop());
        }
        if (screenTrackRef.current) {
          screenTrackRef.current.stop();
        }
        cleanupAudioDetection();
        Object.values(peersRef.current).forEach((pc) => pc.close());
        peersRef.current = {};

        setMeetingEndedData({
          endedBy: 'Hệ thống TalentPulse',
          message:
            'Thời gian phỏng vấn theo lịch đã kết thúc. Phòng họp đã tự động đóng lại.',
        });
        setIsMeetingEndedModalOpen(true);
      }
    };

    const interval = setInterval(checkEndTime, 5000);
    return () => clearInterval(interval);
  }, [round?.scheduledEndAt, isMeetingEndedModalOpen, cleanupAudioDetection]);

  const formatDuration = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    if (h > 0) {
      return `${h.toString().padStart(2, '0')}:${m
        .toString()
        .padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // 3. Audio level detection for speaking indicator (throttled 100ms with hysteresis to avoid render thrashing)
  const setupAudioDetection = useCallback((stream: MediaStream) => {
    cleanupAudioDetection();
    try {
      const audioTrack = stream.getAudioTracks()[0];
      if (!audioTrack) return;

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;

      const audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      audioContextRef.current = audioCtx;

      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.4;
      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      audioIntervalRef.current = setInterval(() => {
        if (!localStreamRef.current || isMicMutedRef.current) {
          if (isSpeakingRef.current) {
            isSpeakingRef.current = false;
            setIsLocalSpeaking(false);
          }
          return;
        }

        analyser.getByteFrequencyData(dataArray);
        const average = dataArray.reduce((p, c) => p + c, 0) / dataArray.length;
        const now = Date.now();

        if (average > 28) {
          lastSpeakingTimestampRef.current = now;
          if (!isSpeakingRef.current) {
            isSpeakingRef.current = true;
            setIsLocalSpeaking(true);
          }
        } else {
          // Hold speaking indicator for 350ms so it doesn't flicker or re-render continuously
          if (isSpeakingRef.current && now - lastSpeakingTimestampRef.current > 350) {
            isSpeakingRef.current = false;
            setIsLocalSpeaking(false);
          }
        }
      }, 100);
    } catch {
      // Ignore audio context error
    }
  }, [cleanupAudioDetection]);

  // Enumerate Audio & Camera Devices (Zoom-like Device Picker)
  const enumerateMediaDevices = useCallback(async () => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      const devices = await navigator.mediaDevices.enumerateDevices();
      const mics = devices.filter((d) => d.kind === 'audioinput');
      const speakers = devices.filter((d) => d.kind === 'audiooutput');
      const cameras = devices.filter((d) => d.kind === 'videoinput');
      setAudioInputDevices(mics);
      setAudioOutputDevices(speakers);
      setVideoInputDevices(cameras);

      if (mics.length > 0 && !selectedMicIdRef.current) {
        setSelectedMicId(mics[0].deviceId);
      }
      if (speakers.length > 0 && !selectedSpeakerIdRef.current) {
        setSelectedSpeakerId(speakers[0].deviceId);
      }
      if (cameras.length > 0 && !selectedCameraIdRef.current) {
        setSelectedCameraId(cameras[0].deviceId);
      }
    } catch (err) {
      console.warn('Không thể liệt kê thiết bị âm thanh/hình ảnh:', err);
    }
  }, []);

  // Configure high-priority 128kbps Opus encoding on peer audio sender
  const applyAudioSenderParams = useCallback(async (pc: RTCPeerConnection) => {
    const audioSender =
      pc.getSenders().find((s) => s.track?.kind === 'audio') ||
      pc
        .getTransceivers()
        .find((t) => t.sender?.track?.kind === 'audio' || t.receiver?.track?.kind === 'audio')
        ?.sender;
    if (!audioSender) return;
    try {
      const params = audioSender.getParameters();
      if (params.encodings && params.encodings.length > 0) {
        params.encodings[0].maxBitrate = 128000;
        params.encodings[0].networkPriority = 'high';
        params.encodings[0].priority = 'high';
        await audioSender.setParameters(params);
      }
    } catch {
      // Browser may restrict updating sender parameters dynamically
    }
  }, []);

  // Select Audio Output (Speaker / Headphones)
  const handleSelectSpeaker = async (deviceId: string) => {
    setSelectedSpeakerId(deviceId);
    remoteAudioElementsRef.current.forEach((audioEl) => {
      if (audioEl && 'setSinkId' in audioEl) {
        (audioEl as any).setSinkId(deviceId).catch(console.warn);
      }
    });
  };

  // Select Audio Input (Microphone)
  const handleSelectMic = async (deviceId: string) => {
    setSelectedMicId(deviceId);
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        audio: getAudioConstraints(deviceId || undefined),
      });
      const newAudioTrack = newStream.getAudioTracks()[0];
      if (!newAudioTrack) return;

      // Preserve user's current mute toggle across device swaps
      newAudioTrack.enabled = !isMicMutedRef.current;

      if (localStreamRef.current) {
        const oldAudioTrack = localStreamRef.current.getAudioTracks()[0];
        if (oldAudioTrack) {
          localStreamRef.current.removeTrack(oldAudioTrack);
          oldAudioTrack.stop();
        }
        localStreamRef.current.addTrack(newAudioTrack);
      } else {
        localStreamRef.current = newStream;
      }

      for (const pc of Object.values(peersRef.current)) {
        const sender =
          pc.getSenders().find((s) => s.track?.kind === 'audio') ||
          pc
            .getTransceivers()
            .find((t) => t.sender?.track?.kind === 'audio' || t.receiver?.track?.kind === 'audio')
            ?.sender;
        if (sender) {
          await sender.replaceTrack(newAudioTrack);
          await applyAudioSenderParams(pc);
        }
      }

      setupAudioDetection(localStreamRef.current || newStream);
    } catch (err) {
      console.error('Lỗi khi đổi microphone', err);
      error('Không thể chuyển đổi microphone.');
    }
  };

  // Stop and detach all local camera video tracks so hardware camera LED turns off immediately
  const stopLocalCameraTracks = useCallback(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach((track) => {
        track.onended = null;
        track.stop();
        localStreamRef.current?.removeTrack(track);
      });
    }
  }, []);

  // Select Video Input (Camera)
  const handleSelectCamera = async (deviceId: string) => {
    setSelectedCameraId(deviceId);
    selectedCameraIdRef.current = deviceId;

    // Keep hardware camera turned off when user switches device while cam is off
    if (isCameraOffRef.current) {
      return;
    }

    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: {
          deviceId: deviceId ? { exact: deviceId } : undefined,
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 24, max: 30 },
        },
      });
      const newVideoTrack = newStream.getVideoTracks()[0];
      if (!newVideoTrack) return;

      if (isCameraOffRef.current || !localStreamRef.current) {
        newStream.getTracks().forEach((t) => t.stop());
        return;
      }

      setHasCamera(true);
      hasCameraRef.current = true;
      stopLocalCameraTracks();
      localStreamRef.current.addTrack(newVideoTrack);

      for (const [socketId, pc] of Object.entries(peersRef.current)) {
        const screenSender = screenSendersRef.current.get(socketId);
        const camSender =
          cameraSendersRef.current.get(socketId) ||
          pc.getSenders().find((s) => s !== screenSender && s.track?.kind === 'video') ||
          pc
            .getTransceivers()
            .find((t) => t.sender !== screenSender && t.receiver?.track?.kind === 'video')
            ?.sender;
        if (camSender) {
          cameraSendersRef.current.set(socketId, camSender);
          await camSender.replaceTrack(newVideoTrack);
        } else {
          const addedSender = pc.addTrack(newVideoTrack, localStreamRef.current);
          cameraSendersRef.current.set(socketId, addedSender);
        }
      }

      if (localVideoRef.current && localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
    } catch (err) {
      console.error('Lỗi khi đổi camera:', err);
      error('Không thể chuyển đổi thiết bị camera.');
    }
  };

  // Test Speaker (Play melodic chime like Zoom)
  const handleTestSpeaker = async () => {
    try {
      setIsTestingSpeaker(true);
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
      if (selectedSpeakerId && 'setSinkId' in audioCtx) {
        await (audioCtx as any).setSinkId(selectedSpeakerId).catch(() => {});
      }

      const now = audioCtx.currentTime;
      const notes = [523.25, 659.25, 783.99]; // C5, E5, G5
      notes.forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.15);
        gain.gain.setValueAtTime(0, now + idx * 0.15);
        gain.gain.linearRampToValueAtTime(0.2, now + idx * 0.15 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.15 + 0.3);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + idx * 0.15);
        osc.stop(now + idx * 0.15 + 0.35);
      });

      setTimeout(() => {
        setIsTestingSpeaker(false);
        audioCtx.close().catch(() => {});
      }, 900);
    } catch (err) {
      console.error('Lỗi khi kiểm tra loa:', err);
      setIsTestingSpeaker(false);
    }
  };

  // Unlock Audio if Browser Autoplay Policy Blocked
  const handleUnlockAudio = () => {
    remoteAudioElementsRef.current.forEach((el) => {
      el.play().catch(console.warn);
    });
    setAudioAutoplayBlocked(false);
  };

  // Auto unlock remote audio on user interaction
  useEffect(() => {
    const handleGlobalClickToUnblockAudio = () => {
      let anyBlocked = false;
      remoteAudioElementsRef.current.forEach((el) => {
        if (el.paused && el.srcObject) {
          el.play().catch(() => {
            anyBlocked = true;
          });
        }
      });
      if (!anyBlocked) {
        setAudioAutoplayBlocked(false);
      }
    };
    window.addEventListener('click', handleGlobalClickToUnblockAudio);
    return () => {
      window.removeEventListener('click', handleGlobalClickToUnblockAudio);
    };
  }, []);

  // 4. Initialize Local Media Stream (Microphone only on entry so camera LED stays off until user enables it)
  const initLocalStream = useCallback(async () => {
    if (isStreamInitializedRef.current && localStreamRef.current) {
      return localStreamRef.current;
    }

    setMediaPermissionError(null);
    let stream: MediaStream | null = null;
    const audioConstraints = getAudioConstraints(selectedMicIdRef.current || undefined);

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraints,
        video: false,
      });
    } catch (audioErr: any) {
      console.error('Không thể lấy microphone:', audioErr);
      const errName = audioErr?.name || '';
      const permissionMsg =
        errName === 'NotAllowedError' || errName === 'PermissionDeniedError'
          ? 'Trình duyệt đã từ chối quyền sử dụng Microphone. Phòng phỏng vấn yêu cầu bắt buộc có micro để trao đổi.'
          : errName === 'NotFoundError' || errName === 'DevicesNotFoundError'
          ? 'Không tìm thấy thiết bị Microphone. Vui lòng cắm micro hoặc tai nghe có mic rồi thử lại.'
          : 'Không thể kết nối Microphone. Vui lòng kiểm tra thiết bị và cấp quyền micro trong trình duyệt.';
      setMediaPermissionError(permissionMsg);
      error('Không thể kết nối micro. Vui lòng cấp quyền truy cập microphone trong trình duyệt.');
      return null;
    }

    const audioTrack = stream.getAudioTracks()[0];
    if (!audioTrack) {
      stream.getTracks().forEach((t) => t.stop());
      setMediaPermissionError('Không thu được tín hiệu từ Microphone. Vui lòng kiểm tra thiết bị và thử lại.');
      return null;
    }

    isStreamInitializedRef.current = true;
    localStreamRef.current = stream;
    isCameraOffRef.current = true;
    setIsCameraOff(true);
    hasCameraRef.current = true;
    setHasCamera(true);

    setupAudioDetection(stream);
    void enumerateMediaDevices();
    return stream;
  }, [error, enumerateMediaDevices, setupAudioDetection]);

  // Helper to drain pending ICE candidates safely without unhandled promise rejections
  const drainIceCandidates = (socketId: string, pc: RTCPeerConnection) => {
    const queued = pendingIceCandidatesRef.current[socketId] || [];
    for (const cand of queued) {
      Promise.resolve(pc.addIceCandidate(cand)).catch((err) => {
        if (!ignoreOfferRef.current[socketId]) {
          console.warn('Lỗi khi nạp queued ICE candidate', err);
        }
      });
    }
    delete pendingIceCandidatesRef.current[socketId];
  };

  // Shared helper to create, tune Opus SDP, set local description, and emit WebRTC offer
  const sendOfferToPeer = useCallback(
    async (targetSocketId: string, pc: RTCPeerConnection, iceRestart = false) => {
      const isPeerClosed = () =>
        pc.connectionState === 'closed' || (pc.signalingState as string) === 'closed';
      if (!socketRef.current || isPeerClosed()) return;
      makingOfferRef.current[targetSocketId] = true;
      try {
        const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
        const tunedOffer: RTCSessionDescriptionInit = {
          type: offer.type,
          sdp: tuneOpusSdp(offer.sdp || ''),
        };
        if (isPeerClosed()) return;
        await pc.setLocalDescription(tunedOffer);
        socketRef.current.emit('offer', {
          toSocketId: targetSocketId,
          offer: tunedOffer,
          fromUser: {
            userId: userRef.current?._id,
            userName: userRef.current?.name,
            userRole: userRoleInRoomRef.current,
            hasVideo: Boolean(
              !isCameraOffRef.current &&
                localStreamRef.current
                  ?.getVideoTracks()
                  .some((t) => t.readyState === 'live'),
            ),
            isScreenSharing: isScreenSharingRef.current,
            screenStreamId: displayStreamRef.current?.id || null,
            screenTrackId: screenTrackRef.current?.id || null,
          },
        });
      } catch (err) {
        console.warn('Lỗi khi tạo offer WebRTC', err);
      } finally {
        makingOfferRef.current[targetSocketId] = false;
      }
    },
    [],
  );

  // Trigger renegotiation or ICE restart for a single peer
  const renegotiatePeer = useCallback(
    async (targetSocketId: string, iceRestart = false) => {
      const pc = peersRef.current[targetSocketId];
      if (!pc || makingOfferRef.current[targetSocketId]) return;
      await sendOfferToPeer(targetSocketId, pc, iceRestart);
    },
    [sendOfferToPeer],
  );

  // 5. WebRTC Peer Connection Helper (Dual Stream: Camera + Screen Share separate)
  const createPeerConnection = useCallback(
    (targetSocketId: string) => {
      if (peersRef.current[targetSocketId]) {
        try {
          peersRef.current[targetSocketId].close();
        } catch {
          // Ignore
        }
      }
      screenSendersRef.current.delete(targetSocketId);
      cameraSendersRef.current.delete(targetSocketId);

      const pc = new RTCPeerConnection(rtcConfigRef.current);
      peersRef.current[targetSocketId] = pc;

      // Add local camera & mic tracks without overwriting camera when sharing screen
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          const sender = pc.addTrack(track, localStreamRef.current!);
          if (track.kind === 'video') {
            cameraSendersRef.current.set(targetSocketId, sender);
          }
        });
      }

      // If screen sharing is active, attach dedicated screen sender on top of camera
      if (screenTrackRef.current && screenTrackRef.current.readyState === 'live') {
        const displayStream = displayStreamRef.current || new MediaStream([screenTrackRef.current]);
        const screenSender = pc.addTrack(screenTrackRef.current, displayStream);
        screenSendersRef.current.set(targetSocketId, screenSender);
      }

      // Configure 128kbps high-priority Opus audio sender
      void applyAudioSenderParams(pc);

      const syncConnectionState = (state: RTCIceConnectionState) => {
        setRemotePeers((prev) => {
          const existing = prev[targetSocketId];
          if (!existing || existing.connectionState === state) return prev;
          return {
            ...prev,
            [targetSocketId]: { ...existing, connectionState: state },
          };
        });
      };

      pc.oniceconnectionstatechange = () => {
        const state = pc.iceConnectionState;
        syncConnectionState(state);
        if (state === 'failed') {
          void renegotiatePeer(targetSocketId, true);
        }
      };

      pc.onconnectionstatechange = () => {
        const connState = pc.connectionState;
        if (connState === 'connected') {
          syncConnectionState('connected');
        } else if (connState === 'failed') {
          syncConnectionState('failed');
          void renegotiatePeer(targetSocketId, true);
        }
      };

      // Handle ICE candidate
      pc.onicecandidate = (event) => {
        if (event.candidate && socketRef.current) {
          socketRef.current.emit('ice-candidate', {
            toSocketId: targetSocketId,
            candidate: event.candidate,
          });
        }
      };

      // Handle remote track received (isolate Audio, Camera Video, and Screen Share Video)
      pc.ontrack = (event) => {
        const track = event.track;

        // 1. Dedicated Audio Pipeline: isolate audio without forced fixed buffer clipping
        if (track.kind === 'audio') {
          let audioStream = remoteAudioStreamsRef.current.get(targetSocketId);
          if (!audioStream) {
            audioStream = new MediaStream();
            remoteAudioStreamsRef.current.set(targetSocketId, audioStream);
          }
          audioStream.getAudioTracks().forEach((t) => audioStream!.removeTrack(t));
          audioStream.addTrack(track);

          let audioEl = remoteAudioElementsRef.current.get(targetSocketId);
          if (!audioEl) {
            audioEl = new Audio();
            audioEl.autoplay = true;
            (audioEl as any).playsInline = true;
            remoteAudioElementsRef.current.set(targetSocketId, audioEl);
          }

          if (audioEl.srcObject !== audioStream) {
            audioEl.srcObject = audioStream;
          }

          if (selectedSpeakerIdRef.current && 'setSinkId' in audioEl) {
            (audioEl as any).setSinkId(selectedSpeakerIdRef.current).catch(() => {});
          }

          audioEl.play().catch((err) => {
            console.warn('Autoplay prevented by browser:', err);
            setAudioAutoplayBlocked(true);
          });

          track.onunmute = () => {
            audioEl?.play().catch(() => {});
          };

          // Run speaking meter only on audio track arrival
          setupRemoteAudioDetection(targetSocketId, audioStream);
        }

        // 2. Determine whether incoming video track is Camera or Screen Share
        const peerMeta = remotePeersRef.current[targetSocketId];
        const streamId = event.streams?.[0]?.id;
        const existingCamStream = remoteCombinedStreamsRef.current.get(targetSocketId);
        const existingCamTrack = existingCamStream?.getVideoTracks()[0];

        const matchesExplicitScreenIds = Boolean(
          (peerMeta?.screenTrackId && track.id === peerMeta.screenTrackId) ||
            (peerMeta?.screenStreamId && streamId === peerMeta.screenStreamId),
        );
        const isExtraVideoWhileSharing = Boolean(
          peerMeta?.isScreenSharing &&
            ((existingCamTrack && existingCamTrack.id !== track.id && existingCamTrack.readyState === 'live') ||
              peerMeta?.isCameraOff ||
              peerMeta?.hasVideo === false),
        );
        const isScreenTrack =
          track.kind === 'video' && (matchesExplicitScreenIds || isExtraVideoWhileSharing);

        if (isScreenTrack) {
          const screenStream = new MediaStream([track]);
          remoteScreenStreamsRef.current.set(targetSocketId, screenStream);

          track.onended = () => {
            remoteScreenStreamsRef.current.delete(targetSocketId);
            setRemotePeers((prev) => {
              const p = prev[targetSocketId];
              if (!p) return prev;
              const next = {
                ...prev,
                [targetSocketId]: { ...p, screenStream: undefined },
              };
              remotePeersRef.current = next;
              return next;
            });
          };

          setRemotePeers((prev) => {
            const peer = prev[targetSocketId];
            if (!peer) return prev;
            const next = {
              ...prev,
              [targetSocketId]: {
                ...peer,
                isScreenSharing: true,
                screenStream,
              },
            };
            remotePeersRef.current = next;
            return next;
          });
          return;
        }

        // 3. Camera Video + Audio metadata stream
        let combinedStream = remoteCombinedStreamsRef.current.get(targetSocketId);
        if (!combinedStream) {
          combinedStream = new MediaStream();
          remoteCombinedStreamsRef.current.set(targetSocketId, combinedStream);
        }

        if (track.kind === 'video') {
          combinedStream.getVideoTracks().forEach((t) => combinedStream!.removeTrack(t));
          combinedStream.addTrack(track);
        } else if (track.kind === 'audio') {
          combinedStream.getAudioTracks().forEach((t) => combinedStream!.removeTrack(t));
          combinedStream.addTrack(track);
        }

        setRemotePeers((prev) => {
          const peer = prev[targetSocketId];
          const updated: PeerInfo = peer
            ? {
                ...peer,
                stream: combinedStream,
                hasVideo: combinedStream!.getVideoTracks().length > 0,
                hasAudio: combinedStream!.getAudioTracks().length > 0,
              }
            : {
                socketId: targetSocketId,
                userId: '',
                userName: 'Thành viên',
                userRole: 'CANDIDATE',
                hasVideo: combinedStream!.getVideoTracks().length > 0,
                hasAudio: combinedStream!.getAudioTracks().length > 0,
                isMuted: false,
                isCameraOff: combinedStream!.getVideoTracks().length === 0,
                isScreenSharing: false,
                stream: combinedStream,
              };
          const next = { ...prev, [targetSocketId]: updated };
          remotePeersRef.current = next;
          return next;
        });
      };

      return pc;
    },
    [applyAudioSenderParams, renegotiatePeer, setupRemoteAudioDetection],
  );

  // 6. Connect Socket & Join Room
  useEffect(() => {
    if (!roomId || !user?._id || !round?._id) return;

    let socket: any = null;
    let isCancelled = false;

    const audioElsMap = remoteAudioElementsRef.current;
    const audioStreamsMap = remoteAudioStreamsRef.current;
    const combinedStreamsMap = remoteCombinedStreamsRef.current;
    const screenStreamsMap = remoteScreenStreamsRef.current;
    const screenSendersMap = screenSendersRef.current;
    const cameraSendersMap = cameraSendersRef.current;

    const clearRemoteMaps = () => {
      audioElsMap.forEach((el) => {
        el.pause();
        el.srcObject = null;
      });
      audioElsMap.clear();
      audioStreamsMap.clear();
      combinedStreamsMap.clear();
      screenStreamsMap.clear();
      screenSendersMap.clear();
      cameraSendersMap.clear();
    };

    const removePeerResources = (targetSocketId: string) => {
      if (peersRef.current[targetSocketId]) {
        peersRef.current[targetSocketId].close();
        delete peersRef.current[targetSocketId];
      }
      delete makingOfferRef.current[targetSocketId];
      delete ignoreOfferRef.current[targetSocketId];
      delete pendingIceCandidatesRef.current[targetSocketId];
      screenSendersMap.delete(targetSocketId);
      cameraSendersMap.delete(targetSocketId);
      cleanupRemoteAudioDetection(targetSocketId);
      const audioEl = audioElsMap.get(targetSocketId);
      if (audioEl) {
        audioEl.pause();
        audioEl.srcObject = null;
        audioElsMap.delete(targetSocketId);
      }
      audioStreamsMap.delete(targetSocketId);
      combinedStreamsMap.delete(targetSocketId);
      screenStreamsMap.delete(targetSocketId);
      setPinnedId((prev) =>
        prev === targetSocketId || prev === `screen:${targetSocketId}` ? null : prev,
      );
    };

    // Immediately notify gateway & release hardware media if user closes tab / reloads browser
    const handlePageLeave = () => {
      try {
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = null;
        }
        if (localStreamRef.current) {
          localStreamRef.current.getTracks().forEach((track) => track.stop());
          localStreamRef.current = null;
        }
        if (displayStreamRef.current) {
          displayStreamRef.current.getTracks().forEach((track) => track.stop());
          displayStreamRef.current = null;
        }
        if (socketRef.current) {
          socketRef.current.emit('leave-room');
        }
        Object.values(peersRef.current).forEach((pc) => pc.close());
        peersRef.current = {};
        disconnectInterviewRoomSocket();
      } catch {
        // Ignore teardown errors during page unload
      }
    };
    window.addEventListener('pagehide', handlePageLeave);
    window.addEventListener('beforeunload', handlePageLeave);

    const handleConnect = () => {
      const currentStream = localStreamRef.current;
      if (!socket || !currentStream) return;
      const hasLiveVideo = Boolean(
        !isCameraOffRef.current &&
          currentStream.getVideoTracks().some((t) => t.readyState === 'live'),
      );
      socket.emit('join-room', {
        roomId,
        userId: user._id,
        userName: user.name,
        userRole: userRoleInRoomRef.current,
        hasVideo: hasLiveVideo,
        isCameraOff: !hasLiveVideo,
        hasAudio: currentStream.getAudioTracks().length > 0,
        isScreenSharing: isScreenSharingRef.current,
        screenStreamId: displayStreamRef.current?.id || null,
        screenTrackId: screenTrackRef.current?.id || null,
      });
    };

    initLocalStream().then((stream) => {
      if (!stream) return;
      if (isCancelled) {
        stream.getTracks().forEach((t) => t.stop());
        if (localStreamRef.current === stream) {
          localStreamRef.current = null;
        }
        isStreamInitializedRef.current = false;
        return;
      }

      socket = getInterviewRoomSocket();
      socketRef.current = socket;

      // Always register connect listener so socket reconnects rejoin room automatically
      socket.on('connect', handleConnect);
      if (socket.connected) {
        handleConnect();
      }

      // Receive existing participants & optional ephemeral room chat history when joined
      socket.on(
        'room-users',
        async ({
          participants,
          chatHistory,
          serverNow,
        }: {
          participants: any[];
          chatHistory?: ChatMessage[];
          serverNow?: string;
        }) => {
          if (serverNow) {
            const serverMs = new Date(serverNow).getTime();
            if (!Number.isNaN(serverMs)) {
              serverClockOffsetRef.current = serverMs - Date.now();
            }
          }
          if (Array.isArray(chatHistory) && chatHistory.length > 0) {
            setChatMessages(chatHistory);
          }

          // Deduplicate by userId and exclude self so stale sockets never linger
          const dedupedByUser = new Map<string, PeerInfo>();
          for (const p of participants || []) {
            if (!p?.socketId || p.socketId === socket?.id) continue;
            const key = p.userId || p.socketId;
            dedupedByUser.set(key, p);
          }

          const peersMap: { [socketId: string]: PeerInfo } = {};
          for (const p of dedupedByUser.values()) {
            peersMap[p.socketId] = p;
          }

          for (const existingSocketId of Object.keys(peersRef.current)) {
            if (!peersMap[existingSocketId]) {
              removePeerResources(existingSocketId);
            }
          }

          remotePeersRef.current = peersMap;
          setRemotePeers(peersMap);

          for (const p of Object.values(peersMap)) {
            const pc = createPeerConnection(p.socketId);
            if (p.isScreenSharing) {
              setPinnedId(`screen:${p.socketId}`);
            }
            await sendOfferToPeer(p.socketId, pc);
          }
        },
      );

      // Another user joined (evict any stale socket belonging to same userId)
      socket.on('user-joined', ({ participant }: { participant: any }) => {
        if (!participant?.socketId || participant.socketId === socket?.id) return;

        for (const [oldSocketId, existing] of Object.entries(remotePeersRef.current)) {
          if (
            oldSocketId !== participant.socketId &&
            participant.userId &&
            existing.userId === participant.userId
          ) {
            removePeerResources(oldSocketId);
          }
        }

        if (participant.isScreenSharing) {
          setPinnedId(`screen:${participant.socketId}`);
        }
        setRemotePeers((prev) => {
          const next: { [socketId: string]: PeerInfo } = {};
          for (const [sid, existing] of Object.entries(prev)) {
            if (
              sid !== participant.socketId &&
              participant.userId &&
              existing.userId === participant.userId
            ) {
              continue;
            }
            next[sid] = existing;
          }
          next[participant.socketId] = participant;
          remotePeersRef.current = next;
          return next;
        });
      });

      // Receive offer (Perfect Negotiation + pre-sync screen metadata before setRemoteDescription)
      socket.on('offer', async ({ fromSocketId, offer, fromUser }: any) => {
        let pc = peersRef.current[fromSocketId];
        if (!pc) {
          pc = createPeerConnection(fromSocketId);
        }

        const existingPeer = remotePeersRef.current[fromSocketId];
        const nextPeerMeta: PeerInfo = {
          ...(existingPeer || {
            socketId: fromSocketId,
            userId: fromUser?.userId || '',
            userName: fromUser?.userName || 'Thành viên',
            userRole: fromUser?.userRole || 'CANDIDATE',
            hasVideo: fromUser?.hasVideo ?? true,
            hasAudio: true,
            isMuted: false,
            isCameraOff: false,
          }),
          userId: fromUser?.userId || existingPeer?.userId || '',
          userName: fromUser?.userName || existingPeer?.userName || 'Thành viên',
          userRole: fromUser?.userRole || existingPeer?.userRole || 'CANDIDATE',
          hasVideo: fromUser?.hasVideo ?? existingPeer?.hasVideo ?? true,
          isScreenSharing:
            fromUser?.isScreenSharing !== undefined
              ? fromUser.isScreenSharing
              : (existingPeer?.isScreenSharing ?? false),
          screenStreamId:
            fromUser?.screenStreamId !== undefined
              ? fromUser.screenStreamId
              : existingPeer?.screenStreamId,
          screenTrackId:
            fromUser?.screenTrackId !== undefined
              ? fromUser.screenTrackId
              : existingPeer?.screenTrackId,
        };
        if (fromUser?.isScreenSharing === false) {
          screenStreamsMap.delete(fromSocketId);
          nextPeerMeta.screenStream = undefined;
        }
        remotePeersRef.current = {
          ...remotePeersRef.current,
          [fromSocketId]: nextPeerMeta,
        };

        try {
          const polite = isPolitePeer(socket?.id, fromSocketId);
          const offerCollision =
            makingOfferRef.current[fromSocketId] || pc.signalingState !== 'stable';
          ignoreOfferRef.current[fromSocketId] = !polite && offerCollision;
          if (ignoreOfferRef.current[fromSocketId]) {
            return;
          }

          if (pc.signalingState === 'have-local-offer' && polite) {
            try {
              await pc.setLocalDescription({ type: 'rollback' });
            } catch {
              // Ignore rollback failure on older stacks
            }
          }

          if (fromUser?.isScreenSharing === true && !existingPeer?.isScreenSharing) {
            setPinnedId(`screen:${fromSocketId}`);
          } else if (fromUser?.isScreenSharing === false) {
            setPinnedId((prev) =>
              prev === `screen:${fromSocketId}` ? null : prev,
            );
          }

          await pc.setRemoteDescription(offer);
          drainIceCandidates(fromSocketId, pc);

          const answer = await pc.createAnswer();
          const tunedAnswer: RTCSessionDescriptionInit = {
            type: answer.type,
            sdp: tuneOpusSdp(answer.sdp || ''),
          };
          await pc.setLocalDescription(tunedAnswer);

          socket.emit('answer', {
            toSocketId: fromSocketId,
            answer: tunedAnswer,
          });

          setRemotePeers((prev) => {
            const latest = prev[fromSocketId];
            const merged = {
              ...nextPeerMeta,
              ...latest,
              userId: nextPeerMeta.userId,
              userName: nextPeerMeta.userName,
              userRole: nextPeerMeta.userRole,
              hasVideo: nextPeerMeta.hasVideo,
              isScreenSharing: nextPeerMeta.isScreenSharing,
              screenStreamId: nextPeerMeta.screenStreamId,
              screenTrackId: nextPeerMeta.screenTrackId,
              stream: latest?.stream ?? nextPeerMeta.stream,
              screenStream:
                fromUser?.isScreenSharing === false
                  ? undefined
                  : (screenStreamsMap.get(fromSocketId) ??
                    latest?.screenStream ??
                    nextPeerMeta.screenStream),
            };
            const next = { ...prev, [fromSocketId]: merged };
            remotePeersRef.current = next;
            return next;
          });

          // If we hold more active video senders (e.g. shared screen / camera) than m=video lines in remote offer
          // (e.g. audio-only joiner connecting late), initiate a follow-up offer so those video tracks negotiate cleanly.
          const offeredVideoLines = (offer?.sdp?.match(/^m=video\b/gm) || []).length;
          const activeVideoSenders = pc
            .getSenders()
            .filter((s) => s.track?.kind === 'video' && s.track.readyState === 'live')
            .length;
          if (activeVideoSenders > offeredVideoLines) {
            void renegotiatePeer(fromSocketId);
          }
        } catch (err) {
          console.error('Lỗi khi xử lý offer', err);
        }
      });

      // Receive answer
      socket.on('answer', async ({ fromSocketId, answer }: any) => {
        const pc = peersRef.current[fromSocketId];
        if (pc && pc.signalingState === 'have-local-offer') {
          try {
            await pc.setRemoteDescription(answer);
            drainIceCandidates(fromSocketId, pc);
          } catch (err) {
            console.error('Lỗi khi xử lý answer', err);
          }
        }
      });

      // Receive ICE candidate
      socket.on('ice-candidate', async ({ fromSocketId, candidate }: any) => {
        if (!candidate) return;
        const pc = peersRef.current[fromSocketId];
        if (pc && pc.remoteDescription && pc.remoteDescription.type) {
          try {
            await pc.addIceCandidate(candidate);
          } catch (err) {
            if (!ignoreOfferRef.current[fromSocketId]) {
              console.error('Lỗi khi thêm ICE candidate', err);
            }
          }
        } else {
          if (!pendingIceCandidatesRef.current[fromSocketId]) {
            pendingIceCandidatesRef.current[fromSocketId] = [];
          }
          pendingIceCandidatesRef.current[fromSocketId].push(candidate);
        }
      });

      // Remote user media toggled
      socket.on(
        'user-media-toggled',
        ({ socketId, isMuted, isCameraOff, isScreenSharing, screenStreamId, screenTrackId }: any) => {
          if (isScreenSharing === true) {
            setPinnedId(`screen:${socketId}`);
          } else if (isScreenSharing === false) {
            screenStreamsMap.delete(socketId);
            setPinnedId((prev) =>
              prev === `screen:${socketId}` || prev === socketId ? null : prev,
            );
          }

          setRemotePeers((prev) => {
            const peer = prev[socketId];
            if (!peer) return prev;
            const updated: PeerInfo = {
              ...peer,
              isMuted: isMuted !== undefined ? isMuted : peer.isMuted,
              isCameraOff: isCameraOff !== undefined ? isCameraOff : peer.isCameraOff,
              isScreenSharing:
                isScreenSharing !== undefined ? isScreenSharing : peer.isScreenSharing,
              screenStreamId:
                screenStreamId !== undefined ? screenStreamId : peer.screenStreamId,
              screenTrackId:
                screenTrackId !== undefined ? screenTrackId : peer.screenTrackId,
              screenStream:
                isScreenSharing === false
                  ? undefined
                  : (screenStreamsMap.get(socketId) ?? peer.screenStream),
            };
            const next = { ...prev, [socketId]: updated };
            remotePeersRef.current = next;
            return next;
          });
        },
      );

      // In-room chat message
      socket.on('chat-message', (chatMsg: ChatMessage) => {
        setChatMessages((prev) => [...prev, chatMsg]);
        if (!isChatOpenRef.current) {
          setUnreadChatCount((prev) => prev + 1);
        }
      });

      // User left
      socket.on('user-left', ({ socketId }: any) => {
        removePeerResources(socketId);
        setRemotePeers((prev) => {
          const clone = { ...prev };
          delete clone[socketId];
          remotePeersRef.current = clone;
          return clone;
        });
      });

      // Premature / unauthorized / unconfirmed join attempt blocked by gateway
      socket.on('room-access-denied', ({ message }: any) => {
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = null;
        }
        if (localStreamRef.current) {
          localStreamRef.current.getTracks().forEach((track) => track.stop());
          localStreamRef.current = null;
        }
        isStreamInitializedRef.current = false;
        if (displayStreamRef.current) {
          displayStreamRef.current.getTracks().forEach((track) => track.stop());
        }
        if (screenTrackRef.current) {
          screenTrackRef.current.stop();
        }
        cleanupAudioDetection();
        cleanupRemoteAudioDetection();
        setErrorMessage(
          message || 'Chưa đến giờ phỏng vấn hoặc phòng phỏng vấn chưa khả dụng.',
        );
      });

      // Room ended by HR
      socket.on('room-ended', ({ endedBy, message }: any) => {
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = null;
        }
        if (localStreamRef.current) {
          localStreamRef.current.getTracks().forEach((track) => track.stop());
          localStreamRef.current = null;
        }
        isStreamInitializedRef.current = false;
        if (displayStreamRef.current) {
          displayStreamRef.current.getTracks().forEach((track) => track.stop());
        }
        if (screenTrackRef.current) {
          screenTrackRef.current.stop();
        }
        cleanupAudioDetection();
        cleanupRemoteAudioDetection();
        clearRemoteMaps();

        Object.values(peersRef.current).forEach((pc) => pc.close());
        peersRef.current = {};

        setMeetingEndedData({
          endedBy: endedBy || 'Người phỏng vấn (HR)',
          message: message || 'Buổi phỏng vấn đã được người phỏng vấn kết thúc.',
        });
        setIsMeetingEndedModalOpen(true);
      });
    });

    return () => {
      isCancelled = true;
      window.removeEventListener('pagehide', handlePageLeave);
      window.removeEventListener('beforeunload', handlePageLeave);
      cleanupAudioDetection();
      cleanupRemoteAudioDetection();
      clearRemoteMaps();

      if (screenTrackRef.current) {
        screenTrackRef.current.onended = null;
        screenTrackRef.current.stop();
        screenTrackRef.current = null;
      }
      if (displayStreamRef.current) {
        displayStreamRef.current.getTracks().forEach((track) => track.stop());
        displayStreamRef.current = null;
      }

      if (socket) {
        socket.emit('leave-room');
        socket.off('connect', handleConnect);
        socket.off('room-users');
        socket.off('user-joined');
        socket.off('offer');
        socket.off('answer');
        socket.off('ice-candidate');
        socket.off('user-media-toggled');
        socket.off('chat-message');
        socket.off('user-left');
        socket.off('room-access-denied');
        socket.off('room-ended');
      }
      disconnectInterviewRoomSocket();

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = null;
      }
      if (localScreenVideoRef.current) {
        localScreenVideoRef.current.srcObject = null;
      }
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => track.stop());
        localStreamRef.current = null;
        isStreamInitializedRef.current = false;
      }

      Object.values(peersRef.current).forEach((pc) => pc.close());
      peersRef.current = {};
      remotePeersRef.current = {};
    };
  }, [
    roomId,
    user?._id,
    user?.name,
    round?._id,
    mediaRetryNonce,
    initLocalStream,
    createPeerConnection,
    sendOfferToPeer,
    renegotiatePeer,
    cleanupAudioDetection,
    cleanupRemoteAudioDetection,
  ]);

  // Helper to renegotiate SDP offers across all peers (e.g. dual screen share added/removed)
  const renegotiateWithPeers = useCallback(async () => {
    for (const targetSocketId of Object.keys(peersRef.current)) {
      await renegotiatePeer(targetSocketId);
    }
  }, [renegotiatePeer]);

  // Stop screen sharing without disturbing local or remote camera streams
  const stopScreenSharing = useCallback(async () => {
    isScreenSharingRef.current = false;
    if (screenTrackRef.current) {
      screenTrackRef.current.onended = null;
      screenTrackRef.current.stop();
      screenTrackRef.current = null;
    }
    if (displayStreamRef.current) {
      displayStreamRef.current.getTracks().forEach((track) => track.stop());
      displayStreamRef.current = null;
    }

    setIsScreenSharing(false);
    setPinnedId((prev) => (prev === 'screen:local' || prev === 'local' ? null : prev));

    if (localScreenVideoRef.current) {
      localScreenVideoRef.current.srcObject = null;
    }

    for (const [socketId, pc] of Object.entries(peersRef.current)) {
      const screenSender = screenSendersRef.current.get(socketId);
      if (screenSender) {
        try {
          pc.removeTrack(screenSender);
        } catch {
          await screenSender.replaceTrack(null).catch(() => {});
        }
        screenSendersRef.current.delete(socketId);
      }
    }

    if (socketRef.current) {
      socketRef.current.emit('toggle-media', {
        isScreenSharing: false,
        screenStreamId: null,
        screenTrackId: null,
      });
    }

    await renegotiateWithPeers();
  }, [renegotiateWithPeers]);

  // Toggle Microphone
  const handleToggleMic = () => {
    if (!localStreamRef.current) return;
    const audioTrack = localStreamRef.current.getAudioTracks()[0];
    if (audioTrack) {
      const nextMuted = !isMicMuted;
      isMicMutedRef.current = nextMuted;
      audioTrack.enabled = !nextMuted;
      setIsMicMuted(nextMuted);

      if (socketRef.current) {
        socketRef.current.emit('toggle-media', {
          isMuted: nextMuted,
          isScreenSharing: isScreenSharingRef.current,
        });
      }
    }
  };

  // Toggle Camera (physically stop track when off so webcam LED turns off immediately)
  const handleToggleCamera = async () => {
    if (isTogglingCameraRef.current || !localStreamRef.current) return;

    if (!isCameraOffRef.current) {
      isCameraOffRef.current = true;
      setIsCameraOff(true);
      stopLocalCameraTracks();

      for (const [socketId, pc] of Object.entries(peersRef.current)) {
        const screenSender = screenSendersRef.current.get(socketId);
        const camSender =
          cameraSendersRef.current.get(socketId) ||
          pc.getSenders().find((s) => s !== screenSender && s.track?.kind === 'video');
        if (camSender) {
          cameraSendersRef.current.set(socketId, camSender);
          await camSender.replaceTrack(null).catch(() => {});
        }
      }

      if (socketRef.current) {
        socketRef.current.emit('toggle-media', {
          isCameraOff: true,
          isScreenSharing: isScreenSharingRef.current,
        });
      }
      return;
    }

    if (!hasCameraRef.current) {
      info('Thiết bị của bạn không có camera');
      return;
    }

    isTogglingCameraRef.current = true;
    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: {
          deviceId: selectedCameraIdRef.current
            ? { exact: selectedCameraIdRef.current }
            : undefined,
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 24, max: 30 },
        },
      });
      const newVideoTrack = camStream.getVideoTracks()[0];
      if (!newVideoTrack) return;

      if (!localStreamRef.current) {
        camStream.getTracks().forEach((t) => t.stop());
        return;
      }

      stopLocalCameraTracks();
      newVideoTrack.onended = () => {
        if (!isCameraOffRef.current) {
          isCameraOffRef.current = true;
          setIsCameraOff(true);
          stopLocalCameraTracks();
          socketRef.current?.emit('toggle-media', {
            isCameraOff: true,
            isScreenSharing: isScreenSharingRef.current,
          });
        }
      };
      localStreamRef.current.addTrack(newVideoTrack);

      hasCameraRef.current = true;
      setHasCamera(true);
      isCameraOffRef.current = false;
      setIsCameraOff(false);

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }

      let needsRenegotiation = false;
      for (const [socketId, pc] of Object.entries(peersRef.current)) {
        const screenSender = screenSendersRef.current.get(socketId);
        const camSender =
          cameraSendersRef.current.get(socketId) ||
          pc.getSenders().find((s) => s !== screenSender && s.track?.kind === 'video') ||
          pc
            .getTransceivers()
            .find((t) => t.sender !== screenSender && t.receiver?.track?.kind === 'video')
            ?.sender;
        if (camSender) {
          cameraSendersRef.current.set(socketId, camSender);
          await camSender.replaceTrack(newVideoTrack);
        } else {
          const addedSender = pc.addTrack(newVideoTrack, localStreamRef.current);
          cameraSendersRef.current.set(socketId, addedSender);
          needsRenegotiation = true;
        }
      }

      if (socketRef.current) {
        socketRef.current.emit('toggle-media', {
          isCameraOff: false,
          isScreenSharing: isScreenSharingRef.current,
        });
      }

      if (needsRenegotiation) {
        await renegotiateWithPeers();
      }
      void enumerateMediaDevices();
    } catch (camErr: any) {
      const errName = camErr?.name || '';
      if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        hasCameraRef.current = false;
        setHasCamera(false);
        info('Thiết bị của bạn không có camera');
      } else {
        error(
          'Trình duyệt đã từ chối quyền sử dụng Camera hoặc camera đang bận ở ứng dụng khác.',
        );
      }
    } finally {
      isTogglingCameraRef.current = false;
    }
  };

  // Screen Share Toggle (Dual Stream: keep Camera active alongside Screen Share)
  const handleToggleScreenShare = async () => {
    if (isScreenSharing) {
      await stopScreenSharing();
    } else {
      try {
        const displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 30 } },
          audio: false,
        });
        const screenTrack = displayStream.getVideoTracks()[0];
        if (!screenTrack) return;

        try {
          if ('contentHint' in screenTrack) {
            screenTrack.contentHint = 'detail';
          }
        } catch {
          // Safe fallback when browser restricts contentHint
        }

        isScreenSharingRef.current = true;
        screenTrackRef.current = screenTrack;
        displayStreamRef.current = displayStream;
        setIsScreenSharing(true);
        setPinnedId('screen:local');
        if (localScreenVideoRef.current) {
          localScreenVideoRef.current.srcObject = displayStream;
        }
        screenTrack.onended = () => {
          void stopScreenSharing();
        };

        for (const [socketId, pc] of Object.entries(peersRef.current)) {
          const existingScreenSender = screenSendersRef.current.get(socketId);
          if (existingScreenSender) {
            try {
              pc.removeTrack(existingScreenSender);
            } catch {
              await existingScreenSender.replaceTrack(null).catch(() => {});
            }
          }
          const sender = pc.addTrack(screenTrack, displayStream);
          screenSendersRef.current.set(socketId, sender);
        }

        if (socketRef.current) {
          socketRef.current.emit('toggle-media', {
            isScreenSharing: true,
            screenStreamId: displayStream.id,
            screenTrackId: screenTrack.id,
          });
        }

        await renegotiateWithPeers();
      } catch (err: any) {
        if (err.name !== 'NotAllowedError') {
          console.warn('Hủy chia sẻ màn hình', err);
        }
      }
    }
  };

  // Send Chat message
  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || !socketRef.current || !roomId) return;

    socketRef.current.emit('chat-message', {
      roomId,
      message: chatInput.trim(),
      senderId: user?._id,
      senderName: user?.name || 'Thành viên',
      senderRole: userRoleInRoom,
    });
    setChatInput('');
  };

  // Leave room (flush leave-room & release socket/media synchronously before route navigation)
  const handleLeaveRoom = useCallback(() => {
    try {
      if (socketRef.current) {
        socketRef.current.emit('leave-room');
      }
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = null;
      }
      if (localScreenVideoRef.current) {
        localScreenVideoRef.current.srcObject = null;
      }
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => track.stop());
        localStreamRef.current = null;
        isStreamInitializedRef.current = false;
      }
      if (displayStreamRef.current) {
        displayStreamRef.current.getTracks().forEach((track) => track.stop());
        displayStreamRef.current = null;
      }
      if (screenTrackRef.current) {
        screenTrackRef.current.onended = null;
        screenTrackRef.current.stop();
        screenTrackRef.current = null;
      }
      cleanupAudioDetection();
      cleanupRemoteAudioDetection();
      Object.values(peersRef.current).forEach((pc) => pc.close());
      peersRef.current = {};
      remotePeersRef.current = {};
      disconnectInterviewRoomSocket();
    } catch {
      // Safe teardown before navigation
    }

    if (
      userRoleInRoom === 'INTERVIEWER' ||
      user?.role === 'HR' ||
      user?.role === 'ADMIN'
    ) {
      navigate('/dashboard?tab=calendar');
    } else {
      navigate('/applied-jobs');
    }
  }, [cleanupAudioDetection, cleanupRemoteAudioDetection, navigate, user?.role, userRoleInRoom]);

  // Redirect countdown when meeting room error happens (closed / doesn't exist)
  useEffect(() => {
    if (errorMessage) {
      const timer = setInterval(() => {
        setRedirectCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(timer);
            handleLeaveRoom();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [errorMessage, handleLeaveRoom]);

  // HR ends meeting room for all participants
  const handleEndMeetingForAll = async () => {
    if (!roomId || !accessToken) return;
    try {
      setIsEndingMeeting(true);
      await employerApi.endInterviewRoom(roomId, accessToken);
      if (socketRef.current) {
        socketRef.current.emit('end-room', { roomId });
      }
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (displayStreamRef.current) {
        displayStreamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (screenTrackRef.current) {
        screenTrackRef.current.stop();
      }
      cleanupAudioDetection();
      cleanupRemoteAudioDetection();
      disconnectInterviewRoomSocket();
      navigate('/dashboard?tab=calendar');
    } catch (err: any) {
      console.error('Lỗi khi kết thúc cuộc họp:', err);
      error(err?.message || 'Không thể kết thúc cuộc họp.');
      setIsEndingMeeting(false);
      setIsEndMeetingDialogOpen(false);
    }
  };

  const remotePeerList = Object.values(remotePeers);
  const isAnyPeerConnected = remotePeerList.some(
    (p) => p.connectionState === 'connected' || p.connectionState === 'completed',
  );
  const hasFailedPeer = remotePeerList.some((p) => p.connectionState === 'failed');

  useEffect(() => {
    if (remotePeerList.length === 0 || isAnyPeerConnected) {
      setP2pStalled(false);
      return;
    }
    if (hasFailedPeer) {
      setP2pStalled(true);
      return;
    }
    const timer = setTimeout(() => {
      setP2pStalled(true);
    }, 12000);
    return () => clearTimeout(timer);
  }, [remotePeerList.length, isAnyPeerConnected, hasFailedPeer]);

  const handleRestartAllP2pConnections = useCallback(async () => {
    setP2pStalled(false);
    for (const targetSocketId of Object.keys(peersRef.current)) {
      await renegotiatePeer(targetSocketId, true);
    }
  }, [renegotiatePeer]);

  if (isLoading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 text-white">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
        <p className="mt-4 text-sm font-medium text-slate-400">
          Đang khởi tạo phòng phỏng vấn trực tuyến...
        </p>
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 p-6 text-center text-white">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-500 mb-4">
          <AlertCircle className="h-8 w-8" />
        </div>
        <h2 className="text-xl font-bold">Phòng phỏng vấn không khả dụng</h2>
        <p className="mt-2 max-w-md text-sm text-slate-400">{errorMessage}</p>
        <p className="mt-2 text-xs text-slate-500">
          Hệ thống sẽ tự động chuyển hướng về trang chủ sau <span className="text-primary font-bold">{redirectCountdown}s</span>...
        </p>
        <button
          onClick={handleLeaveRoom}
          className="mt-6 rounded-xl bg-primary px-6 py-2.5 text-xs font-bold text-white shadow-md shadow-primary/25 transition hover:bg-primary-dark cursor-pointer"
        >
          Quay lại trang chủ ngay
        </button>
      </div>
    );
  }

  if (mediaPermissionError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 p-6 text-center text-white">
        <div className="max-w-md w-full rounded-3xl border border-slate-800 bg-slate-900/90 p-7 shadow-2xl">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-400 mb-4">
            <MicOff className="h-8 w-8" />
          </div>
          <h2 className="text-lg font-bold text-white">Cần cấp quyền Microphone để vào phòng</h2>
          <p className="mt-2 text-xs leading-relaxed text-slate-300">{mediaPermissionError}</p>
          <ul className="mt-4 space-y-1.5 rounded-2xl bg-slate-950/70 p-3.5 text-left text-[11px] text-slate-400 border border-slate-800">
            <li>• Bấm biểu tượng ổ khóa hoặc cài đặt trang web cạnh thanh địa chỉ trình duyệt để cho phép Microphone.</li>
            <li>• Kiểm tra micro không bị tắt công tắc cứng hoặc ứng dụng họp khác chiếm dụng.</li>
          </ul>
          <div className="mt-6 flex flex-col sm:flex-row gap-2.5">
            <button
              onClick={() => {
                setMediaPermissionError(null);
                isStreamInitializedRef.current = false;
                setMediaRetryNonce((n) => n + 1);
              }}
              className="flex-1 rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-white shadow-md shadow-primary/25 transition hover:bg-primary-dark cursor-pointer"
            >
              Thử kết nối lại thiết bị
            </button>
            <button
              onClick={handleLeaveRoom}
              className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-700 cursor-pointer"
            >
              Rời phòng
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Overall P2P ICE health indicator for header
  const connectionHealth = (() => {
    if (remotePeerList.length === 0) {
      return { label: 'Đang chờ đối phương', tone: 'text-slate-400' };
    }
    if (remotePeerList.some((p) => p.connectionState === 'failed')) {
      return { label: 'Đang khôi phục P2P...', tone: 'text-rose-400' };
    }
    if (remotePeerList.some((p) => p.connectionState === 'connected' || p.connectionState === 'completed')) {
      return { label: 'P2P đã kết nối', tone: 'text-emerald-400' };
    }
    return { label: 'Đang kết nối P2P...', tone: 'text-amber-400' };
  })();

  // Render Local Camera Tile (kept active independently from Screen Share)
  const renderLocalTile = (isThumbnail = false) => {
    const isPinned = pinnedId === 'local';

    return (
      <div
        key="local-tile"
        onClick={() => {
          if (isThumbnail) setPinnedId('local');
        }}
        className={`relative flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-3xl border transition-all ${
          isThumbnail ? 'cursor-pointer hover:border-primary/50' : ''
        } ${
          isPinned
            ? 'border-primary ring-2 ring-primary ring-offset-2 ring-offset-slate-950 shadow-2xl'
            : isLocalSpeaking
            ? 'border-primary ring-2 ring-primary ring-offset-2 ring-offset-slate-950'
            : 'border-slate-800'
        } bg-slate-900 shadow-xl ${!isThumbnail ? 'min-h-[260px]' : ''}`}
      >
        {/* Pin / Unpin Button */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            setPinnedId(isPinned ? null : 'local');
          }}
          className={`absolute top-3 right-3 z-10 flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold backdrop-blur-md transition cursor-pointer ${
            isPinned
              ? 'bg-primary text-white shadow-md shadow-primary/30 ring-1 ring-white/20'
              : 'bg-slate-950/70 text-slate-300 hover:bg-slate-900 hover:text-white border border-slate-700/50'
          }`}
          title={isPinned ? 'Bỏ ghim khỏi màn hình chính' : 'Ghim lên màn hình chính'}
        >
          {isPinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
          {!isThumbnail && <span>{isPinned ? 'Bỏ ghim' : 'Ghim'}</span>}
        </button>

        {/* Camera Video or Fallback Avatar */}
        {hasCamera && !isCameraOff ? (
          <video
            autoPlay
            playsInline
            muted
            ref={(el) => {
              localVideoRef.current = el;
              if (el) {
                const targetStream = hasCamera && !isCameraOff ? localStreamRef.current : null;
                if (targetStream && el.srcObject !== targetStream) {
                  el.srcObject = targetStream;
                }
                if (el.paused) {
                  el.play().catch(() => {});
                }
              }
            }}
            className="h-full w-full object-cover transform -scale-x-100"
          />
        ) : (
          <div className="flex flex-col items-center justify-center p-4 text-center">
            <div
              className={`flex items-center justify-center rounded-full bg-slate-800 border-2 border-slate-700 text-slate-300 font-extrabold uppercase ${
                isThumbnail ? 'h-12 w-12 text-sm' : 'h-24 w-24 text-2xl'
              }`}
            >
              {user?.name?.slice(0, 2) || 'Tôi'}
            </div>
            {!isThumbnail && (
              <>
                <span className="mt-3 text-sm font-bold text-white">
                  {user?.name || 'Bạn'} (Tôi)
                </span>
                <span className="text-[11px] text-slate-400">
                  {hasCamera ? 'Camera đã tắt' : 'Thiết bị không có camera'}
                </span>
              </>
            )}
          </div>
        )}

        {/* Local Badge */}
        <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-xl bg-slate-950/75 px-3 py-1.5 backdrop-blur-md">
          <span className={`${isThumbnail ? 'text-[10px]' : 'text-xs'} font-semibold text-white flex items-center gap-1.5`}>
            {user?.name || 'Bạn'} (Tôi)
            {isPinned && !isThumbnail ? ' • Đã ghim' : ''}
            {isLocalSpeaking && !isMicMuted && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-ping" />
                Đang nói
              </span>
            )}
          </span>
          {isMicMuted ? (
            <MicOff className="h-3.5 w-3.5 text-rose-400" />
          ) : (
            <Mic className="h-3.5 w-3.5 text-emerald-400" />
          )}
        </div>

        {/* Waiting for other participant banner */}
        {!isThumbnail && remotePeerList.length === 0 && !isScreenSharing && (
          <div className="absolute top-4 inset-x-4 mx-auto max-w-sm rounded-xl bg-slate-950/80 p-3 text-center border border-slate-800 backdrop-blur-md">
            <p className="text-xs font-medium text-slate-300">
              Đang chờ người tham gia còn lại vào phòng...
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5">
              Đảm bảo micro hoạt động rõ ràng để trao đổi phỏng vấn.
            </p>
          </div>
        )}
      </div>
    );
  };

  // Render Local Screen Share Presentation Tile
  const renderLocalScreenTile = (isThumbnail = false) => {
    const screenTileId = 'screen:local';
    const isPinned = pinnedId === screenTileId;

    return (
      <div
        key={screenTileId}
        onClick={() => {
          if (isThumbnail) setPinnedId(screenTileId);
        }}
        className={`relative flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-3xl border transition-all bg-black shadow-xl ${
          isThumbnail ? 'cursor-pointer hover:border-primary/50' : 'lg:col-span-2 min-h-[380px] md:min-h-[480px]'
        } ${
          isPinned
            ? 'border-primary ring-2 ring-primary ring-offset-2 ring-offset-slate-950 shadow-2xl'
            : 'border-emerald-500/40'
        }`}
      >
        <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
          {!isThumbnail && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                void stopScreenSharing();
              }}
              className="rounded-xl bg-rose-600/90 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-700 transition cursor-pointer"
            >
              Dừng chia sẻ
            </button>
          )}
          <button
            onClick={(e) => {
              e.stopPropagation();
              setPinnedId(isPinned ? null : screenTileId);
            }}
            className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold backdrop-blur-md transition cursor-pointer ${
              isPinned
                ? 'bg-primary text-white shadow-md shadow-primary/30 ring-1 ring-white/20'
                : 'bg-slate-950/70 text-slate-300 hover:bg-slate-900 hover:text-white border border-slate-700/50'
            }`}
            title={isPinned ? 'Thu gọn màn hình chia sẻ' : 'Phóng to màn hình chia sẻ'}
          >
            {isPinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
            {!isThumbnail && <span>{isPinned ? 'Thu gọn' : 'Ghim'}</span>}
          </button>
        </div>

        <video
          autoPlay
          playsInline
          muted
          ref={(el) => {
            localScreenVideoRef.current = el;
            if (el) {
              const targetScreenStream =
                displayStreamRef.current ||
                (screenTrackRef.current ? new MediaStream([screenTrackRef.current]) : null);
              if (targetScreenStream && el.srcObject !== targetScreenStream) {
                el.srcObject = targetScreenStream;
              }
              if (el.paused) {
                el.play().catch(() => {});
              }
            }
          }}
          className="h-full w-full object-contain bg-black"
        />

        <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-xl bg-slate-950/80 px-3 py-1.5 backdrop-blur-md border border-slate-800">
          <Monitor className="h-3.5 w-3.5 text-emerald-400" />
          <span className={`${isThumbnail ? 'text-[10px]' : 'text-xs'} font-semibold text-white`}>
            Màn hình bạn đang chia sẻ
          </span>
        </div>
      </div>
    );
  };

  // Render Remote Participant Camera Tile (never overwritten by remote Screen Share)
  const renderRemoteTile = (peer: PeerInfo, isThumbnail = false) => {
    const hasVideoTrack = Boolean(peer.stream && peer.stream.getVideoTracks().length > 0);
    const showVideo = hasVideoTrack && !peer.isCameraOff;
    const isPinned = pinnedId === peer.socketId;

    return (
      <div
        key={peer.socketId}
        onClick={() => {
          if (isThumbnail) setPinnedId(peer.socketId);
        }}
        className={`relative flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-3xl border transition-all ${
          isThumbnail ? 'cursor-pointer hover:border-primary/50' : 'min-h-[260px]'
        } ${
          isPinned
            ? 'border-primary ring-2 ring-primary ring-offset-2 ring-offset-slate-950 shadow-2xl'
            : peer.isSpeaking
            ? 'border-emerald-500 ring-2 ring-emerald-500 ring-offset-2 ring-offset-slate-950 shadow-emerald-500/20 shadow-lg'
            : 'border-slate-800'
        } bg-slate-900 shadow-xl`}
      >
        {/* Pin / Unpin Button */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            setPinnedId(isPinned ? null : peer.socketId);
          }}
          className={`absolute top-3 right-3 z-10 flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold backdrop-blur-md transition cursor-pointer ${
            isPinned
              ? 'bg-primary text-white shadow-md shadow-primary/30 ring-1 ring-white/20'
              : 'bg-slate-950/70 text-slate-300 hover:bg-slate-900 hover:text-white border border-slate-700/50'
          }`}
          title={isPinned ? 'Bỏ ghim khỏi màn hình chính' : 'Ghim lên màn hình chính'}
        >
          {isPinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
          {!isThumbnail && <span>{isPinned ? 'Bỏ ghim' : 'Ghim'}</span>}
        </button>

        {/* Camera Video or Fallback Avatar */}
        {showVideo ? (
          <video
            autoPlay
            playsInline
            muted
            onLoadedMetadata={(e) => {
              if (e.currentTarget.paused) {
                e.currentTarget.play().catch(() => {});
              }
            }}
            ref={(el) => {
              if (el && peer.stream) {
                if (el.srcObject !== peer.stream) {
                  el.srcObject = peer.stream;
                }
                if (el.paused) {
                  el.play().catch(() => {});
                }
              }
            }}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex flex-col items-center justify-center p-4 text-center">
            <div
              className={`flex items-center justify-center rounded-full bg-primary/20 border-2 border-primary/40 text-primary font-extrabold uppercase shadow-inner ${
                isThumbnail ? 'h-12 w-12 text-sm' : 'h-24 w-24 text-2xl'
              }`}
            >
              {peer.userName.slice(0, 2)}
            </div>
            {!isThumbnail && (
              <>
                <span className="mt-3 text-sm font-bold text-white">{peer.userName}</span>
                <span className="text-[11px] text-slate-400">
                  {peer.userRole === 'INTERVIEWER' ? 'Người phỏng vấn (HR)' : 'Ứng viên'} • Camera tắt
                </span>
              </>
            )}
          </div>
        )}

        {/* Participant overlay badge */}
        <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-xl bg-slate-950/75 px-3 py-1.5 backdrop-blur-md">
          <span className={`${isThumbnail ? 'text-[10px]' : 'text-xs'} font-semibold text-white flex items-center gap-1.5`}>
            {peer.userName} ({peer.userRole === 'INTERVIEWER' ? 'HR' : 'Ứng viên'})
            {isPinned && !isThumbnail ? ' • Đã ghim' : ''}
            {peer.isSpeaking && !peer.isMuted && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-ping" />
                Đang nói
              </span>
            )}
          </span>
          {peer.isMuted ? (
            <MicOff className="h-3.5 w-3.5 text-rose-400" />
          ) : (
            <Mic className="h-3.5 w-3.5 text-emerald-400" />
          )}
        </div>
      </div>
    );
  };

  // Render Remote Participant Screen Share Presentation Tile
  const renderRemoteScreenTile = (peer: PeerInfo, isThumbnail = false) => {
    const screenTileId = `screen:${peer.socketId}`;
    const isPinned = pinnedId === screenTileId;

    return (
      <div
        key={screenTileId}
        onClick={() => {
          if (isThumbnail) setPinnedId(screenTileId);
        }}
        className={`relative flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-3xl border transition-all bg-black shadow-xl ${
          isThumbnail ? 'cursor-pointer hover:border-primary/50' : 'lg:col-span-2 min-h-[380px] md:min-h-[480px]'
        } ${
          isPinned
            ? 'border-primary ring-2 ring-primary ring-offset-2 ring-offset-slate-950 shadow-2xl'
            : 'border-emerald-500/40'
        }`}
      >
        <button
          onClick={(e) => {
            e.stopPropagation();
            setPinnedId(isPinned ? null : screenTileId);
          }}
          className={`absolute top-3 right-3 z-10 flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold backdrop-blur-md transition cursor-pointer ${
            isPinned
              ? 'bg-primary text-white shadow-md shadow-primary/30 ring-1 ring-white/20'
              : 'bg-slate-950/70 text-slate-300 hover:bg-slate-900 hover:text-white border border-slate-700/50'
          }`}
          title={isPinned ? 'Thu gọn màn hình chia sẻ' : 'Phóng to màn hình chia sẻ'}
        >
          {isPinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
          {!isThumbnail && <span>{isPinned ? 'Thu gọn' : 'Ghim'}</span>}
        </button>

        {peer.screenStream ? (
          <video
            autoPlay
            playsInline
            muted
            onLoadedMetadata={(e) => {
              if (e.currentTarget.paused) {
                e.currentTarget.play().catch(() => {});
              }
            }}
            ref={(el) => {
              if (el && peer.screenStream) {
                if (el.srcObject !== peer.screenStream) {
                  el.srcObject = peer.screenStream;
                }
                if (el.paused) {
                  el.play().catch(() => {});
                }
              }
            }}
            className="h-full w-full object-contain bg-black"
          />
        ) : (
          <div className="flex flex-col items-center justify-center gap-2 p-4 text-center">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            <span className="text-xs text-slate-400">Đang tải màn hình chia sẻ...</span>
          </div>
        )}

        <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-xl bg-slate-950/80 px-3 py-1.5 backdrop-blur-md border border-slate-800">
          <Monitor className="h-3.5 w-3.5 text-emerald-400" />
          <span className={`${isThumbnail ? 'text-[10px]' : 'text-xs'} font-semibold text-white`}>
            Màn hình của {peer.userName}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-slate-950 font-sans text-slate-100 select-none">
      {/* ========================================================================= */}
      {/* 1. TOP BAR (Meeting info & Status)                                        */}
      {/* ========================================================================= */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-800/80 bg-slate-900/90 px-6 backdrop-blur-md z-20">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/20 text-primary">
            <VideoIcon className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-xs sm:text-sm font-bold text-white line-clamp-1">
              {round?.title || 'Phòng phỏng vấn trực tuyến'}
            </h1>
            <p className="text-[11px] text-slate-400">
              {round?.application?.job?.name} • {round?.application?.company?.name || round?.company?.name || 'TalentPulse'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          {/* P2P ICE Status */}
          <div
            className={`hidden md:flex items-center gap-1.5 text-[11px] font-medium ${connectionHealth.tone}`}
            title={turnEnabled ? 'Đã bật TURN Relay (Cloudflare)' : 'Đang dùng STUN P2P'}
          >
            <Wifi className="h-3.5 w-3.5" />
            <span>{connectionHealth.label}</span>
          </div>

          {/* Duration Counter */}
          <div className="flex items-center gap-1.5 rounded-full bg-slate-800/80 px-3 py-1 text-xs font-mono text-slate-300 border border-slate-700">
            <Clock className="h-3.5 w-3.5 text-emerald-400" />
            <span>{formatDuration(callDuration)}</span>
          </div>

          {/* Secure indicator */}
          <div className="hidden sm:flex items-center gap-1 text-[11px] text-emerald-400 font-medium">
            <ShieldCheck className="h-4 w-4" />
            <span>WebRTC mã hóa</span>
          </div>
        </div>
      </header>

      {/* Audio Autoplay Unblock Banner */}
      {audioAutoplayBlocked && (
        <div className="bg-amber-500 text-slate-950 px-4 py-2 text-center text-xs font-bold flex items-center justify-center gap-3 z-30 shadow-lg">
          <VolumeX className="h-4 w-4 shrink-0" />
          <span>Trình duyệt đang chặn âm thanh tự động của phòng họp.</span>
          <button
            onClick={handleUnlockAudio}
            className="rounded-lg bg-slate-950 text-white px-3 py-1 text-[11px] font-bold hover:bg-slate-800 transition cursor-pointer"
          >
            Bấm để mở âm thanh ngay
          </button>
        </div>
      )}

      {/* P2P ICE Stall / Recovery Banner */}
      {p2pStalled && !isAnyPeerConnected && remotePeerList.length > 0 && (
        <div className="bg-slate-900/95 border-b border-amber-500/40 text-amber-200 px-4 py-2 text-center text-xs flex flex-wrap items-center justify-center gap-3 z-30">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          <span>
            {turnEnabled
              ? 'Kết nối P2P đang mất nhiều thời gian hơn bình thường. Bấm thử kết nối lại hoặc kiểm tra mạng của bạn.'
              : 'Đang kết nối P2P trực tiếp (STUN). Nếu hai bên ở khác mạng hoặc sau firewall, âm thanh/màn hình có thể bị chặn.'}
          </span>
          <button
            type="button"
            onClick={() => void handleRestartAllP2pConnections()}
            className="rounded-lg bg-amber-500 text-slate-950 px-3 py-1 text-[11px] font-bold hover:bg-amber-400 transition cursor-pointer"
          >
            Thử kết nối lại P2P
          </button>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. MAIN VIDEO GRID / SPOTLIGHT (Dual Screen Share + Camera Strip)         */}
      {/* ========================================================================= */}
      <main className="relative flex-1 p-4 flex items-center justify-center overflow-hidden">
        {(() => {
          const remoteSharingPeers = remotePeerList.filter((p) => p.isScreenSharing);
          const isAnyScreenSharing = isScreenSharing || remoteSharingPeers.length > 0;

          if (pinnedId !== null) {
            // SPOTLIGHT VIEW: Pinned Screen Share or Camera Hero + All other cameras/screens in Filmstrip
            const isLocalScreenPinned = pinnedId === 'screen:local' && isScreenSharing;
            const pinnedRemoteScreenPeer = remoteSharingPeers.find(
              (p) => `screen:${p.socketId}` === pinnedId,
            );
            const isLocalPinned = pinnedId === 'local';
            const pinnedPeer = remotePeerList.find((p) => p.socketId === pinnedId);

            return (
              <div className="flex h-full w-full max-w-7xl mx-auto flex-col md:flex-row gap-4 overflow-hidden">
                {/* Main Hero Stage */}
                <div className="flex-1 flex items-center justify-center h-full min-h-[360px] md:min-h-[500px] overflow-hidden">
                  {isLocalScreenPinned
                    ? renderLocalScreenTile(false)
                    : pinnedRemoteScreenPeer
                    ? renderRemoteScreenTile(pinnedRemoteScreenPeer, false)
                    : isLocalPinned
                    ? renderLocalTile(false)
                    : pinnedPeer
                    ? renderRemoteTile(pinnedPeer, false)
                    : renderLocalTile(false)}
                </div>

                {/* Filmstrip Side/Corner Container (cameras stay visible beside shared screen) */}
                <div className="flex flex-row md:flex-col gap-3 shrink-0 w-full md:w-64 max-h-40 md:max-h-full overflow-x-auto md:overflow-y-auto pb-2 md:pb-0">
                  {!isLocalPinned && (
                    <div className="w-48 md:w-full h-32 md:h-40 shrink-0">
                      {renderLocalTile(true)}
                    </div>
                  )}
                  {remotePeerList
                    .filter((p) => p.socketId !== pinnedId)
                    .map((peer) => (
                      <div key={peer.socketId} className="w-48 md:w-full h-32 md:h-40 shrink-0">
                        {renderRemoteTile(peer, true)}
                      </div>
                    ))}
                  {isScreenSharing && !isLocalScreenPinned && (
                    <div className="w-48 md:w-full h-32 md:h-40 shrink-0">
                      {renderLocalScreenTile(true)}
                    </div>
                  )}
                  {remoteSharingPeers
                    .filter((p) => `screen:${p.socketId}` !== pinnedId)
                    .map((peer) => (
                      <div key={`screen:${peer.socketId}`} className="w-48 md:w-full h-32 md:h-40 shrink-0">
                        {renderRemoteScreenTile(peer, true)}
                      </div>
                    ))}
                </div>
              </div>
            );
          }

          // STANDARD GRID VIEW
          return (
            <div
              className={`grid h-full w-full gap-4 max-w-7xl mx-auto transition-all ${
                isAnyScreenSharing
                  ? 'grid-cols-1 lg:grid-cols-3'
                  : remotePeerList.length === 0
                  ? 'grid-cols-1'
                  : remotePeerList.length === 1
                  ? 'grid-cols-1 md:grid-cols-2'
                  : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
              }`}
            >
              {remoteSharingPeers.map((peer) => renderRemoteScreenTile(peer, false))}
              {isScreenSharing && renderLocalScreenTile(false)}
              {remotePeerList.map((peer) => renderRemoteTile(peer, false))}
              {renderLocalTile(false)}
            </div>
          );
        })()}

        {/* ========================================================================= */}
        {/* IN-ROOM CHAT DRAWER                                                       */}
        {/* ========================================================================= */}
        {isChatOpen && (
          <aside className="absolute right-4 top-4 bottom-4 z-30 flex w-80 flex-col rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-800 p-4">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-primary" />
                <h3 className="text-xs font-bold text-white">Tin nhắn trong phòng</h3>
              </div>
              <button
                onClick={() => setIsChatOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
              {chatMessages.length === 0 ? (
                <p className="text-center text-slate-500 py-8">
                  Chưa có tin nhắn nào. Bạn có thể gửi ghi chú hoặc liên kết tại đây.
                </p>
              ) : (
                <>
                  {chatMessages.map((msg, idx) => {
                    const isMe =
                      msg.senderId && user?._id
                        ? msg.senderId === user._id
                        : msg.senderName === user?.name;
                    const segments = segmentChatMessageWithLinks(msg.message);
                    return (
                      <div
                        key={msg.id || idx}
                        className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                      >
                        <span className="text-[10px] text-slate-400 mb-0.5">
                          {msg.senderName} ({msg.senderRole === 'INTERVIEWER' ? 'HR' : 'Ứng viên'})
                        </span>
                        <div
                          className={`rounded-xl px-3 py-2 max-w-[85%] text-xs break-words whitespace-pre-wrap ${
                            isMe
                              ? 'bg-primary text-white rounded-br-xs'
                              : 'bg-slate-800 text-slate-100 rounded-bl-xs'
                          }`}
                        >
                          {segments.map((seg, segIdx) =>
                            seg.type === 'link' ? (
                              <a
                                key={segIdx}
                                href={seg.value}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="underline decoration-white/60 break-all hover:opacity-85"
                              >
                                {seg.value}
                              </a>
                            ) : (
                              <span key={segIdx}>{seg.value}</span>
                            ),
                          )}
                        </div>
                      </div>
                    );
                  })}
                  <div ref={chatEndRef} />
                </>
              )}
            </div>

            <form onSubmit={handleSendMessage} className="p-3 border-t border-slate-800 flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Nhập tin nhắn..."
                className="flex-1 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-primary focus:outline-hidden"
              />
              <button
                type="submit"
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary text-white hover:bg-primary-dark transition cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </aside>
        )}

        {/* ========================================================================= */}
        {/* PARTICIPANTS DRAWER                                                       */}
        {/* ========================================================================= */}
        {isParticipantsOpen && (
          <aside className="absolute right-4 top-4 bottom-4 z-30 flex w-72 flex-col rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-800 p-4">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-primary" />
                <h3 className="text-xs font-bold text-white">
                  Người tham gia ({remotePeerList.length + 1})
                </h3>
              </div>
              <button
                onClick={() => setIsParticipantsOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2 text-xs">
              {/* Local user */}
              <div className="flex items-center justify-between rounded-xl bg-slate-800/60 p-2.5">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/20 text-primary text-xs font-bold">
                    {user?.name?.slice(0, 2) || 'T'}
                  </div>
                  <div>
                    <p className="font-bold text-white">{user?.name} (Bạn)</p>
                    <p className="text-[10px] text-slate-400">
                      {userRoleInRoom === 'INTERVIEWER' ? 'Người phỏng vấn' : 'Ứng viên'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 text-slate-400">
                  {isMicMuted ? (
                    <MicOff className="h-3.5 w-3.5 text-rose-400" />
                  ) : (
                    <Mic className="h-3.5 w-3.5 text-emerald-400" />
                  )}
                </div>
              </div>

              {/* Remote users */}
              {remotePeerList.map((p) => (
                <div
                  key={p.socketId}
                  className="flex items-center justify-between rounded-xl bg-slate-800/40 p-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-700 text-slate-200 text-xs font-bold">
                      {p.userName.slice(0, 2)}
                    </div>
                    <div>
                      <p className="font-bold text-white">{p.userName}</p>
                      <p className="text-[10px] text-slate-400">
                        {p.userRole === 'INTERVIEWER' ? 'Người phỏng vấn' : 'Ứng viên'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-slate-400">
                    {p.isMuted ? (
                      <MicOff className="h-3.5 w-3.5 text-rose-400" />
                    ) : (
                      <Mic className="h-3.5 w-3.5 text-emerald-400" />
                    )}
                  </div>
                </div>
              ))}
            </div>
          </aside>
        )}
      </main>

      {/* ========================================================================= */}
      {/* 3. BOTTOM FLOATING CONTROL DOCK (Zoom-style)                              */}
      {/* ========================================================================= */}
      <footer className="flex h-20 shrink-0 items-center justify-center border-t border-slate-800/80 bg-slate-900/95 px-6 backdrop-blur-md z-20">
        <div className="flex items-center gap-3">
          {/* Zoom-like Mic Toggle & Audio Settings Dropdown */}
          <div className="relative flex items-center rounded-2xl bg-slate-800 shadow-md">
            <button
              onClick={handleToggleMic}
              className={`flex flex-col items-center justify-center h-12 w-12 rounded-l-2xl text-xs font-semibold transition cursor-pointer ${
                isMicMuted
                  ? 'bg-rose-500/20 text-rose-400 hover:bg-rose-500/30'
                  : 'text-white hover:bg-slate-700'
              }`}
              title={isMicMuted ? 'Bật microphone' : 'Tắt microphone'}
            >
              {isMicMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4 text-emerald-400" />}
              <span className="text-[9px] mt-0.5">{isMicMuted ? 'Tắt mic' : 'Bật mic'}</span>
            </button>
            <button
              onClick={() => setIsAudioSettingsOpen(!isAudioSettingsOpen)}
              className={`flex items-center justify-center h-12 px-1.5 rounded-r-2xl border-l border-slate-700 transition cursor-pointer ${
                isAudioSettingsOpen
                  ? 'bg-primary/20 text-primary'
                  : 'text-slate-400 hover:bg-slate-700 hover:text-white'
              }`}
              title="Cài đặt Âm thanh (Micro, Loa / Tai nghe)"
            >
              <ChevronUp className={`h-3.5 w-3.5 transition-transform ${isAudioSettingsOpen ? 'rotate-180' : ''}`} />
            </button>
          </div>

          {/* Camera Toggle */}
          <button
            onClick={handleToggleCamera}
            disabled={!hasCamera}
            className={`flex flex-col items-center justify-center h-12 w-14 rounded-2xl text-xs font-semibold transition cursor-pointer ${
              !hasCamera
                ? 'opacity-40 bg-slate-800 text-slate-500 cursor-not-allowed'
                : isCameraOff
                ? 'bg-rose-500/20 text-rose-400 hover:bg-rose-500/30'
                : 'bg-slate-800 text-white hover:bg-slate-700'
            }`}
            title={!hasCamera ? 'Không có camera' : isCameraOff ? 'Bật camera' : 'Tắt camera'}
          >
            {isCameraOff || !hasCamera ? (
              <VideoOff className="h-5 w-5" />
            ) : (
              <VideoIcon className="h-5 w-5 text-primary" />
            )}
            <span className="text-[9px] mt-0.5">{isCameraOff ? 'Tắt cam' : 'Bật cam'}</span>
          </button>

          {/* Screen Share */}
          <button
            onClick={handleToggleScreenShare}
            className={`hidden sm:flex flex-col items-center justify-center h-12 w-16 rounded-2xl text-xs font-semibold transition cursor-pointer ${
              isScreenSharing
                ? 'bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
            title={isScreenSharing ? 'Dừng chia sẻ màn hình' : 'Chia sẻ màn hình'}
          >
            <Share2 className="h-5 w-5" />
            <span className="text-[9px] mt-0.5">Chia sẻ</span>
          </button>

          {/* Participants */}
          <button
            onClick={() => {
              setIsParticipantsOpen(!isParticipantsOpen);
              setIsChatOpen(false);
              setIsAudioSettingsOpen(false);
            }}
            className={`flex flex-col items-center justify-center h-12 w-14 rounded-2xl text-xs font-semibold transition cursor-pointer ${
              isParticipantsOpen
                ? 'bg-primary/20 text-primary'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <Users className="h-5 w-5" />
            <span className="text-[9px] mt-0.5">Thành viên</span>
          </button>

          {/* In-room Chat */}
          <button
            onClick={() => {
              setIsChatOpen(!isChatOpen);
              setIsParticipantsOpen(false);
              setIsAudioSettingsOpen(false);
              setUnreadChatCount(0);
            }}
            className={`relative flex flex-col items-center justify-center h-12 w-14 rounded-2xl text-xs font-semibold transition cursor-pointer ${
              isChatOpen
                ? 'bg-primary/20 text-primary'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <MessageSquare className="h-5 w-5" />
            <span className="text-[9px] mt-0.5">Trò chuyện</span>
            {unreadChatCount > 0 && (
              <span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-rose-500 text-[10px] font-bold text-white">
                {unreadChatCount}
              </span>
            )}
          </button>

          {/* End / Leave Meeting Button (Red) */}
          <button
            onClick={() => {
              if (userRoleInRoom === 'INTERVIEWER') {
                setIsEndMeetingDialogOpen(true);
              } else {
                handleLeaveRoom();
              }
            }}
            className="ml-4 flex items-center gap-2 rounded-2xl bg-rose-600 px-5 py-3 text-xs font-bold text-white shadow-lg shadow-rose-600/30 transition hover:bg-rose-700 active:scale-95 cursor-pointer"
            title={userRoleInRoom === 'INTERVIEWER' ? 'Kết thúc hoặc rời phòng phỏng vấn' : 'Rời phòng phỏng vấn'}
          >
            <PhoneOff className="h-4 w-4" />
            <span>{userRoleInRoom === 'INTERVIEWER' ? 'Kết thúc / Rời phòng' : 'Rời phòng'}</span>
          </button>
        </div>
      </footer>

      {/* Zoom-like Audio Settings Popover */}
      {isAudioSettingsOpen && (
        <div className="absolute bottom-24 left-4 sm:left-10 z-40 w-80 sm:w-96 rounded-2xl border border-slate-700 bg-slate-900/98 p-5 shadow-2xl backdrop-blur-xl text-xs text-slate-200 animate-in fade-in slide-in-from-bottom-2 duration-150">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
            <div className="flex items-center gap-2 font-bold text-white text-sm">
              <Settings className="h-4 w-4 text-primary" />
              <span>Cài đặt âm thanh (Audio)</span>
            </div>
            <button
              onClick={() => setIsAudioSettingsOpen(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Micro selection */}
          <div className="mb-4">
            <label className="font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
              <Mic className="h-3.5 w-3.5 text-emerald-400" />
              <span>Microphone (Thiết bị thu âm)</span>
            </label>
            <select
              value={selectedMicId}
              onChange={(e) => void handleSelectMic(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white focus:border-primary focus:outline-hidden cursor-pointer"
            >
              {audioInputDevices.length === 0 ? (
                <option value="">Mặc định hệ thống</option>
              ) : (
                audioInputDevices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Microphone (${d.deviceId.slice(0, 6)})`}
                  </option>
                ))
              )}
            </select>
          </div>

          {/* Camera selection */}
          <div className="mb-4">
            <label className="font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
              <VideoIcon className="h-3.5 w-3.5 text-primary" />
              <span>Camera (Thiết bị ghi hình)</span>
            </label>
            <select
              value={selectedCameraId}
              onChange={(e) => void handleSelectCamera(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white focus:border-primary focus:outline-hidden cursor-pointer"
            >
              {videoInputDevices.length === 0 ? (
                <option value="">Mặc định hệ thống</option>
              ) : (
                videoInputDevices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Camera (${d.deviceId.slice(0, 6)})`}
                  </option>
                ))
              )}
            </select>
          </div>

          {/* Speaker selection */}
          <div className="mb-4">
            <label className="font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
              <Headphones className="h-3.5 w-3.5 text-primary" />
              <span>Loa / Tai nghe (Thiết bị phát âm thanh)</span>
            </label>
            <select
              value={selectedSpeakerId}
              onChange={(e) => void handleSelectSpeaker(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white focus:border-primary focus:outline-hidden cursor-pointer"
            >
              {audioOutputDevices.length === 0 ? (
                <option value="">Mặc định hệ thống</option>
              ) : (
                audioOutputDevices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Loa / Tai nghe (${d.deviceId.slice(0, 6)})`}
                  </option>
                ))
              )}
            </select>
          </div>

          {/* Test Speaker Button */}
          <div className="pt-3 border-t border-slate-800 flex items-center justify-between">
            <span className="text-[11px] text-slate-400">Kiểm tra loa / tai nghe:</span>
            <button
              onClick={handleTestSpeaker}
              disabled={isTestingSpeaker}
              className="flex items-center gap-1.5 rounded-xl bg-primary/20 hover:bg-primary/30 text-primary border border-primary/30 px-3 py-1.5 font-bold transition cursor-pointer disabled:opacity-50"
            >
              <Volume2 className={`h-3.5 w-3.5 ${isTestingSpeaker ? 'animate-bounce' : ''}`} />
              <span>{isTestingSpeaker ? 'Đang phát chuông...' : 'Kiểm tra loa'}</span>
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. MODALS (End meeting for HR & Meeting ended for participants)          */}
      {/* ========================================================================= */}
      {/* HR End Meeting Dialog */}
      {isEndMeetingDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-3xl border border-slate-700 bg-slate-900 p-6 shadow-2xl text-slate-100">
            <div className="flex items-center gap-3 text-rose-500 mb-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-rose-500/10">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Kết thúc buổi phỏng vấn</h3>
                <p className="text-[11px] text-slate-400">Chọn hình thức rời phòng</p>
              </div>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed mb-6">
              Bạn đang ở vai trò <strong className="text-white font-semibold">Người phỏng vấn (HR)</strong>. Bạn có thể kết thúc hoàn toàn buổi phỏng vấn cho tất cả mọi người hoặc chỉ rời phòng tạm thời.
            </p>

            <div className="space-y-3">
              {/* Option 1: End meeting for all */}
              <button
                onClick={handleEndMeetingForAll}
                disabled={isEndingMeeting}
                className="w-full flex items-center justify-between rounded-2xl bg-rose-600 hover:bg-rose-700 p-3.5 text-xs font-bold text-white transition shadow-lg shadow-rose-600/25 cursor-pointer disabled:opacity-50"
              >
                <div className="flex items-center gap-3">
                  <Power className="h-4 w-4" />
                  <div className="text-left">
                    <p className="font-bold">Kết thúc cuộc họp cho tất cả</p>
                    <p className="text-[10px] font-normal text-rose-100">
                      Đóng phòng họp ngay và hoàn tất buổi phỏng vấn
                    </p>
                  </div>
                </div>
                {isEndingMeeting ? (
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                ) : (
                  <span className="text-[10px] bg-rose-700 px-2.5 py-1 rounded-lg">Đóng phòng</span>
                )}
              </button>

              {/* Option 2: Just leave room */}
              <button
                onClick={() => {
                  setIsEndMeetingDialogOpen(false);
                  handleLeaveRoom();
                }}
                disabled={isEndingMeeting}
                className="w-full flex items-center justify-between rounded-2xl bg-slate-800 hover:bg-slate-700 p-3.5 text-xs font-semibold text-slate-200 transition border border-slate-700 cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <LogOut className="h-4 w-4 text-slate-400" />
                  <div className="text-left">
                    <p className="font-bold text-white">Chỉ mình tôi rời phòng</p>
                    <p className="text-[10px] font-normal text-slate-400">
                      Phòng họp vẫn duy trì cho người khác
                    </p>
                  </div>
                </div>
              </button>
            </div>

            <div className="mt-5 pt-3 border-t border-slate-800 flex justify-end">
              <button
                onClick={() => setIsEndMeetingDialogOpen(false)}
                disabled={isEndingMeeting}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white transition cursor-pointer"
              >
                Hủy
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Participant Meeting Ended Modal */}
      {isMeetingEndedModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md rounded-3xl border border-slate-700 bg-slate-900 p-6 shadow-2xl text-center text-slate-100">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/20 text-primary mb-4">
              <PhoneOff className="h-7 w-7" />
            </div>
            <h2 className="text-base font-bold text-white">Buổi phỏng vấn đã kết thúc</h2>
            <p className="mt-2 text-xs text-slate-300 leading-relaxed">
              {meetingEndedData?.endedBy || 'Người phỏng vấn'} đã kết thúc buổi phỏng vấn trực tuyến. Cảm ơn bạn đã dành thời gian tham gia buổi phỏng vấn này.
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Kết quả buổi phỏng vấn sẽ được nhà tuyển dụng cập nhật trên hệ thống trong thời gian tới.
            </p>

            <button
              onClick={handleLeaveRoom}
              className="mt-6 w-full rounded-2xl bg-primary py-3 text-xs font-bold text-white shadow-lg shadow-primary/30 transition hover:bg-primary-dark cursor-pointer"
            >
              Xác nhận & Thoát phòng
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
