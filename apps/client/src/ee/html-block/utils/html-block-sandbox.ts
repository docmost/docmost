import {
  HTML_BLOCK_SANDBOX,
  VALID_SANDBOX_FLAGS,
} from "@/ee/html-block/html-block.constants";

export function buildHtmlBlockSandbox(extraFlags: string): string {
  const added = extraFlags
    .toLowerCase()
    .split(/[\s,]+/)
    .filter((flag) => VALID_SANDBOX_FLAGS.has(flag));
  return [...new Set([...HTML_BLOCK_SANDBOX.split(" "), ...added])].join(" ");
}
