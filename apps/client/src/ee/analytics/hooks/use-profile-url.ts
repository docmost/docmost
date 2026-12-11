import { useUserRole } from "@/hooks/use-user-role";
import { getUserProfileUrl } from "@/lib/config";
import { IAnalyticsUser } from "@/ee/analytics/types/analytics.types";

// Disabled users' profiles open only for admins, so other viewers get no link.
export function useProfileUrl() {
  const { isAdmin } = useUserRole();

  return (user: IAnalyticsUser): string | undefined =>
    user.disabled && !isAdmin ? undefined : getUserProfileUrl(user.id);
}
