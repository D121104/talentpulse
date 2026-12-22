import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { RedisService } from 'src/redis/redis.service';

export type MapTravelMode = 'bike' | 'car';
export type MapRoutingProvider = 'goong' | 'osrm' | 'straight_line';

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
const MATRIX_CHUNK_SIZE = 20;
const MAX_UNIQUE_DESTINATIONS = 50;
const GOONG_TIMEOUT_MS = 3500;
const OSRM_TIMEOUT_MS = 3500;
const EARTH_RADIUS_KM = 6371;
const SAME_POINT_THRESHOLD_KM = 0.03;

export function normalizeTravelMode(mode?: string): MapTravelMode {
  return mode?.trim().toLowerCase() === 'car' ? 'car' : 'bike';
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
 * Decodes Google/Goong encoded polyline strings into [lat, lon] pairs for Leaflet.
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

@Injectable()
export class MapRoutingService {
  private readonly logger = new Logger(MapRoutingService.name);

  constructor(
    @Optional() private readonly configService?: ConfigService,
    @Optional() private readonly redisService?: RedisService,
  ) {}

  private getGoongApiKey(): string {
    const configured =
      this.configService?.get<string>('GOONG_API_KEY') ??
      process.env.GOONG_API_KEY ??
      '';
    return String(configured).trim();
  }

  private getOsrmBaseUrl(): string {
    const configured =
      this.configService?.get<string>('OSRM_BASE_URL') ??
      process.env.OSRM_BASE_URL ??
      'https://router.project-osrm.org';
    return String(configured).trim().replace(/\/+$/, '');
  }

  hasGoongApiKey(): boolean {
    return Boolean(this.getGoongApiKey());
  }

  getDefaultProvider(): MapRoutingProvider {
    return this.hasGoongApiKey() ? 'goong' : 'osrm';
  }

  private mapGoongVehicle(mode: MapTravelMode): 'motorcycle' | 'car' {
    return mode === 'car' ? 'car' : 'motorcycle';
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
    mode: MapTravelMode = 'bike',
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
    let goongFailed = false;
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

        const cacheKey = `map:matrix:v1:${normalizedMode}:${originGrid}:${group.gridKey}`;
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
      const goongKey = this.getGoongApiKey();
      const effectiveChunkSize = goongKey
        ? MATRIX_CHUNK_SIZE
        : MAX_UNIQUE_DESTINATIONS;
      const chunks = chunkItems(uncachedGroups, effectiveChunkSize);

      for (const chunk of chunks) {
        let resolvedInChunk = false;

        if (goongKey) {
          const goongMatches = await this.fetchGoongMatrixChunk(
            origin,
            chunk.map((g) => g.coord),
            normalizedMode,
            goongKey,
          );

          if (goongMatches) {
            resolvedProvider = 'goong';
            resolvedInChunk = true;
            await Promise.all(
              chunk.map(async (group, idx) => {
                const match = goongMatches[idx];
                if (!match) return;
                const entry = {
                  roadDistanceKm: match.roadDistanceKm,
                  durationMinutes: match.durationMinutes,
                  provider: 'goong' as const,
                };
                for (const key of group.destKeys) {
                  items.set(key, { key, ...entry });
                }
                const cacheKey = `map:matrix:v1:${normalizedMode}:${originGrid}:${group.gridKey}`;
                await this.writeCache(
                  cacheKey,
                  entry,
                  MATRIX_CACHE_TTL_SECONDS,
                );
              }),
            );
          } else {
            goongFailed = true;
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
                const cacheKey = `map:matrix:v1:${normalizedMode}:${originGrid}:${group.gridKey}`;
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

    if (items.size === 0 && (osrmFailed || goongFailed)) {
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

    if (goongFailed && resolvedProvider === 'osrm') {
      return {
        items,
        meta: {
          mode: normalizedMode,
          provider: 'osrm',
          isFallback: true,
          fallbackReason:
            'Goong Maps tạm thời gián đoạn, hệ thống đã chuyển sang định tuyến dự phòng (OSRM).',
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
    mode: MapTravelMode = 'bike',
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

    const cacheKey = `map:route:v1:${normalizedMode}:${formatGridCell(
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

    const goongKey = this.getGoongApiKey();
    let goongFailed = false;

    if (goongKey) {
      const goongRoute = await this.fetchGoongRoute(
        origin,
        destination,
        normalizedMode,
        goongKey,
      );
      if (goongRoute) {
        const result: MapRouteResult = {
          origin,
          destination,
          mode: normalizedMode,
          provider: 'goong',
          distanceKm: goongRoute.roadDistanceKm,
          roadDistanceKm: goongRoute.roadDistanceKm,
          durationMinutes: goongRoute.durationMinutes,
          coordinates: goongRoute.coordinates,
          isFallback: false,
        };
        await this.writeCache(cacheKey, result, ROUTE_CACHE_TTL_SECONDS);
        return result;
      }
      goongFailed = true;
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
        isFallback: goongFailed,
        ...(goongFailed
          ? {
              fallbackReason:
                'Goong Maps tạm thời gián đoạn, đang hiển thị lộ trình dự phòng (OSRM).',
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

  private async fetchGoongMatrixChunk(
    origin: MapCoordinate,
    coords: MapCoordinate[],
    mode: MapTravelMode,
    apiKey: string,
  ): Promise<Array<{
    roadDistanceKm: number;
    durationMinutes: number;
  } | null> | null> {
    try {
      const destinationsParam = coords
        .map((c) => `${c.lat},${c.lon}`)
        .join('|');
      const response = await axios.get(
        'https://rsapi.goong.io/v2/distancematrix',
        {
          params: {
            origins: `${origin.lat},${origin.lon}`,
            destinations: destinationsParam,
            vehicle: this.mapGoongVehicle(mode),
            api_key: apiKey,
          },
          timeout: GOONG_TIMEOUT_MS,
        },
      );

      const elements = response.data?.rows?.[0]?.elements;
      if (!Array.isArray(elements) || elements.length === 0) {
        return null;
      }

      return coords.map((_, idx) => {
        const el = elements[idx];
        const distMeters = Number(el?.distance?.value);
        const durSeconds = Number(el?.duration?.value);
        if (
          el?.status !== 'OK' ||
          !Number.isFinite(distMeters) ||
          !Number.isFinite(durSeconds)
        ) {
          return null;
        }
        return {
          roadDistanceKm: roundDistanceKm(distMeters / 1000),
          durationMinutes: Math.max(1, Math.round(durSeconds / 60)),
        };
      });
    } catch (error) {
      this.logger.warn(
        `Goong Distance Matrix fallback triggered (${formatSafeErrorMessage(
          error,
        )})`,
      );
      return null;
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
        const distMeters = Number(distances[idx]);
        const durSeconds = Number(durations[idx]);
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

  private async fetchGoongRoute(
    origin: MapCoordinate,
    destination: MapCoordinate,
    mode: MapTravelMode,
    apiKey: string,
  ): Promise<{
    roadDistanceKm: number;
    durationMinutes: number;
    coordinates: [number, number][];
  } | null> {
    try {
      const response = await axios.get('https://rsapi.goong.io/v2/direction', {
        params: {
          origin: `${origin.lat},${origin.lon}`,
          destination: `${destination.lat},${destination.lon}`,
          vehicle: this.mapGoongVehicle(mode),
          api_key: apiKey,
        },
        timeout: GOONG_TIMEOUT_MS,
      });

      const route = response.data?.routes?.[0];
      const legs = Array.isArray(route?.legs) ? route.legs : [];
      const encoded = route?.overview_polyline?.points;
      const coordinates = decodePolyline(encoded);

      if (legs.length === 0 || coordinates.length < 2) {
        return null;
      }

      let totalMeters = 0;
      let totalSeconds = 0;
      for (const leg of legs) {
        const legDist = Number(leg?.distance?.value);
        const legDur = Number(leg?.duration?.value);
        if (!Number.isFinite(legDist) || !Number.isFinite(legDur)) {
          return null;
        }
        totalMeters += legDist;
        totalSeconds += legDur;
      }

      return {
        roadDistanceKm: roundDistanceKm(totalMeters / 1000),
        durationMinutes: Math.max(1, Math.round(totalSeconds / 60)),
        coordinates,
      };
    } catch (error) {
      this.logger.warn(
        `Goong Directions fallback triggered (${formatSafeErrorMessage(
          error,
        )})`,
      );
      return null;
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
      const rawCoords = route?.geometry?.coordinates;

      if (
        !Number.isFinite(distMeters) ||
        !Number.isFinite(durSeconds) ||
        !Array.isArray(rawCoords) ||
        rawCoords.length < 2
      ) {
        return null;
      }

      const coordinates: [number, number][] = rawCoords
        .filter(
          (pair: unknown): pair is [number, number] =>
            Array.isArray(pair) &&
            pair.length >= 2 &&
            Number.isFinite(Number(pair[0])) &&
            Number.isFinite(Number(pair[1])),
        )
        .map((pair: [number, number]) => [Number(pair[1]), Number(pair[0])]);

      if (coordinates.length < 2) {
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
