import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { RedisService } from 'src/redis/redis.service';

export type MapTravelMode = 'bike' | 'car';
export type MapRoutingProvider = 'openrouteservice' | 'osrm' | 'straight_line';

export interface MapCoordinate {
  lat: number;
  lon: number;
}

export interface MapRouteDestination extends MapCoordinate {
  key: string;
}

export interface MapDistanceMatrixItem {
  key: string;
  roadDistanceKm: number | null;
  durationMinutes: number | null;
  provider: MapRoutingProvider;
}

export interface MapDistanceMatrixMeta {
  mode: MapTravelMode;
  provider: MapRoutingProvider;
  isFallback: boolean;
  fallbackReason?: string;
}

export interface MapDistanceMatrixResult {
  items: Map<string, MapDistanceMatrixItem>;
  meta: MapDistanceMatrixMeta;
}

export interface MapRouteResult {
  origin: MapCoordinate;
  destination: MapCoordinate;
  mode: MapTravelMode;
  provider: MapRoutingProvider;
  distanceKm: number;
  roadDistanceKm: number | null;
  durationMinutes: number | null;
  coordinates: [number, number][];
  isFallback: boolean;
  fallbackReason?: string;
}

const MATRIX_CACHE_TTL_SECONDS = 60 * 60 * 6;
const ROUTE_CACHE_TTL_SECONDS = 60 * 60 * 6;
const MAX_UNIQUE_DESTINATIONS = 50;
const ORS_TIMEOUT_MS = 3500;
const OSRM_TIMEOUT_MS = 3500;
const EARTH_RADIUS_KM = 6371;
const SAME_POINT_THRESHOLD_KM = 0.03;

export function normalizeTravelMode(mode?: string): MapTravelMode {
  return mode?.trim().toLowerCase() === 'bike' ? 'bike' : 'car';
}

export function roundDistanceKm(km: number): number {
  return Math.round(km * 10) / 10;
}

export function calculateHaversineKm(
  origin: MapCoordinate,
  destination: MapCoordinate,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(destination.lat - origin.lat);
  const dLon = toRad(destination.lon - origin.lon);
  const lat1 = toRad(origin.lat);
  const lat2 = toRad(destination.lat);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return roundDistanceKm(EARTH_RADIUS_KM * c);
}

/**
 * Decodes Google/encoded polyline strings into [lat, lon] pairs for Leaflet.
 */
export function decodePolyline(
  encoded: string,
  precision = 5,
): [number, number][] {
  if (!encoded || typeof encoded !== 'string') {
    return [];
  }

  const coordinates: [number, number][] = [];
  const factor = 10 ** precision;
  let index = 0;
  let lat = 0;
  let lon = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;

    do {
      if (index >= encoded.length) return coordinates;
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);

    const deltaLat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += deltaLat;

    shift = 0;
    result = 0;

    do {
      if (index >= encoded.length) return coordinates;
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);

    const deltaLon = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lon += deltaLon;

    coordinates.push([lat / factor, lon / factor]);
  }

  return coordinates;
}

function formatGridCell(coord: MapCoordinate): string {
  return `${coord.lat.toFixed(4)},${coord.lon.toFixed(4)}`;
}

function formatCoordKey(coord: MapCoordinate): string {
  return `${coord.lat.toFixed(5)},${coord.lon.toFixed(5)}`;
}

function chunkItems<T>(items: T[], chunkSize: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}

function isQuotaOrRateLimitError(error: unknown): boolean {
  if (!axios.isAxiosError(error)) return false;
  const status = error.response?.status;
  return status === 429 || status === 403 || status === 402;
}

function formatSafeErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    return status ? `HTTP ${status}` : error.code || error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return 'Unknown routing error';
}

function convertLonLatPairs(rawCoords: unknown): [number, number][] {
  if (!Array.isArray(rawCoords)) return [];
  return rawCoords
    .filter(
      (pair: unknown): pair is [number, number] =>
        Array.isArray(pair) &&
        pair.length >= 2 &&
        Number.isFinite(Number(pair[0])) &&
        Number.isFinite(Number(pair[1])),
    )
    .map((pair: [number, number]) => [Number(pair[1]), Number(pair[0])]);
}

@Injectable()
export class MapRoutingService {
  private readonly logger = new Logger(MapRoutingService.name);

  constructor(
    @Optional() private readonly configService?: ConfigService,
    @Optional() private readonly redisService?: RedisService,
  ) {}

