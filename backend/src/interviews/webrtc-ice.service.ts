import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface RtcIceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface ResolvedWebRtcIceConfig {
  iceServers: RtcIceServerConfig[];
  turnEnabled: boolean;
}

export const DEFAULT_STUN_ICE_SERVERS: RtcIceServerConfig[] = [
  { urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] },
];

const DEFAULT_TURN_TTL_SECONDS = 86400;
const MIN_TURN_TTL_SECONDS = 60;
const MAX_TURN_TTL_SECONDS = 86400;
const REQUEST_TIMEOUT_MS = 3500;
const MAX_MEMORY_CACHE_MS = 30 * 60 * 1000;

interface CachedTurnEntry {
  cacheKey: string;
  expiresAtMs: number;
  servers: RtcIceServerConfig[];
}

/**
 * Resolves runtime WebRTC ICE/TURN servers for online interview rooms.
 * Prefers Cloudflare Realtime TURN ephemeral credentials when configured via
 * `CLOUDFLARE_TURN_TOKEN_ID` and `CLOUDFLARE_TURN_API_TOKEN`, with optional static
 * `WEBRTC_ICE_SERVERS` JSON and safe STUN fallback.
 */
@Injectable()
export class WebRtcIceService {
  private readonly logger = new Logger(WebRtcIceService.name);
  private cachedTurnEntry: CachedTurnEntry | null = null;
  private inFlightPromise: Promise<RtcIceServerConfig[]> | null = null;

  constructor(@Optional() private readonly configService?: ConfigService) {}

  private getEnv(name: string): string {
    const val = this.configService?.get<string>(name) ?? process.env[name] ?? '';
    return String(val).trim();
  }

  private getTtlSeconds(): number {
    const raw = this.getEnv('CLOUDFLARE_TURN_TTL_SECONDS');
    if (!raw) return DEFAULT_TURN_TTL_SECONDS;
    const parsed = Number(raw);
    if (!Number.isInteger(parsed)) return DEFAULT_TURN_TTL_SECONDS;
    return Math.min(
      MAX_TURN_TTL_SECONDS,
      Math.max(MIN_TURN_TTL_SECONDS, parsed),
    );
  }

  /**
   * Normalizes single-object or array ICE server payloads from static env JSON
   * or Cloudflare's `/credentials/generate-ice-servers` / `/credentials/generate` API.
   */
  public static normalizeIceServers(raw: unknown): RtcIceServerConfig[] {
    if (!raw) return [];
    const items = Array.isArray(raw) ? raw : [raw];
    const normalized: RtcIceServerConfig[] = [];

    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const candidate = item as Record<string, unknown>;
      const rawUrls = candidate.urls;

      let urls: string | string[] | null = null;
      if (typeof rawUrls === 'string' && rawUrls.trim()) {
        urls = rawUrls.trim();
      } else if (Array.isArray(rawUrls)) {
        const list = rawUrls
          .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
          .map((u) => u.trim());
        if (list.length > 0) {
          urls = list;
        }
      }
      if (!urls) continue;

      const server: RtcIceServerConfig = { urls };
      if (typeof candidate.username === 'string' && candidate.username.length > 0) {
        server.username = candidate.username;
      }
      if (
        typeof candidate.credential === 'string' &&
        candidate.credential.length > 0
      ) {
        server.credential = candidate.credential;
      }
      normalized.push(server);
    }

    return normalized;
  }

  public static hasTurnServer(servers: RtcIceServerConfig[]): boolean {
    return servers.some((server) => {
      const urls = Array.isArray(server.urls) ? server.urls : [server.urls];
      return urls.some(
        (u) => /^turns?:/i.test(u.trim()),
      );
    });
  }

  private getStaticIceServers(): RtcIceServerConfig[] {
    const raw = this.getEnv('WEBRTC_ICE_SERVERS');
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return WebRtcIceService.normalizeIceServers(parsed);
    } catch {
      this.logger.warn('WEBRTC_ICE_SERVERS is not valid JSON; ignoring static override.');
      return [];
    }
  }

  private async fetchCloudflareTurnServers(
    tokenId: string,
    apiToken: string,
    ttlSeconds: number,
  ): Promise<RtcIceServerConfig[]> {
    const cacheKey = `${tokenId}:${ttlSeconds}`;
    const now = Date.now();
    if (
      this.cachedTurnEntry &&
      this.cachedTurnEntry.cacheKey === cacheKey &&
      this.cachedTurnEntry.expiresAtMs > now
    ) {
      return this.cachedTurnEntry.servers;
    }

    if (this.inFlightPromise) {
      return this.inFlightPromise;
    }

    const endpoint = `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(tokenId)}/credentials/generate-ice-servers`;

    this.inFlightPromise = (async () => {
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ ttl: ttlSeconds }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });

        if (!res.ok) {
          this.logger.warn(
            `Cloudflare TURN credential request returned HTTP ${res.status}`,
          );
          return [];
        }

        const payload = (await res.json()) as { iceServers?: unknown };
        const servers = WebRtcIceService.normalizeIceServers(payload?.iceServers);
        if (servers.length === 0) {
          this.logger.warn(
            'Cloudflare TURN response contained no usable iceServers.',
          );
          return [];
        }

        const cacheDurationMs = Math.min(
          MAX_MEMORY_CACHE_MS,
          Math.max(15_000, Math.floor((ttlSeconds * 1000) / 2)),
        );
        this.cachedTurnEntry = {
          cacheKey,
          expiresAtMs: Date.now() + cacheDurationMs,
          servers,
        };
        return servers;
      } catch (err: any) {
        this.logger.warn(
          `Cloudflare TURN lookup failed (${err?.name || 'Error'}), falling back cleanly.`,
        );
        return [];
      } finally {
        this.inFlightPromise = null;
      }
    })();

    return this.inFlightPromise;
  }

  public async getIceConfig(): Promise<ResolvedWebRtcIceConfig> {
    const staticServers = this.getStaticIceServers();
    const tokenId = this.getEnv('CLOUDFLARE_TURN_TOKEN_ID');
    const apiToken = this.getEnv('CLOUDFLARE_TURN_API_TOKEN');

    let cloudflareServers: RtcIceServerConfig[] = [];
    if (tokenId && apiToken) {
      cloudflareServers = await this.fetchCloudflareTurnServers(
        tokenId,
        apiToken,
        this.getTtlSeconds(),
      );
    }

    const combined = [
      ...cloudflareServers,
      ...staticServers,
      ...DEFAULT_STUN_ICE_SERVERS,
    ];

    return {
      iceServers: combined,
      turnEnabled: WebRtcIceService.hasTurnServer(combined),
    };
  }
}
