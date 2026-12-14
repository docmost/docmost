import { createRef } from "react";
import type { ReactNode } from "react";
import { CloseButton, MantineProvider } from "@mantine/core";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { SearchInput } from "./search-input";
import classes from "./search-input.module.css";

beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(cleanup);
afterAll(() => vi.unstubAllGlobals());

const renderInput = (node: ReactNode) => render(<MantineProvider env="test">{node}</MantineProvider>);

const wrapperOf = (input: HTMLElement) => input.closest(".mantine-Input-wrapper") as HTMLElement;
const sectionOf = (input: HTMLElement, position: "left" | "right") =>
  wrapperOf(input).querySelector(`[data-position="${position}"]`);

describe("SearchInput", () => {
  it("renders the search icon on the left, hidden from assistive tech", () => {
    renderInput(<SearchInput aria-label="Search pages" />);
    const icon = sectionOf(screen.getByRole("textbox", { name: "Search pages" }), "left")?.querySelector("svg");
    expect(icon?.classList).toContain("tabler-icon-search");
    expect(icon?.classList).toContain(classes.icon);
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
  });

  it("renders the key hint only when given", () => {
    const { rerender } = renderInput(<SearchInput aria-label="Search" />);
    const input = screen.getByRole("textbox", { name: "Search" });
    expect(sectionOf(input, "right")).toBeNull();
    expect(document.querySelector("kbd")).toBeNull();

    rerender(
      <MantineProvider env="test">
        <SearchInput aria-label="Search" keyHint="/" />
      </MantineProvider>,
    );
    const kbd = sectionOf(screen.getByRole("textbox", { name: "Search" }), "right")?.querySelector("kbd");
    expect(kbd?.textContent).toBe("/");
    expect(kbd?.classList).toContain(classes.keyHint);
    expect(kbd?.getAttribute("aria-hidden")).toBe("true");
  });

  it("lets a right section from the caller replace the key hint", () => {
    renderInput(<SearchInput aria-label="Search" keyHint="/" rightSection={<CloseButton aria-label="Clear" />} />);
    const right = sectionOf(screen.getByRole("textbox", { name: "Search" }), "right");
    expect(right?.querySelector("kbd")).toBeNull();
    expect(screen.getByRole("button", { name: "Clear" })).toBeTruthy();
  });

  it("forwards its ref to the input element", () => {
    const ref = createRef<HTMLInputElement>();
    renderInput(<SearchInput ref={ref} aria-label="Search" />);
    expect(ref.current).toBe(screen.getByRole("textbox", { name: "Search" }));
  });

  it("forwards TextInput props to the field", () => {
    const onChange = vi.fn();
    const onKeyDown = vi.fn();
    renderInput(
      <SearchInput
        aria-label="Find a user"
        placeholder="Find a user"
        value="Al"
        onChange={onChange}
        onKeyDown={onKeyDown}
        maxLength={100}
        data-autofocus
        mb="xs"
      />,
    );
    const input = screen.getByRole("textbox", { name: "Find a user" }) as HTMLInputElement;
    expect(input.value).toBe("Al");
    expect(input.getAttribute("placeholder")).toBe("Find a user");
    expect(input.getAttribute("maxlength")).toBe("100");
    expect(input.hasAttribute("data-autofocus")).toBe(true);

    fireEvent.change(input, { target: { value: "Ali" } });
    expect(onChange).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(onKeyDown).toHaveBeenCalledTimes(1);
  });

  it("passes the variant through without forcing one", () => {
    renderInput(
      <>
        <SearchInput aria-label="Default" />
        <SearchInput aria-label="Filled" variant="filled" />
      </>,
    );
    expect(wrapperOf(screen.getByRole("textbox", { name: "Default" })).getAttribute("data-variant")).toBe("default");
    expect(wrapperOf(screen.getByRole("textbox", { name: "Filled" })).getAttribute("data-variant")).toBe("filled");
  });

  it("keeps the accessible name from aria-label or a label", () => {
    renderInput(
      <>
        <SearchInput aria-label="Search templates" placeholder="Search templates..." />
        <SearchInput label="Search photos" />
      </>,
    );
    expect(screen.getByRole("textbox", { name: "Search templates" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Search photos" })).toBeTruthy();
  });

  it("adds its classes alongside the caller's className and classNames", () => {
    renderInput(
      <>
        <SearchInput aria-label="Object" className="picker" classNames={{ input: "field", wrapper: "box" }} />
        <SearchInput aria-label="Function" classNames={() => ({ input: "computed" })} />
      </>,
    );
    const input = screen.getByRole("textbox", { name: "Object" });
    expect(input.classList).toContain(classes.input);
    expect(input.classList).toContain("field");
    expect(wrapperOf(input).classList).toContain(classes.wrapper);
    expect(wrapperOf(input).classList).toContain("box");
    expect(input.closest(".picker")).not.toBeNull();

    const computed = screen.getByRole("textbox", { name: "Function" });
    expect(computed.classList).toContain(classes.input);
    expect(computed.classList).toContain("computed");
  });
});