  private getOrsApiKey(): string {
    const configured =
      this.configService?.get<string>('ORS_API_KEY') ??
      process.env.ORS_API_KEY ??
      '';
    return String(configured).trim();
  }

  private getOrsBaseUrl(): string {
    const configured =
      this.configService?.get<string>('ORS_BASE_URL') ??
      process.env.ORS_BASE_URL ??
      'https://api.heigit.org/openrouteservice';
    return String(configured).trim().replace(/\/+$/, '');
  }

  private getOsrmBaseUrl(): string {
    const configured =
      this.configService?.get<string>('OSRM_BASE_URL') ??
      process.env.OSRM_BASE_URL ??
      'https://router.project-osrm.org';
    return String(configured).trim().replace(/\/+$/, '');
  }

  hasOrsApiKey(): boolean {
    return Boolean(this.getOrsApiKey());
  }

  getDefaultProvider(): MapRoutingProvider {
    return this.hasOrsApiKey() ? 'openrouteservice' : 'osrm';
  }

  private mapOrsProfile(mode: MapTravelMode): 'cycling-regular' | 'driving-car' {
    return mode === 'bike' ? 'cycling-regular' : 'driving-car';
  }

  private async readCache<T>(key: string): Promise<T | null> {
    if (!this.redisService) return null;
    try {
      return await this.redisService.getValue<T>(key);
    } catch {
      return null;
    }
  }

  private async writeCache(
    key: string,
    value: unknown,
    ttlSeconds: number,
  ): Promise<void> {
    if (!this.redisService) return;
    try {
      await this.redisService.setValue(key, value, ttlSeconds);
    } catch {
      // Cache failures must never interrupt map search or routing.
    }
  }

