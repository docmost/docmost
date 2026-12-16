import { act, renderHook } from "@testing-library/react";
import { Provider } from "jotai";
import { describe, expect, it } from "vitest";
import { useBaseViewSelection } from "./use-base-view-selection";
import type { IBaseView } from "../types/base.types";

const views = [{ id: "table" }, { id: "board" }] as IBaseView[];

describe("linked Base embeds", () => {
  it("honors separate selected views of the same Base and lets each instance switch", () => {
    const { result } = renderHook(() => ({
      first: useBaseViewSelection("same", views, "board"),
      second: useBaseViewSelection("same", views, "table"),
      otherBaseView: useBaseViewSelection("same", views, "foreign-view"),
    }), { wrapper: Provider });
    expect(result.current.first.view?.id).toBe("board");
    expect(result.current.second.view?.id).toBe("table");
    expect(result.current.otherBaseView.view?.id).toBe("table");
    act(() => result.current.second.select("board"));
    act(() => result.current.first.select("table"));
    expect(result.current.first.view?.id).toBe("table");
    expect(result.current.second.view?.id).toBe("board");
  });
});
