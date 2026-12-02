import { Loader, Menu, ScrollArea } from "@mantine/core";
import { IconChevronRight } from "@tabler/icons-react";
import { ReactNode } from "react";
import {
  CommandItem,
  CommandSet,
  getSubmenuItems,
  OpenSubmenu,
} from "./command-items.ts";
import classes from "./ai-menu.module.css";

interface CommandSelectorProps {
  selectedIndex: number;

  isLoading: boolean;
  output: string;
  currentItems: CommandItem[];
  withSubmenus: boolean;
  openSubmenu: OpenSubmenu | null;
  children: ReactNode;
  handleCommand(item: CommandItem): void;
  onSubmenuChange(commandSet: CommandSet, opened: boolean): void;
}

const CommandSelector = ({
  selectedIndex,
  children,
  isLoading,
  output,
  currentItems,
  withSubmenus,
  openSubmenu,
  handleCommand,
  onSubmenuChange,
}: CommandSelectorProps) => {
  return (
    <Menu
      opened={!isLoading && currentItems.length > 0}
      middlewares={{ flip: false }}
      position="bottom-start"
      offset={4}
      width={250}
      trapFocus={false}
      shadow="lg"
    >
      <Menu.Target>{children}</Menu.Target>
      <Menu.Dropdown>
        <ScrollArea.Autosize
          type="scroll"
          scrollbarSize={5}
          // fits the nine top-level items without scrolling
          mah={320}
        >
          {currentItems.map((item, index) => {
            const className =
              selectedIndex === index ? classes.menuItemSelected : undefined;
            const showLoader =
              isLoading && output === "" && !item.subCommandSet;
            const leftSection = showLoader ? (
              <Loader size={14} />
            ) : item.icon ? (
              <item.icon size={16} />
            ) : undefined;
            const rightSection = item.subCommandSet ? (
              <IconChevronRight size={14} />
            ) : undefined;
            const submenuSet = withSubmenus ? item.subCommandSet : undefined;

            if (submenuSet) {
              const highlightedIndex =
                openSubmenu?.commandSet === submenuSet
                  ? openSubmenu.selectedIndex
                  : -1;

              return (
                <Menu.Sub
                  key={item.id}
                  opened={openSubmenu?.commandSet === submenuSet}
                  onChange={(opened) => onSubmenuChange(submenuSet, opened)}
                  floatingStrategy="fixed"
                >
                  <Menu.Sub.Target>
                    <Menu.Sub.Item
                      className={className}
                      leftSection={leftSection}
                      rightSection={rightSection}
                      onClick={() => onSubmenuChange(submenuSet, true)}
                      disabled={isLoading}
                    >
                      {item.name}
                    </Menu.Sub.Item>
                  </Menu.Sub.Target>
                  <Menu.Sub.Dropdown>
                    {getSubmenuItems(submenuSet).map((subItem, subIndex) => (
                      <Menu.Item
                        key={subItem.id}
                        className={
                          highlightedIndex === subIndex
                            ? classes.menuItemSelected
                            : undefined
                        }
                        leftSection={
                          subItem.icon ? <subItem.icon size={16} /> : undefined
                        }
                        onClick={() => handleCommand(subItem)}
                      >
                        {subItem.name}
                      </Menu.Item>
                    ))}
                  </Menu.Sub.Dropdown>
                </Menu.Sub>
              );
            }

            return (
              <Menu.Item
                key={item.id}
                className={className}
                leftSection={leftSection}
                rightSection={rightSection}
                onClick={() => handleCommand(item)}
                disabled={isLoading}
              >
                {item.name}
              </Menu.Item>
            );
          })}
        </ScrollArea.Autosize>
      </Menu.Dropdown>
    </Menu>
  );
};

export { CommandSelector };