  async getDistanceMatrix(
    origin: MapCoordinate,
    destinations: MapRouteDestination[],
    mode: MapTravelMode = 'car',
  ): Promise<MapDistanceMatrixResult> {
    const normalizedMode = normalizeTravelMode(mode);
    const items = new Map<string, MapDistanceMatrixItem>();

    if (destinations.length === 0) {
      return {
        items,
        meta: {
          mode: normalizedMode,
          provider: this.getDefaultProvider(),
          isFallback: false,
        },
      };
    }

    // Deduplicate destinations by coordinate so jobs at the same office share one matrix lookup.
    const uniqueByCoord = new Map<
      string,
      { coord: MapCoordinate; gridKey: string; destKeys: string[] }
    >();

    for (const dest of destinations) {
      const cKey = formatCoordKey(dest);
      const existing = uniqueByCoord.get(cKey);
      if (existing) {
        existing.destKeys.push(dest.key);
      } else {
        uniqueByCoord.set(cKey, {
          coord: { lat: dest.lat, lon: dest.lon },
          gridKey: formatGridCell(dest),
          destKeys: [dest.key],
        });
      }
    }

    const originGrid = formatGridCell(origin);
    const uniqueGroups = Array.from(uniqueByCoord.values()).slice(
      0,
      MAX_UNIQUE_DESTINATIONS,
    );
    const uncachedGroups: typeof uniqueGroups = [];
    let resolvedProvider: MapRoutingProvider | null = null;
    let orsFailed = false;
    let orsRateLimited = false;
    let osrmFailed = false;

    await Promise.all(
      uniqueGroups.map(async (group) => {
        if (
          calculateHaversineKm(origin, group.coord) < SAME_POINT_THRESHOLD_KM
        ) {
          for (const key of group.destKeys) {
            items.set(key, {
              key,
              roadDistanceKm: 0,
              durationMinutes: 1,
              provider: this.getDefaultProvider(),
            });
          }
          return;
        }

        const cacheKey = `map:matrix:v2:${normalizedMode}:${originGrid}:${group.gridKey}`;
        const cached = await this.readCache<{
          roadDistanceKm: number;
          durationMinutes: number;
          provider: MapRoutingProvider;
        }>(cacheKey);

        if (
          cached &&
          Number.isFinite(cached.roadDistanceKm) &&
          Number.isFinite(cached.durationMinutes)
        ) {
          resolvedProvider = resolvedProvider ?? cached.provider;
          for (const key of group.destKeys) {
            items.set(key, {
              key,
              roadDistanceKm: cached.roadDistanceKm,
              durationMinutes: cached.durationMinutes,
              provider: cached.provider,
            });
          }
          return;
        }

        uncachedGroups.push(group);
      }),
    );

    if (uncachedGroups.length > 0) {
      const orsKey = this.getOrsApiKey();
      const chunks = chunkItems(uncachedGroups, MAX_UNIQUE_DESTINATIONS);

      for (const chunk of chunks) {
        let resolvedInChunk = false;

        if (orsKey) {
          const orsResult = await this.fetchOrsMatrixChunk(
            origin,
            chunk.map((g) => g.coord),
            normalizedMode,
            orsKey,
          );

          if (orsResult.matches) {
            resolvedProvider = 'openrouteservice';
            resolvedInChunk = true;
            await Promise.all(
              chunk.map(async (group, idx) => {
                const match = orsResult.matches![idx];
                if (!match) return;
                const entry = {
                  roadDistanceKm: match.roadDistanceKm,
                  durationMinutes: match.durationMinutes,
                  provider: 'openrouteservice' as const,
                };
                for (const key of group.destKeys) {
                  items.set(key, { key, ...entry });
                }
                const cacheKey = `map:matrix:v2:${normalizedMode}:${originGrid}:${group.gridKey}`;
                await this.writeCache(
                  cacheKey,
                  entry,
                  MATRIX_CACHE_TTL_SECONDS,
                );
              }),
            );
          } else {
            orsFailed = true;
            if (orsResult.rateLimited) {
              orsRateLimited = true;
            }
          }
        }

        if (!resolvedInChunk) {
          const osrmMatches = await this.fetchOsrmMatrixChunk(
            origin,
            chunk.map((g) => g.coord),
          );

          if (osrmMatches) {
            resolvedProvider = resolvedProvider ?? 'osrm';
            await Promise.all(
              chunk.map(async (group, idx) => {
                const match = osrmMatches[idx];
                if (!match) return;
                const entry = {
                  roadDistanceKm: match.roadDistanceKm,
                  durationMinutes: match.durationMinutes,
                  provider: 'osrm' as const,
                };
                for (const key of group.destKeys) {
                  items.set(key, { key, ...entry });
                }
                const cacheKey = `map:matrix:v2:${normalizedMode}:${originGrid}:${group.gridKey}`;
                await this.writeCache(
                  cacheKey,
                  entry,
                  MATRIX_CACHE_TTL_SECONDS,
                );
              }),
            );
          } else {
            osrmFailed = true;
          }
        }
      }
    }

    if (items.size === 0 && (osrmFailed || orsFailed)) {
      return {
        items,
        meta: {
          mode: normalizedMode,
          provider: 'straight_line',
          isFallback: true,
          fallbackReason:
            'Không thể kết nối dịch vụ tính khoảng cách đường bộ, đang hiển thị theo đường chim bay.',
        },
      };
    }

    if (orsFailed && resolvedProvider === 'osrm') {
      return {
        items,
        meta: {
          mode: normalizedMode,
          provider: 'osrm',
          isFallback: true,
          fallbackReason: orsRateLimited
            ? 'OpenRouteService đã chạm giới hạn lượt gọi, hệ thống đã chuyển sang định tuyến dự phòng (OSRM).'
            : 'OpenRouteService tạm thời gián đoạn, hệ thống đã chuyển sang định tuyến dự phòng (OSRM).',
        },
      };
    }

    return {
      items,
      meta: {
        mode: normalizedMode,
        provider: resolvedProvider ?? this.getDefaultProvider(),
        isFallback: false,
      },
    };
  }

