import { PageVisitCleanupService } from './page-visit-cleanup.service';

afterEach(() => {
  jest.useRealTimers();
});

it('trims once per hour across servers and resumes after a failed run', async () => {
  jest.useFakeTimers();
  const keys = new Map<string, string>();
  const redis = {
    get: (key: string) => keys.get(key),
    set: (key: string, value: string, ...options: unknown[]) => {
      if (options.includes('NX') && keys.has(key)) return null;
      keys.set(key, value);
      return 'OK';
    },
  };
  const since = new Date();
  const trimPageVisits = jest.fn().mockResolvedValue(since);
  const run = () =>
    new PageVisitCleanupService(
      { trimPageVisits } as any,
      { getOrThrow: () => redis } as any,
    ).cleanupPageVisits();

  await Promise.all([run(), run(), run()]);
  expect(trimPageVisits).toHaveBeenCalledTimes(1);
  expect(trimPageVisits).toHaveBeenCalledWith(undefined);

  jest.advanceTimersByTime(3_600_000);
  trimPageVisits.mockRejectedValueOnce(new Error('cleanup failed'));
  await expect(run()).rejects.toThrow('cleanup failed');
  jest.advanceTimersByTime(3_600_000);
  await run();
  expect(trimPageVisits.mock.calls).toEqual([[undefined], [since], [since]]);
});
