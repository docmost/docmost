import { htmlToJson, jsonToHtml } from './collaboration.util';

const alignment = (style: string) =>
  htmlToJson(`<p style="${style}">Text</p>`).content[0].attrs.textAlign;

describe('page styles', () => {
  it.each([
    'text-align:center',
    ';; color ; : red ; text-align : center ;',
    '\n  color: red;\n  text-align:\n    center\n',
    'text-align: right; text-align: center',
    'text-align: center !important; text-align: right',
    'color: rgb(1, 2, 3); text-align: center',
    'text-align: center; background: url(a; text-align: right; b)',
    "font-family: 'A (B'; text-align: center",
    `font-family: ${'Arial, '.repeat(200)}serif; text-align: center`,
  ])('reads the alignment in %j', (style) => {
    expect(alignment(style)).toBe('center');
  });

  it.each([
    'text-align',
    'text-align:',
    'text-align: !important',
    'text-align center',
    'text-align: center)',
  ])('finds no alignment in %j', (style) => {
    expect(alignment(style)).toBeNull();
  });

  it.each([
    ['letters before a parenthesis', `color: ${'a'.repeat(21)}(`],
    ['letters', 'a'.repeat(60_000)],
    ['spaces', ' '.repeat(300)],
    ['spaces in a value', `color: a${' '.repeat(1_200)}b`],
    ['spaces in parentheses', `margin: a(${' '.repeat(450)});`.repeat(20)],
    ['digits', `width: ${'1'.repeat(60_000)}`],
  ])('reads many %s quickly', (_, style) => {
    const start = performance.now();
    const textAlign = alignment(`text-align: center; ${style}`);
    expect(performance.now() - start).toBeLessThan(1000);
    expect(textAlign).toBe('center');
  });

  it('writes a long text color quickly', () => {
    const color = `${'a'.repeat(21)}(`;
    const marks = [{ type: 'textStyle', attrs: { color } }];
    const start = performance.now();
    const html = jsonToHtml({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Text', marks }] },
      ],
    });
    expect(performance.now() - start).toBeLessThan(1000);
    expect(html).toContain('style="">Text</span>');
  });
});