  async getRoute(
    origin: MapCoordinate,
    destination: MapCoordinate,
    mode: MapTravelMode = 'car',
  ): Promise<MapRouteResult> {
    const normalizedMode = normalizeTravelMode(mode);
    const straightKm = calculateHaversineKm(origin, destination);

    if (straightKm < SAME_POINT_THRESHOLD_KM) {
      return {
        origin,
        destination,
        mode: normalizedMode,
        provider: this.getDefaultProvider(),
        distanceKm: 0,
        roadDistanceKm: 0,
        durationMinutes: 1,
        coordinates: [
          [origin.lat, origin.lon],
          [destination.lat, destination.lon],
        ],
        isFallback: false,
      };
    }

    const cacheKey = `map:route:v2:${normalizedMode}:${formatGridCell(
      origin,
    )}:${formatGridCell(destination)}`;
    const cached = await this.readCache<MapRouteResult>(cacheKey);
    if (
      cached &&
      Array.isArray(cached.coordinates) &&
      cached.coordinates.length >= 2 &&
      cached.provider !== 'straight_line'
    ) {
      return {
        ...cached,
        origin,
        destination,
      };
    }

    const orsKey = this.getOrsApiKey();
    let orsFailed = false;
    let orsRateLimited = false;

    if (orsKey) {
      const orsResponse = await this.fetchOrsRoute(
        origin,
        destination,
        normalizedMode,
        orsKey,
      );
      if (orsResponse.route) {
        const result: MapRouteResult = {
          origin,
          destination,
          mode: normalizedMode,
          provider: 'openrouteservice',
          distanceKm: orsResponse.route.roadDistanceKm,
          roadDistanceKm: orsResponse.route.roadDistanceKm,
          durationMinutes: orsResponse.route.durationMinutes,
          coordinates: orsResponse.route.coordinates,
          isFallback: false,
        };
        await this.writeCache(cacheKey, result, ROUTE_CACHE_TTL_SECONDS);
        return result;
      }
      orsFailed = true;
      orsRateLimited = orsResponse.rateLimited;
    }

    const osrmRoute = await this.fetchOsrmRoute(origin, destination);
    if (osrmRoute) {
      const result: MapRouteResult = {
        origin,
        destination,
        mode: normalizedMode,
        provider: 'osrm',
        distanceKm: osrmRoute.roadDistanceKm,
        roadDistanceKm: osrmRoute.roadDistanceKm,
        durationMinutes: osrmRoute.durationMinutes,
        coordinates: osrmRoute.coordinates,
        isFallback: orsFailed,
        ...(orsFailed
          ? {
              fallbackReason: orsRateLimited
                ? 'OpenRouteService đã chạm giới hạn lượt gọi, đang hiển thị lộ trình dự phòng (OSRM).'
                : 'OpenRouteService tạm thời gián đoạn, đang hiển thị lộ trình dự phòng (OSRM).',
            }
          : {}),
      };
      await this.writeCache(cacheKey, result, ROUTE_CACHE_TTL_SECONDS);
      return result;
    }

    return {
      origin,
      destination,
      mode: normalizedMode,
      provider: 'straight_line',
      distanceKm: straightKm,
      roadDistanceKm: null,
      durationMinutes: null,
      coordinates: [
        [origin.lat, origin.lon],
        [destination.lat, destination.lon],
      ],
      isFallback: true,
      fallbackReason:
        'Không thể tải lộ trình đường bộ từ dịch vụ bản đồ, đang hiển thị đường nối trực tiếp.',
    };
  }

  private async fetchOrsMatrixChunk(
    origin: MapCoordinate,
    coords: MapCoordinate[],
    mode: MapTravelMode,
    apiKey: string,
  ): Promise<{
    matches: Array<{
      roadDistanceKm: number;
      durationMinutes: number;
    } | null> | null;
    rateLimited: boolean;
  }> {
    try {
      const locations = [
        [origin.lon, origin.lat],
        ...coords.map((c) => [c.lon, c.lat]),
      ];
      const destinations = coords.map((_, idx) => idx + 1);

      const response = await axios.post(
        `${this.getOrsBaseUrl()}/v2/matrix/${this.mapOrsProfile(mode)}`,
        {
          locations,
          sources: [0],
          destinations,
          metrics: ['distance', 'duration'],
          units: 'm',
        },
        {
          headers: {
            Authorization: apiKey,
            'Content-Type': 'application/json; charset=utf-8',
            Accept: 'application/json, application/geo+json',
          },
          timeout: ORS_TIMEOUT_MS,
        },
      );

      const distances = response.data?.distances?.[0];
      const durations = response.data?.durations?.[0];
      if (!Array.isArray(distances) || !Array.isArray(durations)) {
        return { matches: null, rateLimited: false };
      }

      const matches = coords.map((_, idx) => {
        const rawDist = distances[idx];
        const rawDur = durations[idx];
        if (rawDist == null || rawDur == null) {
          return null;
        }
        const distMeters = Number(rawDist);
        const durSeconds = Number(rawDur);
        if (!Number.isFinite(distMeters) || !Number.isFinite(durSeconds)) {
          return null;
        }
        return {
          roadDistanceKm: roundDistanceKm(distMeters / 1000),
          durationMinutes: Math.max(1, Math.round(durSeconds / 60)),
        };
      });

      return { matches, rateLimited: false };
    } catch (error) {
      const rateLimited = isQuotaOrRateLimitError(error);
      this.logger.warn(
        `OpenRouteService matrix fallback triggered (${formatSafeErrorMessage(
          error,
        )})`,
      );
      return { matches: null, rateLimited };
    }
  }

