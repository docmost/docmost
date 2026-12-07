import { useEffect } from "react";
import { Switch, Text, Title, useComputedColorScheme, useMantineColorScheme } from "@mantine/core";
import { ButtonsSection } from "./buttons-section";
import { installForcedStates } from "./force-states";
import { FoundationsSection } from "./foundations-section";
import { InputsSection } from "./inputs-section";
import { ModalSection } from "./modal-section";
import { NotificationsSection } from "./notifications-section";
import { PillsMenusSection } from "./pills-menus-section";
import { SearchSection } from "./search-section";
import { SelectsSection } from "./selects-section";
import { TableSection } from "./table-section";
import { TogglesSection } from "./toggles-section";
import classes from "./ui-kit.module.css";

// Same ids as each section's KitSection.
const SECTIONS = [
  { id: "foundations", label: "Foundations" },
  { id: "buttons", label: "Buttons" },
  { id: "inputs", label: "Form inputs" },
  { id: "selects", label: "Selects" },
  { id: "search", label: "Search fields" },
  { id: "toggles", label: "Checkbox and switch" },
  { id: "modals", label: "Modals" },
  { id: "notifications", label: "Notifications" },
  { id: "tables", label: "Tables" },
  { id: "pills-menus", label: "Pills, menus and cards" },
];

export default function UiKitPage() {
  const { setColorScheme } = useMantineColorScheme();
  const colorScheme = useComputedColorScheme("light");

  useEffect(() => installForcedStates(), []);

  return (
    <div className={classes.page}>
      <header className={classes.header}>
        <div>
          <Title order={1}>UI kit</Title>
          <Text size="sm" c="dimmed">
            Dev only. The Docmost tokens and each component in its states.
          </Text>
        </div>
        <Switch
          label="Dark mode"
          checked={colorScheme === "dark"}
          onChange={(event) => setColorScheme(event.currentTarget.checked ? "dark" : "light")}
        />
      </header>

      <nav className={classes.nav} aria-label="UI kit sections">
        <ul className={classes.navList}>
          {SECTIONS.map(({ id, label }) => (
            <li key={id}>
              <a className={classes.navLink} href={`#${id}`}>
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <main className={classes.main}>
        <FoundationsSection />
        <ButtonsSection />
        <InputsSection />
        <SelectsSection />
        <SearchSection />
        <TogglesSection />
        <ModalSection />
        <NotificationsSection />
        <TableSection />
        <PillsMenusSection />
      </main>
    </div>
  );
}
