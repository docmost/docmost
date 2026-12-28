import { Token, marked } from 'marked';

interface CalloutToken {
  type: 'callout';
  calloutType: string;
  text: string;
  raw: string;
}

const FENCE = ':::';
const CALLOUT_TYPES = ['info', 'success', 'warning', 'danger'];

export const calloutExtension = {
  name: 'callout',
  level: 'block',
  tokenizer(src: string): CalloutToken | undefined {
    const opening = /^:::([a-zA-Z0-9]+)\s/.exec(src);
    if (!opening) return undefined;

    const [{ length: bodyStart }, name] = opening;
    const bodyEnd = src.indexOf(FENCE, bodyStart);
    if (bodyEnd === -1) return undefined;

    return {
      type: 'callout',
      calloutType: CALLOUT_TYPES.includes(name) ? name : 'info',
      raw: src.slice(0, bodyEnd + FENCE.length),
      text: src.slice(bodyStart, bodyEnd).trim(),
    };
  },
  renderer(token: Token) {
    const calloutToken = token as CalloutToken;
    const body = marked.parse(calloutToken.text);

    return `<div data-type="callout" data-callout-type="${calloutToken.calloutType}">${body}</div>`;
  },
};
