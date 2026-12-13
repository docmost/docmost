import { useAtomValue } from "jotai";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom";

export function useAnalyticsDisabled(): boolean {
  const workspace = useAtomValue(workspaceAtom);
  return workspace?.settings?.analytics?.disabled === true;
}
