import { describe, expect, it } from "vitest";
import { notificationTone } from "./notification-tone";

describe("notificationTone", () => {
  it("maps colors to tones by name, ignoring a shade", () => {
    expect(notificationTone("red")).toBe("error");
    expect(notificationTone("red.7")).toBe("error");
    expect(notificationTone("yellow")).toBe("warning");
    expect(notificationTone("orange")).toBe("warning");
    expect(notificationTone("green")).toBe("success");
    expect(notificationTone("teal")).toBe("success");
    expect(notificationTone("blue")).toBeUndefined();
    expect(notificationTone(undefined)).toBeUndefined();
  });
});
