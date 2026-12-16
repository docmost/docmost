import { MantineProvider } from "@mantine/core";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import type { IComment } from "@/features/comment/types/comment.types";
import CommentListItem from "./comment-list-item";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/hooks/use-time-ago", () => ({ useTimeAgo: () => "yesterday" }));
vi.mock("@/features/comment/queries/comment-query", () => ({
  useDeleteCommentMutation: () => ({}),
  useResolveCommentMutation: () => ({}),
  useUpdateCommentMutation: () => ({}),
}));
vi.mock("@/features/comment/components/comment-editor", () => ({ default: () => null }));
vi.mock("@/features/comment/components/comment-menu", () => ({
  default: ({ canEdit }: { canEdit: boolean }) => canEdit ? <button>Edit</button> : null,
}));

beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});
afterEach(cleanup);
afterAll(() => vi.unstubAllGlobals());

function renderComment(creator: IComment["creator"]) {
  const comment = {
    id: "comment", pageId: "page", content: "", workspaceId: "workspace",
    createdAt: new Date(), creatorId: creator ? "local-user" : null, creator,
  };
  return render(
    <MantineProvider env="test" forceColorScheme="light">
      <CommentListItem comment={comment} pageId="page" canComment />
    </MantineProvider>,
  );
}

describe("comment authors", () => {
  it("does not treat the reader as the owner of a comment with a missing author", () => {
    renderComment(null);
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  });

  it("uses the existing local byline and handles missing historical authors", () => {
    renderComment({ name: "Current member", avatarUrl: null });
    expect(screen.getByText("Current member")).toBeTruthy();
    cleanup();
    renderComment(null);
    expect(screen.getByText("Unknown")).toBeTruthy();
  });
});
