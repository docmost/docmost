import { createRef } from "react";
import type { ReactNode } from "react";
import { MantineProvider, TextInput } from "@mantine/core";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { SettingsSwitchRow } from "./settings-switch-row";
import classes from "./settings-row.module.css";

beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(cleanup);
afterAll(() => vi.unstubAllGlobals());

const renderRow = (node: ReactNode) => render(<MantineProvider env="test">{node}</MantineProvider>);

const rootOf = (element: HTMLElement) => element.closest(`.${classes.root}`) as HTMLElement;

describe("SettingsSwitchRow", () => {
  it("renders the label, the description and a switch named by the label alone", () => {
    renderRow(
      <SettingsSwitchRow
        label="Include time"
        description="Applies to every date in this property"
        checked={false}
        onChange={vi.fn()}
      />,
    );
    const toggle = screen.getByRole("switch", { name: "Include time" });
    expect(screen.getByText("Include time")).toBeTruthy();
    expect(screen.getByText("Applies to every date in this property")).toBeTruthy();
    expect(toggle.getAttribute("type")).toBe("checkbox");
  });

  it("links the description to the switch, after any description the caller links", () => {
    renderRow(
      <>
        <SettingsSwitchRow label="Include time" description="Applies to every date in this property" />
        <SettingsSwitchRow label="Show weekends" aria-describedby="weekend-help" />
        <p id="weekend-help">Saturday and Sunday</p>
      </>,
    );
    const describedBy = screen.getByRole("switch", { name: "Include time" }).getAttribute("aria-describedby");
    expect(describedBy?.split(" ").map((id) => document.getElementById(id)?.textContent)).toEqual([
      "Applies to every date in this property",
    ]);
    expect(screen.getByRole("switch", { name: "Show weekends" }).getAttribute("aria-describedby")).toBe(
      "weekend-help",
    );
  });

  it("toggles from a click on the label or the description", () => {
    const onChange = vi.fn();
    renderRow(<SettingsSwitchRow label="Include time" description="Applies to every date" onChange={onChange} />);
    fireEvent.click(screen.getByText("Include time"));
    fireEvent.click(screen.getByText("Applies to every date"));
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("owns no state: a controlled switch stays as the caller sets it", () => {
    const onChange = vi.fn();
    renderRow(<SettingsSwitchRow label="Include time" checked={false} onChange={onChange} />);
    const toggle = screen.getByRole("switch", { name: "Include time" }) as HTMLInputElement;
    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].target).toBe(toggle);
    expect(toggle.checked).toBe(false);
  });

  it("puts dependent content in a card below the row only when the caller passes it", () => {
    const { rerender } = renderRow(<SettingsSwitchRow label="Include time" checked={false} />);
    const plain = rootOf(screen.getByRole("switch", { name: "Include time" }));
    expect(plain.classList).not.toContain(classes.card);
    expect(plain.querySelector(`.${classes.dependent}`)).toBeNull();

    rerender(
      <MantineProvider env="test">
        <SettingsSwitchRow label="Include time" checked>
          <TextInput label="Time format" />
        </SettingsSwitchRow>
      </MantineProvider>,
    );
    const card = rootOf(screen.getByRole("switch", { name: "Include time" }));
    expect(card.classList).toContain(classes.card);
    expect(card.querySelector(`.${classes.dependent}`)?.contains(screen.getByRole("textbox", { name: "Time format" })))
      .toBe(true);

    rerender(
      <MantineProvider env="test">
        <SettingsSwitchRow label="Include time" checked={false}>
          {false}
        </SettingsSwitchRow>
      </MantineProvider>,
    );
    expect(rootOf(screen.getByRole("switch", { name: "Include time" })).classList).not.toContain(classes.card);
  });

  it("forwards its ref and the switch props", () => {
    const ref = createRef<HTMLInputElement>();
    renderRow(
      <SettingsSwitchRow ref={ref} label="Checked by default" checked disabled name="default-value" data-testid="toggle" />,
    );
    const toggle = screen.getByRole("switch", { name: "Checked by default" }) as HTMLInputElement;
    expect(ref.current).toBe(toggle);
    expect(toggle.checked).toBe(true);
    expect(toggle.disabled).toBe(true);
    expect(toggle.getAttribute("name")).toBe("default-value");
    expect(toggle.getAttribute("data-testid")).toBe("toggle");
  });

  it("uses the caller's id and keeps a caller's aria-labelledby", () => {
    renderRow(
      <>
        <SettingsSwitchRow id="include-time" label="Include time" />
        <span id="custom-name">Show times</span>
        <SettingsSwitchRow label="Ignored for the name" aria-labelledby="custom-name" />
      </>,
    );
    expect(screen.getByRole("switch", { name: "Include time" }).id).toBe("include-time");
    expect(screen.getByRole("switch", { name: "Show times" })).toBeTruthy();
  });
});
