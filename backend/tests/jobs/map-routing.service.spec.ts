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

  it('decodes Google/Goong encoded polyline points accurately', () => {
    const decoded = decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
    expect(decoded).toHaveLength(3);
    expect(decoded[0][0]).toBeCloseTo(38.5, 4);
    expect(decoded[0][1]).toBeCloseTo(-120.2, 4);
    expect(decoded[1][0]).toBeCloseTo(40.7, 4);
    expect(decoded[1][1]).toBeCloseTo(-120.95, 4);
    expect(decoded[2][0]).toBeCloseTo(43.252, 3);
    expect(decoded[2][1]).toBeCloseTo(-126.453, 3);
    expect(decodePolyline('')).toEqual([]);
  });

  it('calls Goong Distance Matrix v2 with deduplicated coords and caches results in Redis', async () => {
    const redis = createRedisMock();
    const config = createConfigMock({ GOONG_API_KEY: 'test-goong-secret' });
    const axiosGet = jest.spyOn(axios, 'get').mockResolvedValueOnce({
      data: {
        rows: [
          {
            elements: [
              {
                status: 'OK',
                distance: { value: 9420 },
                duration: { value: 1320 },
              },
              {
                status: 'OK',
                distance: { value: 6850 },
                duration: { value: 960 },
              },
            ],
          },
        ],
      },
    } as any);

    const service = new MapRoutingService(config as any, redis as any);

    const first = await service.getDistanceMatrix(
      origin,
      [destA, destB, destC],
      'bike',
    );

    expect(axiosGet).toHaveBeenCalledTimes(1);
    expect(axiosGet).toHaveBeenCalledWith(
      'https://rsapi.goong.io/v2/distancematrix',
      expect.objectContaining({
        params: expect.objectContaining({
          origins: '21.0285,105.8542',
          destinations: '21.0173,105.7838|21.0385,105.7985',
          vehicle: 'motorcycle',
        }),
      }),
    );
    expect(first.meta).toEqual({
      mode: 'bike',
      provider: 'goong',
      isFallback: false,
    });
    expect(first.items.get('job-a')).toMatchObject({
      roadDistanceKm: 9.4,
      durationMinutes: 22,
      provider: 'goong',
    });
    expect(first.items.get('job-b')).toMatchObject({
      roadDistanceKm: 9.4,
      durationMinutes: 22,
      provider: 'goong',
    });
    expect(first.items.get('job-c')).toMatchObject({
      roadDistanceKm: 6.9,
      durationMinutes: 16,
      provider: 'goong',
    });

    // Second lookup for overlapping coordinates should hit Redis cache without calling Goong again
    const second = await service.getDistanceMatrix(
      origin,
      [destA, destC],
      'bike',
    );
    expect(axiosGet).toHaveBeenCalledTimes(1);
    expect(second.items.get('job-c')?.roadDistanceKm).toBe(6.9);
  });

  it('falls back to OSRM and then straight-line when routing APIs fail', async () => {
    const redis = createRedisMock();
    const config = createConfigMock({ GOONG_API_KEY: 'test-goong-secret' });
    const loggerWarnSpy = jest.fn();

    const service = new MapRoutingService(config as any, redis as any);
    (service as any).logger = { warn: loggerWarnSpy };

    const axiosGet = jest
      .spyOn(axios, 'get')
      // 1st call: Goong matrix fails
      .mockRejectedValueOnce(new Error('Goong quota exceeded'))
      // 2nd call: OSRM fallback matrix succeeds
      .mockResolvedValueOnce({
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
    expect(axiosGet).toHaveBeenCalledTimes(2);
    expect(osrmFallback.meta.provider).toBe('osrm');
    expect(osrmFallback.meta.isFallback).toBe(true);
    expect(osrmFallback.items.get('job-a')?.roadDistanceKm).toBe(8.2);
    expect(loggerWarnSpy).toHaveBeenCalledWith(
      expect.not.stringContaining('test-goong-secret'),
    );

    // Clear cache and make BOTH Goong and OSRM fail on getRoute -> straight-line fallback
    redis.store.clear();
    axiosGet
      .mockRejectedValueOnce(new Error('Goong unavailable'))
      .mockRejectedValueOnce(new Error('OSRM timeout'));

    const straightRoute = await service.getRoute(origin, destA, 'bike');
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

  it('fetches and decodes polyline route geometry via Goong Directions v2', async () => {
    const redis = createRedisMock();
    const config = createConfigMock({ GOONG_API_KEY: 'test-goong-secret' });
    const service = new MapRoutingService(config as any, redis as any);

    const axiosGet = jest.spyOn(axios, 'get').mockResolvedValueOnce({
      data: {
        routes: [
          {
            legs: [
              {
                distance: { value: 4320 },
                duration: { value: 780 },
              },
            ],
            overview_polyline: {
              points: '_p~iF~ps|U_ulLnnqC_mqNvxq`@',
            },
          },
        ],
      },
    } as any);

    const route = await service.getRoute(origin, destA, 'car');
    expect(axiosGet).toHaveBeenCalledWith(
      'https://rsapi.goong.io/v2/direction',
      expect.objectContaining({
        params: expect.objectContaining({
          origin: '21.0285,105.8542',
          destination: '21.0173,105.7838',
          vehicle: 'car',
        }),
      }),
    );
    expect(route.provider).toBe('goong');
    expect(route.roadDistanceKm).toBe(4.3);
    expect(route.durationMinutes).toBe(13);
    expect(route.isFallback).toBe(false);
    expect(route.coordinates).toHaveLength(3);

    // Repeat call uses Redis route cache
    await service.getRoute(origin, destA, 'car');
    expect(axiosGet).toHaveBeenCalledTimes(1);
  });

  it('batches up to 50 uncached destinations into one single OSRM table request when GOONG_API_KEY is unset', async () => {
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
      'bike',
    );

    expect(axiosGet).toHaveBeenCalledTimes(1);
    expect(result.meta).toEqual({
      mode: 'bike',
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
