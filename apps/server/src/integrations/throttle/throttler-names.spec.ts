import * as throttlerNames from './throttler-names';
import { ALL_NAMED_THROTTLERS_SKIPPED } from './throttler-names';

describe('ALL_NAMED_THROTTLERS_SKIPPED', () => {
  it('skips every named throttler', () => {
    const names = Object.entries(throttlerNames)
      .filter(([key]) => key.endsWith('_THROTTLER'))
      .map(([, name]) => name as string);

    const notSkipped = names.filter(
      (name) => ALL_NAMED_THROTTLERS_SKIPPED[name] !== true,
    );
    expect(notSkipped).toEqual([]);
  });
});
