export const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

export function hasTurnRelayServer(iceServers?: RTCIceServer[]): boolean {
  if (!Array.isArray(iceServers)) return false;
  return iceServers.some((server) => {
    const urls = Array.isArray(server?.urls) ? server.urls : [server?.urls];
    return urls.some(
      (u) => typeof u === 'string' && /^turns?:/i.test(u.trim()),
    );
  });
}

function normalizeIceServerList(rawServers?: unknown[]): RTCIceServer[] {
  if (!Array.isArray(rawServers)) return [];
  return rawServers.filter(
    (item): item is RTCIceServer =>
      Boolean(item && typeof item === 'object' && (item as RTCIceServer).urls),
  );
}

/**
 * Builds RTCConfiguration combining runtime-supplied ICE/TURN servers (e.g. Cloudflare Realtime TURN
 * minted by backend), optional Vite build-time env JSON (`VITE_WEBRTC_ICE_SERVERS`), and STUN fallbacks.
 */
export function buildRtcConfiguration(
  rawEnvServers?: string,
  runtimeServers?: RTCIceServer[],
): RTCConfiguration {
  let customServers: RTCIceServer[] = [];
  if (rawEnvServers && typeof rawEnvServers === 'string') {
    try {
      const parsed = JSON.parse(rawEnvServers);
      customServers = normalizeIceServerList(parsed);
    } catch {
      customServers = [];
    }
  }

  return {
    iceServers: [
      ...normalizeIceServerList(runtimeServers),
      ...customServers,
      ...DEFAULT_ICE_SERVERS,
    ],
    iceCandidatePoolSize: 4,
  };
}

/**
 * Fixed Studio natural-voice audio constraints with automatic gain boost:
 * - Disables `noiseSuppression`, `googHighpassFilter`, and `googTypingNoiseDetection`
 *   so speech retains natural warmth and full tails.
 * - Enables `autoGainControl` + `echoCancellation` so quiet mics are boosted to clear
 *   conversational loudness via Chromium's native pipeline without cutting words.
 */
export function getAudioConstraints(deviceId?: string): MediaTrackConstraints {
  return {
    deviceId: deviceId ? { exact: deviceId } : undefined,
    echoCancellation: { ideal: true },
    noiseSuppression: { ideal: false },
    autoGainControl: { ideal: true },
    channelCount: { ideal: 1 },
    sampleRate: { ideal: 48000 },
    sampleSize: { ideal: 16 },
    googEchoCancellation: true,
    googAutoGainControl: true,
    googNoiseSuppression: false,
    googHighpassFilter: false,
    googTypingNoiseDetection: false,
    googAudioMirroring: false,
  } as MediaTrackConstraints;
}

/**
 * Optimizes Opus fmtp parameters inside SDP (RFC 7587) without stripping existing
 * valid flags or injecting non-fmtp tokens:
 * - `usedtx=0`: disables discontinuous transmission so tails/decay never cut out
 * - `useinbandfec=1`: recovers jitter/packet loss smoothly
 * - `maxaveragebitrate=128000`: high-headroom speech bitrate for warm, rounded tone
 */
export function tuneOpusSdp(sdp: string): string {
  if (!sdp || !sdp.includes('opus/48000')) return sdp;

  const lineEnding = sdp.includes('\r\n') ? '\r\n' : '\n';
  const lines = sdp.split(/\r?\n/);

  let opusPt: string | null = null;
  for (const line of lines) {
    const match = /^a=rtpmap:(\d+)\s+opus\/48000(?:\/2)?/i.exec(line);
    if (match) {
      opusPt = match[1];
      break;
    }
  }
  if (!opusPt) return sdp;

  const targetOverrides: Record<string, string> = {
    minptime: '10',
    useinbandfec: '1',
    usedtx: '0',
    maxaveragebitrate: '128000',
    maxplaybackrate: '48000',
    stereo: '0',
    'sprop-stereo': '0',
  };

  let fmtpUpdated = false;
  const fmtpPrefix = `a=fmtp:${opusPt} `;

  const nextLines = lines.map((line) => {
    if (!line.startsWith(fmtpPrefix)) return line;
    fmtpUpdated = true;
    const rawParams = line.slice(fmtpPrefix.length).trim();
    const paramMap = new Map<string, string>();
    for (const pair of rawParams.split(';')) {
      const trimmed = pair.trim();
      if (!trimmed) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const k = trimmed.slice(0, eqIdx).trim();
      const v = trimmed.slice(eqIdx + 1).trim();
      // Drop non-fmtp directives accidentally placed in fmtp by older implementations
      if (k === 'ptime' || k === 'maxptime' || k === 'cbr') continue;
      paramMap.set(k, v);
    }
    for (const [k, v] of Object.entries(targetOverrides)) {
      paramMap.set(k, v);
    }
    const merged = Array.from(paramMap.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join(';');
    return `${fmtpPrefix}${merged}`;
  });

  if (!fmtpUpdated) {
    const rtpmapPrefix = `a=rtpmap:${opusPt} `;
    const insertIdx = nextLines.findIndex((l) => l.startsWith(rtpmapPrefix));
    if (insertIdx !== -1) {
      const defaults = Object.entries(targetOverrides)
        .map(([k, v]) => `${k}=${v}`)
        .join(';');
      nextLines.splice(insertIdx + 1, 0, `${fmtpPrefix}${defaults}`);
    }
  }

  return nextLines.join(lineEnding);
}

/**
 * Deterministic Perfect Negotiation tie-breaker based on Socket IDs.
 */
export function isPolitePeer(
  localSocketId?: string | null,
  remoteSocketId?: string | null,
): boolean {
  if (!localSocketId || !remoteSocketId) return false;
  return localSocketId > remoteSocketId;
}

/**
 * Splits a chat message into plain text segments and clickable HTTP(S) URLs
 * without raw HTML interpolation.
 */
export function segmentChatMessageWithLinks(
  message: string,
): Array<{ type: 'text' | 'link'; value: string }> {
  if (!message) return [];
  const urlRegex = /(https?:\/\/[^\s<>()]+)/gi;
  const segments: Array<{ type: 'text' | 'link'; value: string }> = [];
  let lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = urlRegex.exec(message)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: 'text',
        value: message.slice(lastIndex, match.index),
      });
    }
    let url = match[0];
    while (/[.,!?;:]$/.test(url)) {
      url = url.slice(0, -1);
    }
    if (url) {
      segments.push({ type: 'link', value: url });
      lastIndex = match.index + url.length;
    } else {
      segments.push({ type: 'text', value: match[0] });
      lastIndex = match.index + match[0].length;
    }
  }

  if (lastIndex < message.length) {
    segments.push({ type: 'text', value: message.slice(lastIndex) });
  }

  return segments;
}
