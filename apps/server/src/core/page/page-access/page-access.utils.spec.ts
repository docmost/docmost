import { canViewPageAnalytics } from './page-access.utils';

describe('canViewPageAnalytics', () => {
  const base = {
    canEdit: true,
    licensed: true,
    settings: undefined,
    isSpaceAdmin: false,
    workspaceRole: 'member',
  };

  it('lets editors see analytics when settings were never saved', () =>
    expect(canViewPageAnalytics(base)).toBe(true));

  it('hides analytics from viewers by default', () =>
    expect(canViewPageAnalytics({ ...base, canEdit: false })).toBe(false));

  it.each([
    ['everyone', false, true],
    ['everyone', true, true],
    ['editors', false, false],
    ['editors', true, true],
  ] as const)('handles %s with canEdit=%s', (pageAccess, canEdit, expected) => {
    expect(
      canViewPageAnalytics({ ...base, canEdit, settings: { pageAccess } }),
    ).toBe(expected);
  });

  it('hides analytics without the license', () =>
    expect(
      canViewPageAnalytics({
        ...base,
        licensed: false,
        settings: { pageAccess: 'everyone' },
      }),
    ).toBe(false));

  it('hides analytics from everyone while disabled', () =>
    expect(
      canViewPageAnalytics({
        ...base,
        settings: { disabled: true, pageAccess: 'everyone' },
        isSpaceAdmin: true,
        workspaceRole: 'owner',
      }),
    ).toBe(false));

  describe('restricted to admins', () => {
    const restricted = { ...base, settings: { pageAccess: 'admins' as const } };

    it('hides analytics from editors who are not admins', () =>
      expect(canViewPageAnalytics(restricted)).toBe(false));

    it('shows analytics to space admins', () =>
      expect(canViewPageAnalytics({ ...restricted, isSpaceAdmin: true })).toBe(
        true,
      ));

    it.each(['admin', 'owner'])(
      'shows analytics to the workspace %s',
      (workspaceRole) =>
        expect(canViewPageAnalytics({ ...restricted, workspaceRole })).toBe(
          true,
        ),
    );

    it('hides analytics from a workspace admin without edit access', () =>
      expect(
        canViewPageAnalytics({
          ...restricted,
          canEdit: false,
          workspaceRole: 'admin',
        }),
      ).toBe(false));
  });
});
