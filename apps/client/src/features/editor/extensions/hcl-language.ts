import type { HLJSApi, Language, Mode } from "highlight.js";

export default function hcl(hljs: HLJSApi): Language {
  const KEYWORDS = {
    keyword: ["for", "in", "if", "else", "endif", "endfor"],
    literal: ["true", "false", "null"],
    type: ["string", "number", "bool", "any"],
  };

  const NUMBER: Mode = {
    scope: "number",
    match: /\b\d+(\.\d+)?([eE][+-]?\d+)?\b/,
    relevance: 0,
  };

  const FUNCTION_CALL: Mode = {
    scope: "title.function",
    match: /\b[A-Za-z_][\w-]*(::[A-Za-z_][\w-]*)*(?=\()/,
    relevance: 0,
  };

  const ESCAPED_TEMPLATE: Mode = { match: /\$\$\{|%%\{/, relevance: 0 };

  const BRACES: Mode = { begin: /\{/, end: /\}/, relevance: 0 };

  const TEMPLATE: Mode = {
    scope: "subst",
    begin: /[$%]\{~?/,
    end: /~?\}/,
    keywords: KEYWORDS,
  };

  const STRING: Mode = {
    scope: "string",
    begin: /"/,
    end: /"/,
    contains: [hljs.BACKSLASH_ESCAPE, ESCAPED_TEMPLATE, TEMPLATE],
  };

  const EXPRESSION = [STRING, NUMBER, FUNCTION_CALL, BRACES];
  TEMPLATE.contains = EXPRESSION;
  BRACES.keywords = KEYWORDS;
  BRACES.contains = EXPRESSION;

  const HEREDOC: Mode = {
    begin: /<<-?(?=[A-Za-z_]\w*\s*$)/,
    starts: {
      contains: [
        hljs.END_SAME_AS_BEGIN({
          scope: "string",
          begin: /([A-Za-z_]\w*)/,
          end: /^\s*([A-Za-z_]\w*)(?=\s*$)/,
          contains: [ESCAPED_TEMPLATE, TEMPLATE],
        }),
      ],
    },
  };

  const TERRAFORM_BLOCK_TYPE: Mode = {
    scope: "keyword",
    match:
      /(?<=^[ \t]*)((resource|data|variable|output|module|provider)(?=([ \t]+"[^"\n]*")+[ \t]*\{)|(terraform|locals)(?=[ \t]*\{))/,
    relevance: 10,
  };

  const BLOCK_TYPE: Mode = {
    scope: "keyword",
    match: /\b[A-Za-z_][\w-]*(?=([ \t]+("[^"\n]*"|[A-Za-z_][\w-]*))*[ \t]*\{)/,
    relevance: 0,
  };

  const ATTRIBUTE: Mode = {
    scope: "attr",
    match: /\b[A-Za-z_][\w-]*(?=\s*=(?![=>]))/,
    relevance: 0,
  };

  return {
    name: "HCL",
    keywords: KEYWORDS,
    contains: [
      hljs.HASH_COMMENT_MODE,
      hljs.C_LINE_COMMENT_MODE,
      hljs.C_BLOCK_COMMENT_MODE,
      HEREDOC,
      STRING,
      NUMBER,
      FUNCTION_CALL,
      TERRAFORM_BLOCK_TYPE,
      BLOCK_TYPE,
      ATTRIBUTE,
    ],
  };
}
