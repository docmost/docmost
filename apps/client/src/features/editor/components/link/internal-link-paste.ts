import { EditorView } from "@tiptap/pm/view";
import { queryClient } from "@/main.tsx";
import { getPageById } from "@/features/page/services/page-service.ts";
import { IPage } from "@/features/page/types/page.types.ts";
import { v7 } from "uuid";
import { extractPageSlugId } from "@/lib";
import { INTERNAL_LINK_REGEX } from "@/lib/constants.ts";
import { basePasteMenuKey } from "@/features/editor/extensions/base-paste-menu";
import { canConvertMentionToBaseEmbed } from "@/features/editor/components/base-embed/convert-mention-to-base-embed";

export type LinkFn = (
  url: string,
  view: EditorView,
  pos: number,
  creatorId: string,
  anchorId?: string,
) => void;

export interface InternalLinkOptions {
  validateFn: (url: string, view: EditorView) => boolean;
  onResolveLink: (linkedPageId: string, creatorId: string) => Promise<any>;
}

export const handleInternalLink =
  ({ validateFn, onResolveLink }: InternalLinkOptions): LinkFn =>
  async (url: string, view, pos, creatorId, anchorId) => {
    const validated = validateFn(url, view);
    if (!validated) return;

    // Parse only the /p/ segment: a bare slugId has no "-", so the full URL
    // would otherwise be returned as the id.
    const slug = INTERNAL_LINK_REGEX.exec(url)?.[5] ?? url;
    const linkedPageId = extractPageSlugId(slug);

    await onResolveLink(linkedPageId, creatorId).then(
      (page: IPage) => {
        const { schema } = view.state;

        const node = schema.nodes.mention.create({
          id: v7(),
          label: page.title || "Untitled",
          entityType: "page",
          entityId: page.id,
          slugId: page.slugId,
          creatorId: creatorId,
          anchorId: anchorId,
        });

        if (!node) return;

        const transaction = view.state.tr.replaceWith(pos, pos, node);
        if (page.isBase && canConvertMentionToBaseEmbed(transaction.doc, pos)) {
          transaction.setMeta(basePasteMenuKey, { pos });
        }
        view.dispatch(transaction);
      },
      () => {
        // on failure, insert as normal link
        const { schema } = view.state;

        const transaction = view.state.tr.insertText(url, pos);
        transaction.addMark(
          pos,
          pos + url.length,
          schema.marks.link.create({ href: url }),
        );

        view.dispatch(transaction);
      },
    );
  };

export const createMentionAction = handleInternalLink({
  onResolveLink: async (linkedPageId: string) => {
    const page = await getPageById({ pageId: linkedPageId });
    // The new mention immediately reads this slug through usePageQuery.
    queryClient.setQueryData(["pages", page.slugId], page);
    return page;
  },
  validateFn: (url: string, view: EditorView) => {
    // validation is already done on the paste handler
    return true;
  },
});
