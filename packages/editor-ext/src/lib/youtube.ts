import { Youtube as TiptapYoutube } from "@tiptap/extension-youtube";

export const Youtube = TiptapYoutube.extend({
  renderHTML({ node, HTMLAttributes }) {
    // a video link has no spaces
    const src = /\s/.test(HTMLAttributes.src) ? null : HTMLAttributes.src;
    return this.parent?.({ node, HTMLAttributes: { ...HTMLAttributes, src } });
  },
});
