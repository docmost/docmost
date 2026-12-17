import { useUserRole } from "@/hooks/use-user-role";
import { getUserProfileUrl } from "@/lib/config";
import { IAnalyticsUser } from "@/ee/analytics/types/analytics.types";

// only admins can open disabled profiles
export function useProfileUrl() {
  const { isAdmin } = useUserRole();

  return (user: IAnalyticsUser): string | undefined =>
    user.disabled && !isAdmin ? undefined : getUserProfileUrl(user.id);
}
