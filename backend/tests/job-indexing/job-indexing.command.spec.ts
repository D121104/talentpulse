import { JobIndexingService } from 'src/job-indexing/job-indexing.service';
import { JobIndexingProcessor } from 'src/job-indexing/job-indexing.processor';
import { MoreThan } from 'typeorm';

function service(jobRepo: any) {
  return new JobIndexingService(
    {} as any,
    {} as any,
    jobRepo,
    {} as any,
    {} as any,
  );
}

describe('JobIndexingService backfill', () => {
  it('enqueues a bounded canonical job batch and drains the same bound', async () => {
    const jobs = [{ _id: 'job-1' }, { _id: 'job-2' }];
    const indexing = service({ find: jest.fn().mockResolvedValue(jobs) });
    const enqueue = jest.spyOn(indexing, 'enqueue').mockResolvedValue();
    const drain = jest.spyOn(indexing, 'drain').mockResolvedValue({
      claimed: 2,
      completed: 2,
      failed: 0,
      leaseLost: 0,
    });
    await expect(indexing.backfill(2)).resolves.toEqual({
      claimed: 2,
      completed: 2,
      failed: 0,
      leaseLost: 0,
    });
    expect(enqueue).toHaveBeenCalledWith('job-1', false, expect.any(Date));
    expect(enqueue).toHaveBeenCalledWith('job-2', false, expect.any(Date));
    expect(drain).toHaveBeenCalledWith(2);
    expect((indexing as any).jobRepo.find).toHaveBeenCalledWith({
      where: { isDeleted: false },
      take: 2,
    });
  });

  it('reconciles in bounded pages without force-requeueing completed events', async () => {
    const jobs = [{ _id: 'job-1' }];
    const find = jest
      .fn()
      .mockResolvedValueOnce(jobs)
      .mockResolvedValueOnce([]);
    const indexing = service({ find });
    const enqueue = jest.spyOn(indexing, 'enqueue').mockResolvedValue();
    jest.spyOn(indexing, 'drain').mockResolvedValue({
      claimed: 0,
      completed: 0,
      failed: 0,
      leaseLost: 0,
    });

    await indexing.backfill(1, true);

    expect(enqueue).toHaveBeenCalledWith('job-1', false, expect.any(Date));
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({ withDeleted: true, take: 1 }),
    );
  });

  it('runs reconciliation from the scheduled processor path', async () => {
    const reconcile = jest.fn().mockResolvedValue({
      claimed: 1,
      completed: 1,
      failed: 0,
      leaseLost: 0,
    });
    await new JobIndexingProcessor({ reconcile } as any).processPendingOutbox();
    expect(reconcile).toHaveBeenCalledWith(25);
  });

  it('reaches jobs beyond the first scheduled batch and wraps at the end', async () => {
    const jobs = [{ _id: 'job-1' }, { _id: 'job-2' }, { _id: 'job-3' }];
    const find = jest
      .fn()
      .mockResolvedValueOnce(jobs.slice(0, 2))
      .mockResolvedValueOnce(jobs.slice(2))
      .mockResolvedValueOnce(jobs.slice(0, 2));
    const indexing = service({ find });
    const enqueue = jest.spyOn(indexing, 'enqueue').mockResolvedValue();
    const drain = jest.spyOn(indexing, 'drain').mockResolvedValue({
      claimed: 0,
      completed: 0,
      failed: 0,
      leaseLost: 0,
    });
    const now = new Date('2026-12-22T00:00:00Z');

    await indexing.reconcile(2, now);
    await indexing.reconcile(2, now);
    await indexing.reconcile(2, now);

    expect(find.mock.calls.map(([options]) => options.where)).toEqual([
      undefined,
      { _id: MoreThan('job-2') },
      undefined,
    ]);
    expect(enqueue).toHaveBeenCalledWith('job-3', false, now);
    expect(drain).toHaveBeenCalledTimes(3);
  });

  it('does not overlap scheduled reconciliation scans on the same processor', async () => {
    const result = { claimed: 0, completed: 0, failed: 0, leaseLost: 0 };
    let resolveScan!: (value: typeof result) => void;
    const pending = new Promise<typeof result>((resolve) => {
      resolveScan = resolve;
    });
    const reconcile = jest
      .fn()
      .mockReturnValueOnce(pending)
      .mockResolvedValue(result);
    const processor = new JobIndexingProcessor({ reconcile } as any);

    const running = processor.processPendingOutbox();
    await processor.processPendingOutbox();
    expect(reconcile).toHaveBeenCalledTimes(1);
    resolveScan(result);
    await running;
    await processor.processPendingOutbox();
    expect(reconcile).toHaveBeenCalledTimes(2);
  });

  it('rejects an unbounded or invalid operation limit', async () => {
    const indexing = service({ find: jest.fn() });
    await expect(indexing.backfill(0)).rejects.toThrow('maxOperations');
    await expect(indexing.backfill(10001)).rejects.toThrow('maxOperations');
  });
});
