import { isAxiosError } from "axios";

export function getApiErrorMessage(
  error: unknown,
  fallback = "An error occurred",
): string {
  if (isAxiosError(error)) {
    const message = error.response?.data?.message;
    if (Array.isArray(message)) {
      const joined = message.filter(Boolean).join(", ");
      if (joined) return joined;
    } else if (typeof message === "string" && message.trim()) {
      return message;
    }
  }
  return fallback;
}

export function isRateLimitError(error: unknown): boolean {
  return isAxiosError(error) && error.response?.status === 429;
}

export function isAccessError(error: unknown): boolean {
  return [401, 403, 404].includes((error as { status?: number })?.status);
}

/** The error to show in place of a query's data. Cached data survives a failed refetch unless access is gone. */
export function getBlockingError<TError>({
  data,
  error,
}: {
  data: unknown;
  error: TError | null;
}): TError | null {
  return data === undefined || isAccessError(error) ? error : null;
}

export function retryNetworkError(failureCount: number, error: Error): boolean {
  return isAxiosError(error) && !error.response && failureCount < 3;
}
