import { LicenseCheckService } from './license-check.service';

jest.mock(
  '../../ee/licence/license.service',
  () => ({ LicenseService: class LicenseService {} }),
  { virtual: true },
);

describe('LicenseCheckService.getHardSeatLimit', () => {
  it('has no seat limit on cloud', () => {
    const moduleRef = { get: jest.fn() };
    const service = new LicenseCheckService(moduleRef as any, { isCloud: () => true } as any);
    expect(service.getHardSeatLimit('key')).toBeNull();
    expect(moduleRef.get).not.toHaveBeenCalled();
  });

  it('asks the license service when self-hosted', () => {
    const licenseService = { getHardSeatLimit: jest.fn().mockReturnValue(5) };
    const service = new LicenseCheckService({ get: () => licenseService } as any, { isCloud: () => false } as any);
    expect(service.getHardSeatLimit('key')).toBe(5);
    expect(licenseService.getHardSeatLimit).toHaveBeenCalledWith('key');
  });
});

describe('LicenseCheckService.refreshSeatUsage', () => {
  it('delegates refreshSeatUsage to the license service', async () => {
    const licenseService = { refreshSeatUsage: jest.fn().mockResolvedValue(undefined) };
    const service = new LicenseCheckService({ get: () => licenseService } as any, { isCloud: () => false } as any);
    await service.refreshSeatUsage('key');
    expect(licenseService.refreshSeatUsage).toHaveBeenCalledWith('key');
  });

  it('skips refreshSeatUsage on cloud', async () => {
    const moduleRef = { get: jest.fn() };
    const service = new LicenseCheckService(moduleRef as any, { isCloud: () => true } as any);
    await service.refreshSeatUsage('key');
    expect(moduleRef.get).not.toHaveBeenCalled();
  });
});
