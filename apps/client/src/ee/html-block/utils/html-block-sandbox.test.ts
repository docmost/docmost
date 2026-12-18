import { describe, expect, it } from "vitest";
import { buildHtmlBlockSandbox } from "./html-block-sandbox";

const DEFAULT_SANDBOX =
  "allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox";

describe("buildHtmlBlockSandbox", () => {
  it("keeps the default when nothing is configured", () => {
    expect(buildHtmlBlockSandbox("")).toBe(DEFAULT_SANDBOX);
  });

  it("adds configured flags after the default, in the order given", () => {
    expect(buildHtmlBlockSandbox("allow-same-origin,allow-modals")).toBe(
      `${DEFAULT_SANDBOX} allow-same-origin allow-modals`,
    );
  });

  it("lists each flag once", () => {
    expect(
      buildHtmlBlockSandbox("allow-scripts,allow-same-origin,allow-same-origin"),
    ).toBe(`${DEFAULT_SANDBOX} allow-same-origin`);
    expect(buildHtmlBlockSandbox("allow-forms,allow-popups")).toBe(
      DEFAULT_SANDBOX,
    );
  });

  it("drops flags the HTML spec does not define", () => {
    expect(
      buildHtmlBlockSandbox(
        "allow-everything,allow-storage-access-by-user-activation,allow-downloads",
      ),
    ).toBe(`${DEFAULT_SANDBOX} allow-downloads`);
    expect(buildHtmlBlockSandbox("allow-everything")).toBe(DEFAULT_SANDBOX);
  });

  it("accepts spaces, upper case and empty entries", () => {
    expect(
      buildHtmlBlockSandbox(" ALLOW-SAME-ORIGIN , allow-modals,, allow-downloads "),
    ).toBe(`${DEFAULT_SANDBOX} allow-same-origin allow-modals allow-downloads`);
    expect(buildHtmlBlockSandbox("allow-same-origin allow-modals")).toBe(
      `${DEFAULT_SANDBOX} allow-same-origin allow-modals`,
    );
  });
});
