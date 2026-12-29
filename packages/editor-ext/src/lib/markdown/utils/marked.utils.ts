import { Lexer, Tokenizer, marked } from "marked";
import { calloutExtension } from "./callout.marked";
import { mathBlockExtension } from "./math-block.marked";
import { maskInlineMath, mathInlineExtension } from "./math-inline.marked";
import {
  footnoteDefExtension,
  footnoteRefExtension,
  renderFootnotesList,
  resetFootnotes,
} from "./footnotes.marked";
import { textBeforeBlock } from "./text-before-block";

marked.use({
  renderer: {
    list({ ordered, start, items }) {
      let body = "";
      for (const item of items) {
        body += this.listitem(item);
      }

      if (ordered) {
        const startAttr = start !== 1 ? ` start="${start}"` : "";
        return `<ol${startAttr}>\n${body}</ol>\n`;
      }

      const isTaskList = items.some((item) => item.task);
      const dataType = isTaskList ? ' data-type="taskList"' : "";
      return `<ul${dataType}>\n${body}</ul>\n`;
    },
    listitem({ tokens, task: isTask, checked: isChecked }) {
      const text = this.parser.parse(tokens);
      if (!isTask) {
        return `<li>${text}</li>\n`;
      }
      const checkedAttr = isChecked
        ? 'data-checked="true"'
        : 'data-checked="false"';
      return `<li data-type="taskItem" ${checkedAttr}>${text}</li>\n`;
    },
  },
});

marked.use({
  extensions: [
    calloutExtension,
    mathBlockExtension,
    mathInlineExtension,
    footnoteDefExtension,
    footnoteRefExtension,
  ],
  hooks: { emStrongMask: maskInlineMath },
});

marked.use({
  tokenizer: {
    // marked reads the text of a list item line by line, so only the top level needs this
    lheading(src) {
      const text = this.lexer.state.top ? textBeforeBlock(src) : src;
      return Tokenizer.prototype.lheading.call(this, text);
    },
    table(src) {
      // the rule reads the whole first line before it looks for the row of dashes below it
      const nextLine = src.indexOf("\n") + 1;
      if (!nextLine || !/^ *[|:-]/.test(src.slice(nextLine, nextLine + 5))) {
        return undefined;
      }
      return Tokenizer.prototype.table.call(this, src);
    },
    paragraph(src) {
      return Tokenizer.prototype.paragraph.call(this, textBeforeBlock(src));
    },
  },
});

// as in marked 18.4.5, so that a run of spaces is read once
const { breaks } = Lexer.rules.inline;
breaks.text = new RegExp(breaks.text.source.replace("| *\\n|", "|"));

marked.setOptions({ breaks: true });

export function markdownToHtml(
  markdownInput: string,
): string | Promise<string> {
  const YAML_FONT_MATTER_REGEX = /^\s*---[\s\S]*?---\s*/;

  const markdown = markdownInput
    .replace(YAML_FONT_MATTER_REGEX, "")
    .trimStart();

  resetFootnotes();
  // marked always closes fenced code with a newline that the editor keeps as
  // an empty trailing line inside the code block.
  const html = marked
    .parse(markdown)
    .toString()
    .replace(/\n<\/code><\/pre>/g, "</code></pre>");
  return html + renderFootnotesList();
}
