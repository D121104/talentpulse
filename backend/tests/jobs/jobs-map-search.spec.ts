import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { JobsService } from 'src/jobs/jobs.service';
import { Role } from 'src/decorator/customize';

describe('JobsService map search & coordinate sync', () => {
  function createQueryBuilderMock(
    entities: any[] = [],
    raw: any[] = [],
    rawClusterRows?: any[],
  ) {
    const qb: any = {
      andWhere: jest.fn(),
      addSelect: jest.fn(),
      orderBy: jest.fn(),
      offset: jest.fn(),
      limit: jest.fn(),
      getCount: jest.fn().mockResolvedValue(entities.length),
      getRawAndEntities: jest.fn().mockResolvedValue({ entities, raw }),
    };
    qb.andWhere.mockReturnValue(qb);
    qb.addSelect.mockReturnValue(qb);
    qb.orderBy.mockReturnValue(qb);
    qb.offset.mockReturnValue(qb);
    qb.limit.mockReturnValue(qb);

    if (rawClusterRows) {
      const clusterQb: any = {
        select: jest.fn(),
        addSelect: jest.fn(),
        groupBy: jest.fn(),
        addGroupBy: jest.fn(),
        orderBy: jest.fn(),
        limit: jest.fn(),
        getRawMany: jest.fn().mockResolvedValue(rawClusterRows),
      };
      clusterQb.select.mockReturnValue(clusterQb);
      clusterQb.addSelect.mockReturnValue(clusterQb);
      clusterQb.groupBy.mockReturnValue(clusterQb);
      clusterQb.addGroupBy.mockReturnValue(clusterQb);
      clusterQb.orderBy.mockReturnValue(clusterQb);
      clusterQb.limit.mockReturnValue(clusterQb);
      qb.clone = jest.fn().mockReturnValue(clusterQb);
    }

    return qb;
  }

  function buildService(options?: {
    isCandidatePremium?: boolean;
    qb?: any;
    activeJob?: any;
    nonDeletedJob?: any;
    company?: any;
    mapRoutingService?: any;
  }) {
    const qb = options?.qb ?? createQueryBuilderMock();
    const jobRepo: any = {
      findOne: jest.fn(),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    const companyRepo: any = {
      findOne: jest.fn().mockResolvedValue(options?.company ?? null),
    };
    const activeJobQueryService: any = {
      createActiveQuery: jest.fn().mockReturnValue(qb),
      findActiveById: jest.fn().mockResolvedValue(options?.activeJob ?? null),
      findNonDeletedById: jest
        .fn()
        .mockResolvedValue(options?.nonDeletedJob ?? null),
    };
    const usersService: any = {
      isCandidatePremium: jest
        .fn()
        .mockReturnValue(options?.isCandidatePremium ?? true),
      findOneByEmail: jest.fn().mockResolvedValue({
        _id: 'hr-1',
        email: 'hr@example.com',
        company: { _id: 'comp-1', name: 'Test Co' },
      }),
    };
    const redisService: any = {
      invalidateJobsCache: jest.fn().mockResolvedValue(undefined),
    };
    const jobIndexingService: any = {
      enqueue: jest.fn().mockResolvedValue(undefined),
    };
    const cvProcessingService: any = {
      reprocessAllCVsForJob: jest.fn().mockResolvedValue(undefined),
    };
    const jobSyncQueue: any = {
      add: jest.fn().mockResolvedValue(undefined),
    };

    const service = new JobsService(
      jobRepo,
      redisService,
      companyRepo,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      usersService,
      {} as any,
      cvProcessingService,
      activeJobQueryService,
      jobIndexingService,
      {} as any,
      jobSyncQueue,
      undefined,
      undefined,
      undefined,
      options?.mapRoutingService,
    );

    return {
      service,
      qb,
      jobRepo,
      activeJobQueryService,
      usersService,
    };
  }

  it('rejects non-premium candidates from map search', async () => {
    const { service } = buildService({ isCandidatePremium: false });

    await expect(
      service.searchJobsByLocation(
        { lat: 21.0285, lon: 105.8542, radiusKm: 10 },
        { _id: 'user-1', role: Role.USER } as any,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects out-of-range coordinates', async () => {
    const { service } = buildService({ isCandidatePremium: true });

    await expect(
      service.searchJobsByLocation({ lat: 120, lon: 105.8542, radiusKm: 10 }, {
        _id: 'user-1',
        role: Role.USER,
      } as any),
    ).rejects.toThrow(BadRequestException);
  });

  it('queries through ActiveJobQueryService and clamps radiusKm', async () => {
    const qb = createQueryBuilderMock(
      [{ _id: 'job-1', name: 'Backend Engineer', lat: 21.02, lon: 105.8 }],
      [{ distance_km: '2.34', effective_lat: '21.02', effective_lon: '105.8' }],
    );
    const { service, activeJobQueryService } = buildService({
      isCandidatePremium: true,
      qb,
    });

    const response = await service.searchJobsByLocation(
      {
        lat: 21.0285,
        lon: 105.8542,
        radiusKm: 500,
        query: 'Hà Nội',
        level: 'SENIOR',
        workingModel: 'Hybrid',
        negotiable: true,
        page: 1,
        limit: 20,
      },
      { _id: 'user-1', role: Role.USER } as any,
    );

    expect(activeJobQueryService.createActiveQuery).toHaveBeenCalledTimes(1);
    expect(qb.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('ST_DWithin'),
      expect.objectContaining({
        lat: 21.0285,
        lon: 105.8542,
        radiusMeters: 200000,
      }),
    );
    expect(qb.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('translate('),
      expect.objectContaining({ qNorm: '%ha noi%' }),
    );
    expect(qb.andWhere).toHaveBeenCalledWith(
      'LOWER(job."workingModel") LIKE :workingModelFilter',
      { workingModelFilter: '%hybrid%' },
    );
    expect(qb.andWhere).toHaveBeenCalledWith('(job.salary IS NULL OR job.salary <= 0)');
    expect(qb.getCount).toHaveBeenCalledTimes(1);
    expect(response.meta.total).toBe(1);
    expect(response.result[0]).toMatchObject({
      _id: 'job-1',
      lat: 21.02,
      lon: 105.8,
      distanceKm: 2.3,
    });
  });

  it('syncs locationPoint when JobsService.update receives coordinates', async () => {
    const { service, jobRepo } = buildService({
      nonDeletedJob: {
        _id: 'job-1',
        description: 'Old',
        lat: null,
        lon: null,
        company: { _id: 'comp-1', name: 'Test Co' },
      },
    });

    await service.update(
      'job-1',
      { lat: 21.0173, lon: 105.7838 } as any,
      { _id: 'hr-1', email: 'hr@example.com', role: Role.HR } as any,
    );

    expect(jobRepo.update).toHaveBeenCalledWith(
      'job-1',
      expect.objectContaining({
        lat: 21.0173,
        lon: 105.7838,
        locationPoint: {
          type: 'Point',
          coordinates: [105.7838, 21.0173],
        },
      }),
    );
  });

  it('keeps public findOne strict to active jobs without non-active fallback', async () => {
    const { service, activeJobQueryService } = buildService({
      activeJob: null,
      nonDeletedJob: { _id: 'job-expired', isActive: true },
    });

    expect(service.findOne('job-expired')).rejects.toThrow(
      'Job not found',
    );
    expect(activeJobQueryService.findNonDeletedById).not.toHaveBeenCalled();
  });

  it('enriches and reorders jobs by road distance via MapRoutingService', async () => {
    const qb = createQueryBuilderMock(
      [
        { _id: 'job-near-straight', name: 'Job A', lat: 21.02, lon: 105.8 },
        { _id: 'job-shorter-road', name: 'Job B', lat: 21.03, lon: 105.82 },
      ],
      [
        { distance_km: '1.8', effective_lat: '21.02', effective_lon: '105.8' },
        { distance_km: '3.2', effective_lat: '21.03', effective_lon: '105.82' },
      ],
    );

    const matrixItems = new Map<string, any>([
      [
        'job-near-straight',
        {
          key: 'job-near-straight',
          roadDistanceKm: 5.4,
          durationMinutes: 18,
          provider: 'openrouteservice',
        },
      ],
      [
        'job-shorter-road',
        {
          key: 'job-shorter-road',
          roadDistanceKm: 2.1,
          durationMinutes: 7,
          provider: 'openrouteservice',
        },
      ],
    ]);

    const mapRoutingService = {
      getDefaultProvider: jest.fn().mockReturnValue('openrouteservice'),
      getDistanceMatrix: jest.fn().mockResolvedValue({
        items: matrixItems,
        meta: { mode: 'car', provider: 'openrouteservice', isFallback: false },
      }),
    };

    const { service } = buildService({
      isCandidatePremium: true,
      qb,
      mapRoutingService,
    });

    const response = await service.searchJobsByLocation(
      {
        lat: 21.0285,
        lon: 105.8542,
        radiusKm: 10,
        mode: 'car',
        page: 1,
        limit: 20,
      },
      { _id: 'user-1', role: Role.USER } as any,
    );

    expect(mapRoutingService.getDistanceMatrix).toHaveBeenCalledTimes(1);
    expect(response.meta.routing).toEqual({
      mode: 'car',
      provider: 'openrouteservice',
      isFallback: false,
    });
    expect(response.result.map((j: any) => j._id)).toEqual([
      'job-shorter-road',
      'job-near-straight',
    ]);
    expect(response.result[0]).toMatchObject({
      _id: 'job-shorter-road',
      roadDistanceKm: 2.1,
      durationMinutes: 7,
      travelMode: 'car',
      routingProvider: 'openrouteservice',
    });
  });

  it('enforces premium guard and delegates route lookup in getMapRoute', async () => {
    const mapRoutingService = {
      getRoute: jest.fn().mockResolvedValue({
        origin: { lat: 21.0285, lon: 105.8542 },
        destination: { lat: 21.0173, lon: 105.7838 },
        mode: 'car',
        provider: 'openrouteservice',
        distanceKm: 4.3,
        roadDistanceKm: 4.3,
        durationMinutes: 13,
        coordinates: [
          [21.0285, 105.8542],
          [21.0173, 105.7838],
        ],
        isFallback: false,
      }),
    };

    const { service: nonPremium } = buildService({
      isCandidatePremium: false,
      mapRoutingService,
    });

    await expect(
      nonPremium.getMapRoute(
        {
          originLat: 21.0285,
          originLon: 105.8542,
          destLat: 21.0173,
          destLon: 105.7838,
          mode: 'car',
        },
        { _id: 'user-1', role: Role.USER } as any,
      ),
    ).rejects.toThrow(ForbiddenException);

    const { service: premium } = buildService({
      isCandidatePremium: true,
      mapRoutingService,
    });

    const route = await premium.getMapRoute(
      {
        originLat: 21.0285,
        originLon: 105.8542,
        destLat: 21.0173,
        destLon: 105.7838,
        mode: 'car',
      },
      { _id: 'user-1', role: Role.USER } as any,
    );

    expect(mapRoutingService.getRoute).toHaveBeenCalledWith(
      { lat: 21.0285, lon: 105.8542 },
      { lat: 21.0173, lon: 105.7838 },
      'car',
    );
    expect(route.roadDistanceKm).toBe(4.3);
  });

  it('returns all mapClusters in radius on page 1 and filters by cluster coordinates when clicked', async () => {
    const entities = [
      { _id: 'job-1', name: 'Job Cluster 1', lat: 21.02, lon: 105.8 },
    ];
    const raw = [
      { distance_km: '2.0', effective_lat: '21.02', effective_lon: '105.8' },
    ];
    const rawClusters = [
      {
        cluster_lat: '21.0200',
        cluster_lon: '105.8000',
        job_count: 14,
        distance_km: '2.0',
        sample_job_id: 'job-1',
        sample_job_name: 'Job Cluster 1',
        sample_salary: 25000000,
        sample_working_model: 'Hybrid',
        company_name: 'Company A',
        company_logo: null,
      },
      {
        cluster_lat: '21.0450',
        cluster_lon: '105.9150',
        job_count: 20,
        distance_km: '4.8',
        sample_job_id: 'job-far-1',
        sample_job_name: 'Far Job',
        sample_salary: 30000000,
        sample_working_model: 'Onsite',
        company_name: 'Company B',
        company_logo: null,
      },
    ];

    const qb = createQueryBuilderMock(entities, raw, rawClusters);
    const matrixItems = new Map<string, any>([
      [
        'cluster:21.0200,105.8000',
        {
          key: 'cluster:21.0200,105.8000',
          roadDistanceKm: 2.8,
          durationMinutes: 9,
          provider: 'openrouteservice',
        },
      ],
      [
        'cluster:21.0450,105.9150',
        {
          key: 'cluster:21.0450,105.9150',
          roadDistanceKm: 6.1,
          durationMinutes: 14,
          provider: 'openrouteservice',
        },
      ],
    ]);

    const mapRoutingService = {
      getDefaultProvider: jest.fn().mockReturnValue('openrouteservice'),
      getDistanceMatrix: jest.fn().mockResolvedValue({
        items: matrixItems,
        meta: { mode: 'car', provider: 'openrouteservice', isFallback: false },
      }),
    };

    const { service } = buildService({
      isCandidatePremium: true,
      qb,
      mapRoutingService,
    });

    const page1 = await service.searchJobsByLocation(
      { lat: 21.0285, lon: 105.8542, radiusKm: 10, page: 1, limit: 30 },
      { _id: 'user-1', role: Role.USER } as any,
    );

    expect(page1.meta.mapClusters).toHaveLength(2);
    expect(page1.meta.mapClusters[1]).toMatchObject({
      clusterKey: '21.0450,105.9150',
      jobCount: 20,
      companyName: 'Company B',
      roadDistanceKm: 6.1,
      durationMinutes: 14,
    });

    // Requesting a specific cluster filters around that building coordinate and skips full mapClusters
    const singleCluster = await service.searchJobsByLocation(
      {
        lat: 21.0285,
        lon: 105.8542,
        radiusKm: 10,
        clusterLat: 21.045,
        clusterLon: 105.915,
        includeClusters: false,
      },
      { _id: 'user-1', role: Role.USER } as any,
    );

    expect(qb.andWhere).toHaveBeenCalledWith(
      expect.stringContaining(':clusterLat'),
      expect.objectContaining({ clusterLat: 21.045, clusterLon: 105.915 }),
    );
    expect(singleCluster.meta.mapClusters).toBeUndefined();
  });
});
