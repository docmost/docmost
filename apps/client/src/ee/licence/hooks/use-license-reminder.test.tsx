import { act, renderHook } from "@testing-library/react";
import { addDays } from "date-fns";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useUserRole } from "@/hooks/use-user-role";
import { isCloud } from "@/lib/config";
import { useLicenseInfo } from "@/ee/licence/queries/license-query";
import { useLicenseReminder } from "./use-license-reminder";

vi.mock("@/hooks/use-user-role", () => ({ useUserRole: vi.fn() }));
vi.mock("@/lib/config", () => ({ isCloud: vi.fn() }));
vi.mock("@/ee/licence/queries/license-query", () => ({
  useLicenseInfo: vi.fn(),
}));

const license = (daysLeft: number) => {
  const expiresAt = addDays(new Date(), daysLeft);
  return {
    id: "lic_hook",
    customerName: "Acme",
    seatCount: 10,
    licenseType: "enterprise",
    issuedAt: new Date(2024, 0, 1),
    expiresAt,
    graceEndsAt: addDays(expiresAt, 30),
    trial: false,
  };
};

beforeEach(() => {
  localStorage.clear();
  vi.mocked(useLicenseInfo).mockReset();
});

describe("useLicenseReminder", () => {
  it.each([
    ["members", { isAdmin: false }, false],
    ["cloud admins", { isAdmin: true }, true],
  ])("returns nothing and fetches nothing for %s", (_name, role, cloud) => {
    vi.mocked(useUserRole).mockReturnValue(role as any);
    vi.mocked(isCloud).mockReturnValue(cloud);
    vi.mocked(useLicenseInfo).mockReturnValue({ data: license(40) } as any);
    const { result } = renderHook(() => useLicenseReminder());
    expect(result.current).toBeNull();
    expect(useLicenseInfo).toHaveBeenCalledWith({
      enabled: false,
      retryOnMount: false,
    });
  });

  it("returns the reminder for an admin and hides it once closed", () => {
    vi.mocked(useUserRole).mockReturnValue({ isAdmin: true } as any);
    vi.mocked(isCloud).mockReturnValue(false);
    vi.mocked(useLicenseInfo).mockReturnValue({ data: license(40) } as any);
    const { result } = renderHook(() => useLicenseReminder());
    expect(result.current?.reminder.step).toBe(45);
    act(() => result.current!.dismiss());
    expect(result.current).toBeNull();
  });
});
