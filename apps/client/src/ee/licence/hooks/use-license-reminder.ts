import { useReducer } from "react";
import { useUserRole } from "@/hooks/use-user-role.tsx";
import { isCloud } from "@/lib/config.ts";
import { useLicenseInfo } from "@/ee/licence/queries/license-query.ts";
import {
  dismissLicenseReminder,
  getLicenseReminder,
  isLicenseReminderDismissed,
} from "@/ee/licence/license.utils.ts";
import {
  ILicenseInfo,
  LicenseReminder,
} from "@/ee/licence/types/license.types.ts";

type LicenseReminderState = {
  license: ILicenseInfo;
  reminder: LicenseReminder;
  dismiss: () => void;
};

export function useLicenseReminder(): LicenseReminderState | null {
  const { isAdmin } = useUserRole();
  const enabled = isAdmin && !isCloud();
  const { data: license } = useLicenseInfo({
    enabled,
    retryOnMount: false,
  });
  const [, rerender] = useReducer((count: number) => count + 1, 0);

  if (!enabled || !license) return null;

  const reminder = getLicenseReminder(license);
  if (!reminder || isLicenseReminderDismissed(license.id, reminder)) {
    return null;
  }

  return {
    license,
    reminder,
    dismiss: () => {
      if (reminder.step !== null) {
        dismissLicenseReminder(license.id, reminder.step);
      }
      rerender();
    },
  };
}
