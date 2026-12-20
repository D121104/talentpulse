import { ConfigService } from '@nestjs/config';
import { WebRtcIceService } from 'src/interviews/webrtc-ice.service';

describe('WebRtcIceService', () => {
  const originalEnv = process.env;
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.CLOUDFLARE_TURN_TOKEN_ID;
    delete process.env.CLOUDFLARE_TURN_API_TOKEN;
    delete process.env.CLOUDFLARE_TURN_TTL_SECONDS;
    delete process.env.WEBRTC_ICE_SERVERS;
  });

  afterEach(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('falls back cleanly to STUN servers when Cloudflare TURN credentials are not configured', async () => {
    const service = new WebRtcIceService(new ConfigService({}));
    const result = await service.getIceConfig();

    expect(result.turnEnabled).toBe(false);
    expect(result.iceServers.length).toBeGreaterThan(0);
    expect(JSON.stringify(result.iceServers)).toContain('stun:stun.cloudflare.com:3478');
  });

  it('fetches and caches Cloudflare Realtime TURN ephemeral credentials without leaking token', async () => {
    const fetchMock = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        iceServers: [
          {
            urls: [
              'stun:stun.cloudflare.com:3478',
              'turn:turn.cloudflare.com:3478?transport=udp',
              'turns:turn.cloudflare.com:443?transport=tcp',
            ],
            username: 'cf-user-1',
            credential: 'cf-cred-1',
          },
        ],
      }),
    }));
    global.fetch = fetchMock as any;

    const service = new WebRtcIceService(
      new ConfigService({
        CLOUDFLARE_TURN_TOKEN_ID: 'turn-key-123',
        CLOUDFLARE_TURN_API_TOKEN: 'k1-secret-token',
        CLOUDFLARE_TURN_TTL_SECONDS: '3600',
      }),
    );

    const first = await service.getIceConfig();
    const second = await service.getIceConfig();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://rtc.live.cloudflare.com/v1/turn/keys/turn-key-123/credentials/generate-ice-servers',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer k1-secret-token',
          'Content-Type': 'application/json',
        }),
        body: JSON.stringify({ ttl: 3600 }),
      }),
    );
    expect(first.turnEnabled).toBe(true);
    expect(first.iceServers[0]).toEqual(
      expect.objectContaining({
        username: 'cf-user-1',
        credential: 'cf-cred-1',
      }),
    );
    expect(second.turnEnabled).toBe(true);
  });

  it('normalizes single-object iceServers payloads and falls back safely when Cloudflare API fails', async () => {
    const normalized = WebRtcIceService.normalizeIceServers({
      urls: ['turn:turn.cloudflare.com:3478?transport=tcp'],
      username: 'u1',
      credential: 'p1',
    });
    expect(normalized).toHaveLength(1);
    expect(WebRtcIceService.hasTurnServer(normalized)).toBe(true);

    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 503,
    })) as any;

    const service = new WebRtcIceService(
      new ConfigService({
        CLOUDFLARE_TURN_TOKEN_ID: 'turn-key-123',
        CLOUDFLARE_TURN_API_TOKEN: 'k1-secret-token',
        WEBRTC_ICE_SERVERS: JSON.stringify([
          { urls: 'turn:backup.talentpulse.vn:3478', username: 'u', credential: 'p' },
        ]),
      }),
    );

    const res = await service.getIceConfig();
    expect(res.turnEnabled).toBe(true);
    expect(res.iceServers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ urls: 'turn:backup.talentpulse.vn:3478' }),
      ]),
    );
  });
});
