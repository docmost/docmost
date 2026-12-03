import { isCloudStorageProvider, sanitizeCloudFileItems, sanitizeCloudStorageUrl, type CloudStorageProvider } from "@docmost/editor-ext";
import type { Editor, JSONContent } from "@tiptap/core";
import { notifications } from "@mantine/notifications";
import { v4 as uuid } from "uuid";
import i18n from "@/i18n";
import { providerNames, storageApi, storageProblem, type StorageItem } from "./storage-service";

export type StorageInsertMode = "embed" | "mention";

function selectionContent(provider: CloudStorageProvider, items: StorageItem[], mode: StorageInsertMode): JSONContent[] {
  const blocks: JSONContent[] = [];
  for (const item of items) {
    const name = providerNames[provider] + " " + item.kind;
    const [reference] = sanitizeCloudFileItems([{ itemId: item.itemId, webUrl: item.webUrl, name }], provider);
    if (!reference || item.provider !== provider) return [];
    if (mode === "mention") {
      blocks.push({ type: "paragraph", content: [
        { type: "integrationMention", attrs: { provider, url: reference.webUrl } }, { type: "text", text: " " },
      ] });
    } else if (item.kind === "folder") {
      blocks.push({ type: "cloudFolder", attrs: { provider, ...reference } });
    } else {
      const previous = blocks.at(-1);
      if (previous?.type === "cloudFile") previous.attrs!.items.push(reference);
      else blocks.push({ type: "cloudFile", attrs: { provider, items: [reference] } });
    }
  }
  if (mode === "mention" && blocks.length > 1) {
    return [{ type: "bulletList", content: blocks.map(paragraph => ({ type: "listItem", content: [paragraph] })) }];
  }
  return blocks;
}

export function replaceStorageSelection(editor: Editor, pos: number, provider: CloudStorageProvider, items: StorageItem[], mode: StorageInsertMode) {
  if (editor.isDestroyed || !editor.isEditable || items.length > 100) return false;
  const node = editor.state.doc.nodeAt(pos);
  if (!node || node.attrs.provider !== provider || !["cloudFile", "cloudFolder"].includes(node.type.name)) return false;
  const content = selectionContent(provider, items, mode);
  return !!content.length && editor.commands.insertContentAt({ from: pos, to: pos + node.nodeSize }, content);
}

export async function convertStorageCard(editor: Editor, pos: number) {
  const card = editor.state.doc.nodeAt(pos);
  const provider = card?.attrs.provider;
  if (card?.type.name !== "integrationCard" || !isCloudStorageProvider(provider) || !editor.isEditable) return false;
  const url = sanitizeCloudStorageUrl(card.attrs.url, provider);
  if (!url) return false;
  try {
    const resolved = await storageApi.resolve(provider, url);
    if (editor.isDestroyed || !editor.isEditable || editor.state.doc.nodeAt(pos) !== card) return false;
    const content = selectionContent(provider, [resolved], "embed");
    return !!content.length && editor.chain().focus(undefined, { scrollIntoView: false })
      .insertContentAt({ from: pos, to: pos + card.nodeSize }, content).run();
  } catch (error) {
    const problem = storageProblem(error);
    notifications.show({ color: "red", message: problem.code === "needs_connection"
      ? i18n.t("Connect to {{name}} to preview", { name: providerNames[provider] })
      : i18n.t("Could not embed this link") });
    return false;
  }
}

const pending = new Set<string>();
export function requestStoragePicker() {
  const key = uuid();
  pending.add(key);
  return key;
}
export function consumeStoragePicker(key: string | null) {
  return !!key && pending.delete(key);
}
