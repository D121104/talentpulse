import axios from 'axios';
import {
  MapRoutingService,
  decodePolyline,
  calculateHaversineKm,
} from 'src/jobs/map-routing.service';

describe('MapRoutingService', () => {
  const origin = { lat: 21.0285, lon: 105.8542 };
  const destA = { key: 'job-a', lat: 21.0173, lon: 105.7838 };
  const destB = { key: 'job-b', lat: 21.0173, lon: 105.7838 }; // Same coords as job-a
  const destC = { key: 'job-c', lat: 21.0385, lon: 105.7985 };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function createRedisMock() {
    const store = new Map<string, any>();
    return {
      store,
      getValue: jest.fn(async (key: string) => store.get(key) ?? null),
      setValue: jest.fn(async (key: string, value: any) => {
        store.set(key, value);
      }),
    };
  }

  function createConfigMock(values: Record<string, string | undefined>) {
    return {
      get: jest.fn((key: string) => values[key]),
    };
  }

  it('decodes encoded polyline points accurately', () => {
    const coords = decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
    expect(coords).toHaveLength(3);
    expect(coords[0][0]).toBeCloseTo(38.5, 4);
    expect(coords[0][1]).toBeCloseTo(-120.2, 4);
    expect(coords[1][0]).toBeCloseTo(40.7, 4);
    expect(coords[1][1]).toBeCloseTo(-120.95, 4);
    expect(coords[2][0]).toBeCloseTo(43.252, 3);
    expect(coords[2][1]).toBeCloseTo(-126.453, 3);
  });

  it('calls OpenRouteService Matrix v2 with deduplicated coords and caches results in Redis', async () => {
    const redis = createRedisMock();
    const config = createConfigMock({ ORS_API_KEY: 'test-ors-secret' });

    const axiosPost = jest.spyOn(axios, 'post').mockResolvedValueOnce({
      data: {
        distances: [[9420, 6870]],
        durations: [[1320, 960]],
      },
    } as any);

    const service = new MapRoutingService(config as any, redis as any);

    const first = await service.getDistanceMatrix(
      origin,
      [destA, destB, destC],
      'car',
    );

    expect(axiosPost).toHaveBeenCalledTimes(1);
    expect(axiosPost).toHaveBeenCalledWith(
      'https://api.heigit.org/openrouteservice/v2/matrix/driving-car',
      {
        locations: [
          [105.8542, 21.0285],
          [105.7838, 21.0173],
          [105.7985, 21.0385],
        ],
        sources: [0],
        destinations: [1, 2],
        metrics: ['distance', 'duration'],
        units: 'm',
      },
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'test-ors-secret',
        }),
      }),
    );
    expect(first.meta).toEqual({
      mode: 'car',
      provider: 'openrouteservice',
      isFallback: false,
    });
    expect(first.items.get('job-a')).toMatchObject({
      roadDistanceKm: 9.4,
      durationMinutes: 22,
      provider: 'openrouteservice',
    });
    expect(first.items.get('job-b')).toMatchObject({
      roadDistanceKm: 9.4,
      durationMinutes: 22,
      provider: 'openrouteservice',
    });
    expect(first.items.get('job-c')).toMatchObject({
      roadDistanceKm: 6.9,
      durationMinutes: 16,
      provider: 'openrouteservice',
    });

    // Second lookup for overlapping coordinates should hit Redis cache without calling ORS again
    const second = await service.getDistanceMatrix(
      origin,
      [destA, destC],
      'car',
    );
    expect(axiosPost).toHaveBeenCalledTimes(1);
    expect(second.items.get('job-c')?.roadDistanceKm).toBe(6.9);
  });

  it('falls back to OSRM on HTTP 429 rate limit and then straight-line when routing APIs fail', async () => {
    const redis = createRedisMock();
    const config = createConfigMock({ ORS_API_KEY: 'test-ors-secret' });
    const loggerWarnSpy = jest.fn();

    const service = new MapRoutingService(config as any, redis as any);
    (service as any).logger = { warn: loggerWarnSpy };

    const rateLimitError = new axios.AxiosError(
      'Too Many Requests',
      'ERR_BAD_REQUEST',
      undefined,
      undefined,
      { status: 429 } as any,
    );

    const axiosPost = jest
      .spyOn(axios, 'post')
      .mockRejectedValueOnce(rateLimitError);
    const axiosGet = jest.spyOn(axios, 'get').mockResolvedValueOnce({
      data: {
        distances: [[8200]],
        durations: [[1080]],
      },
    } as any);

    const osrmFallback = await service.getDistanceMatrix(
      origin,
      [destA],
      'car',
    );
    expect(axiosPost).toHaveBeenCalledTimes(1);
    expect(axiosGet).toHaveBeenCalledTimes(1);
    expect(osrmFallback.meta.provider).toBe('osrm');
    expect(osrmFallback.meta.isFallback).toBe(true);
    expect(osrmFallback.meta.fallbackReason).toContain('chạm giới hạn');
    expect(osrmFallback.items.get('job-a')?.roadDistanceKm).toBe(8.2);
    expect(loggerWarnSpy).toHaveBeenCalledWith(
      expect.not.stringContaining('test-ors-secret'),
    );

    // Clear cache and make BOTH ORS and OSRM fail on getRoute -> straight-line fallback
    redis.store.clear();
    axiosPost.mockRejectedValueOnce(new Error('ORS unavailable'));
    axiosGet.mockRejectedValueOnce(new Error('OSRM timeout'));

    const straightRoute = await service.getRoute(origin, destA, 'car');
    expect(straightRoute.provider).toBe('straight_line');
    expect(straightRoute.isFallback).toBe(true);
    expect(straightRoute.roadDistanceKm).toBeNull();
    expect(straightRoute.durationMinutes).toBeNull();
    expect(straightRoute.distanceKm).toBe(calculateHaversineKm(origin, destA));
    expect(straightRoute.coordinates).toEqual([
      [origin.lat, origin.lon],
      [destA.lat, destA.lon],
    ]);
  });

  it('fetches GeoJSON route geometry via OpenRouteService Directions v2 and reverses coordinates for Leaflet', async () => {
    const redis = createRedisMock();
    const config = createConfigMock({ ORS_API_KEY: 'test-ors-secret' });
    const service = new MapRoutingService(config as any, redis as any);

    const axiosPost = jest.spyOn(axios, 'post').mockResolvedValueOnce({
      data: {
        features: [
          {
            geometry: {
              coordinates: [
                [105.8542, 21.0285],
                [105.812, 21.022],
                [105.7838, 21.0173],
              ],
            },
            properties: {
              summary: {
                distance: 4320,
                duration: 780,
              },
            },
          },
        ],
      },
    } as any);

    const route = await service.getRoute(origin, destA, 'car');
    expect(axiosPost).toHaveBeenCalledWith(
      'https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson',
      {
        coordinates: [
          [105.8542, 21.0285],
          [105.7838, 21.0173],
        ],
      },
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'test-ors-secret',
        }),
      }),
    );
    expect(route.provider).toBe('openrouteservice');
    expect(route.roadDistanceKm).toBe(4.3);
    expect(route.durationMinutes).toBe(13);
    expect(route.isFallback).toBe(false);
    expect(route.coordinates).toEqual([
      [21.0285, 105.8542],
      [21.022, 105.812],
      [21.0173, 105.7838],
    ]);

    // Repeat call uses Redis route cache
    await service.getRoute(origin, destA, 'car');
    expect(axiosPost).toHaveBeenCalledTimes(1);
  });

  it('batches up to 50 uncached destinations into one single OSRM table request when ORS_API_KEY is unset', async () => {
    const redis = createRedisMock();
    const config = createConfigMock({});
    const service = new MapRoutingService(config as any, redis as any);

    const destinations = Array.from({ length: 25 }, (_, idx) => ({
      key: `job-${idx}`,
      lat: 21.01 + idx * 0.002,
      lon: 105.78 + idx * 0.002,
    }));

    const axiosGet = jest.spyOn(axios, 'get').mockResolvedValueOnce({
      data: {
        distances: [destinations.map((_, idx) => (idx + 1) * 500)],
        durations: [destinations.map((_, idx) => (idx + 1) * 90)],
      },
    } as any);

    const result = await service.getDistanceMatrix(
      origin,
      destinations,
      'car',
    );

    expect(axiosGet).toHaveBeenCalledTimes(1);
    expect(result.meta).toEqual({
      mode: 'car',
      provider: 'osrm',
      isFallback: false,
    });
    expect(result.items.get('job-24')).toMatchObject({
      roadDistanceKm: 12.5,
      durationMinutes: 38,
      provider: 'osrm',
    });
  });
});