  private async fetchOsrmMatrixChunk(
    origin: MapCoordinate,
    coords: MapCoordinate[],
  ): Promise<Array<{
    roadDistanceKm: number;
    durationMinutes: number;
  } | null> | null> {
    try {
      const coordinateString = [origin, ...coords]
        .map((c) => `${c.lon},${c.lat}`)
        .join(';');
      const destIndices = coords.map((_, i) => i + 1).join(';');

      const response = await axios.get(
        `${this.getOsrmBaseUrl()}/table/v1/driving/${coordinateString}`,
        {
          params: {
            sources: '0',
            destinations: destIndices,
            annotations: 'distance,duration',
          },
          timeout: OSRM_TIMEOUT_MS,
        },
      );

      const distances = response.data?.distances?.[0];
      const durations = response.data?.durations?.[0];
      if (!Array.isArray(distances) || !Array.isArray(durations)) {
        return null;
      }

      return coords.map((_, idx) => {
        const rawDist = distances[idx];
        const rawDur = durations[idx];
        if (rawDist == null || rawDur == null) {
          return null;
        }
        const distMeters = Number(rawDist);
        const durSeconds = Number(rawDur);
        if (!Number.isFinite(distMeters) || !Number.isFinite(durSeconds)) {
          return null;
        }
        return {
          roadDistanceKm: roundDistanceKm(distMeters / 1000),
          durationMinutes: Math.max(1, Math.round(durSeconds / 60)),
        };
      });
    } catch (error) {
      this.logger.warn(
        `OSRM table lookup failed (${formatSafeErrorMessage(error)})`,
      );
      return null;
    }
  }

  private async fetchOrsRoute(
    origin: MapCoordinate,
    destination: MapCoordinate,
    mode: MapTravelMode,
    apiKey: string,
  ): Promise<{
    route: {
      roadDistanceKm: number;
      durationMinutes: number;
      coordinates: [number, number][];
    } | null;
    rateLimited: boolean;
  }> {
    try {
      const response = await axios.post(
        `${this.getOrsBaseUrl()}/v2/directions/${this.mapOrsProfile(
          mode,
        )}/geojson`,
        {
          coordinates: [
            [origin.lon, origin.lat],
            [destination.lon, destination.lat],
          ],
        },
        {
          headers: {
            Authorization: apiKey,
            'Content-Type': 'application/json; charset=utf-8',
            Accept: 'application/geo+json, application/json',
          },
          timeout: ORS_TIMEOUT_MS,
        },
      );

      const feature = response.data?.features?.[0];
      const coordinates = convertLonLatPairs(feature?.geometry?.coordinates);
      const summary = feature?.properties?.summary;
      const distMeters = Number(summary?.distance);
      const durSeconds = Number(summary?.duration);

      if (
        coordinates.length < 2 ||
        !Number.isFinite(distMeters) ||
        !Number.isFinite(durSeconds)
      ) {
        return { route: null, rateLimited: false };
      }

      return {
        route: {
          roadDistanceKm: roundDistanceKm(distMeters / 1000),
          durationMinutes: Math.max(1, Math.round(durSeconds / 60)),
          coordinates,
        },
        rateLimited: false,
      };
    } catch (error) {
      const rateLimited = isQuotaOrRateLimitError(error);
      this.logger.warn(
        `OpenRouteService directions fallback triggered (${formatSafeErrorMessage(
          error,
        )})`,
      );
      return { route: null, rateLimited };
    }
  }

  private async fetchOsrmRoute(
    origin: MapCoordinate,
    destination: MapCoordinate,
  ): Promise<{
    roadDistanceKm: number;
    durationMinutes: number;
    coordinates: [number, number][];
  } | null> {
    try {
      const coords = `${origin.lon},${origin.lat};${destination.lon},${destination.lat}`;
      const response = await axios.get(
        `${this.getOsrmBaseUrl()}/route/v1/driving/${coords}`,
        {
          params: {
            overview: 'full',
            geometries: 'geojson',
          },
          timeout: OSRM_TIMEOUT_MS,
        },
      );

      const route = response.data?.routes?.[0];
      const distMeters = Number(route?.distance);
      const durSeconds = Number(route?.duration);
      const coordinates = convertLonLatPairs(route?.geometry?.coordinates);

      if (
        !Number.isFinite(distMeters) ||
        !Number.isFinite(durSeconds) ||
        coordinates.length < 2
      ) {
        return null;
      }

      return {
        roadDistanceKm: roundDistanceKm(distMeters / 1000),
        durationMinutes: Math.max(1, Math.round(durSeconds / 60)),
        coordinates,
      };
    } catch (error) {
      this.logger.warn(
        `OSRM route lookup failed (${formatSafeErrorMessage(error)})`,
      );
      return null;
    }
  }
}
