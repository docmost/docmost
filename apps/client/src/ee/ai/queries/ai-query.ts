import {
  useMutation,
  UseMutationResult,
  useQuery,
  useQueryClient,
  UseQueryResult,
} from "@tanstack/react-query";
import { notifications } from "@mantine/notifications";
import { useAtom } from "jotai";
import { useTranslation } from "react-i18next";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom";
import type { ICurrentUser } from "@/features/user/types/user.types";
import { updateWorkspace } from "@/features/workspace/services/workspace-service";
import { getApiErrorMessage } from "@/lib/api-error";
import {
  generateAiContent,
  generateAiContentStream,
} from "@/ee/ai/services/ai-service.ts";
import {
  AiConfigResponse,
  AiContentResponse,
  AiGenerateDto,
  AiStreamChunk,
  AiStreamError,
} from "@/ee/ai/types/ai.types.ts";

export function useUpdateMcpSettingsMutation() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [currentWorkspace, setWorkspace] = useAtom(workspaceAtom);

  return useMutation({
    scope: { id: `mcp-settings:${currentWorkspace?.id}` },
    mutationFn: updateWorkspace,
    onSuccess: (workspace) => {
      setWorkspace(workspace);
      queryClient.setQueryData<ICurrentUser>(["currentUser"], (current) =>
        current ? { ...current, workspace } : current,
      );
      notifications.show({ message: t("Updated successfully") });
    },
    onError: (error) => {
      notifications.show({
        message: getApiErrorMessage(error, t("Failed to update setting")),
        color: "red",
      });
    },
  });
}

export function useAiGenerateMutation(): UseMutationResult<
  AiContentResponse,
  Error,
  AiGenerateDto
> {
  return useMutation({
    mutationFn: (data: AiGenerateDto) => generateAiContent(data),
  });
}

interface StreamCallbacks {
  onChunk: (chunk: AiStreamChunk) => void;
  onError?: (error: AiStreamError) => void;
  onComplete?: () => void;
}

export function useAiGenerateStreamMutation(): UseMutationResult<
  AbortController,
  Error,
  AiGenerateDto & StreamCallbacks
> {
  return useMutation({
    mutationFn: ({ onChunk, onError, onComplete, ...data }) =>
      generateAiContentStream(data, onChunk, onError, onComplete),
  });
}
