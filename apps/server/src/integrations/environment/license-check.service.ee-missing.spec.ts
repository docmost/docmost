import { LicenseCheckService } from './license-check.service';

jest.mock(
  '../../ee/licence/license.service',
  () => {
    throw new Error('not bundled');
  },
  { virtual: true },
);

describe('LicenseCheckService without the EE license module', () => {
  it('has no seat limit', () => {
    const moduleRef = { get: jest.fn() };
    const service = new LicenseCheckService(
      moduleRef as any,
      { isCloud: () => false } as any,
    );
    expect(service.getHardSeatLimit('key')).toBeNull();
  });
});
