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

  it('hides analytics from people who cannot edit', () =>
    expect(canViewPageAnalytics({ ...base, canEdit: false })).toBe(false));

  it('hides analytics without the license', () =>
    expect(canViewPageAnalytics({ ...base, licensed: false })).toBe(false));

  it('hides analytics from everyone while disabled', () =>
    expect(
      canViewPageAnalytics({
        ...base,
        settings: { disabled: true },
        isSpaceAdmin: true,
        workspaceRole: 'owner',
      }),
    ).toBe(false));

  describe('restricted to admins', () => {
    const restricted = { ...base, settings: { restrictToAdmins: true } };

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
