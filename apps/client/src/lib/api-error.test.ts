import { AxiosError } from "axios";
import { describe, expect, it } from "vitest";
import { getApiErrorMessage, isRateLimitError } from "./api-error";

const requestError = (data: unknown, status = 400) =>
  new AxiosError("Request failed", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    data,
    statusText: "",
    headers: {},
    config: {} as never,
  });

describe("getApiErrorMessage", () => {
  it("returns a string message", () => {
    expect(getApiErrorMessage(requestError({ message: "Name is taken" }))).toBe("Name is taken");
  });

  it("joins an array of messages", () => {
    expect(getApiErrorMessage(requestError({ message: ["a is required", "b is invalid"] }))).toBe(
      "a is required, b is invalid",
    );
  });

  it.each([
    ["an empty string", ""],
    ["a blank string", "   "],
    ["an empty array", []],
    ["no message", undefined],
  ])("falls back for %s", (_label, message) => {
    expect(getApiErrorMessage(requestError({ message }), "Fallback")).toBe("Fallback");
  });

  it("falls back for an error that is not an axios error", () => {
    expect(getApiErrorMessage(new Error("boom"), "Fallback")).toBe("Fallback");
    expect(getApiErrorMessage(new Error("boom"))).toBe("An error occurred");
  });
});

describe("isRateLimitError", () => {
  it("is true only for a 429 response", () => {
    expect(isRateLimitError(requestError({}, 429))).toBe(true);
    expect(isRateLimitError(requestError({}, 500))).toBe(false);
    expect(isRateLimitError(new Error("boom"))).toBe(false);
    expect(isRateLimitError(null)).toBe(false);
  });
});
