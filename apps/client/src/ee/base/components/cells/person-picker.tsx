import { useEffect, useId, useRef, useState } from "react";
import { IconX } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import clsx from "clsx";
import { CustomAvatar } from "@/components/ui/custom-avatar";
import { useListKeyboardNav } from "@/ee/base/hooks/use-list-keyboard-nav";
import { usePersonSearch } from "@/ee/base/hooks/use-person-search";
import type { UserRef } from "@/ee/base/types/base.types";
import classes from "@/ee/base/styles/cells.module.css";

type PersonPickerProps = {
  multiple: boolean;
  selected: UserRef[];
  onToggle: (person: UserRef, selected: boolean) => void;
  onEscape: () => void;
};

export function PersonPicker({
  multiple,
  selected,
  onToggle,
  onEscape,
}: PersonPickerProps) {
  const { t } = useTranslation();
  const listId = useId();
  const [search, setSearch] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const suggestions = usePersonSearch(search, true);
  const selectedIds = new Set(selected.map(({ id }) => id));
  // Chosen people show as tags above, so the list leaves them out.
  const available = suggestions.filter(({ id }) => !selectedIds.has(id));
  const { activeIndex, setActiveIndex, handleNavKey, setOptionRef } =
    useListKeyboardNav(available.length, [search]);
  const label = t(multiple ? "Search people" : "Search for a person");

  useEffect(() => {
    const frame = requestAnimationFrame(() => searchRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);

  const select = ({ id, name, avatarUrl }: UserRef) => {
    onToggle({ id, name, avatarUrl }, true);
    searchRef.current?.focus();
  };

  return (
    <div className={classes.personPicker}>
      <div className={clsx(classes.personTagArea, classes.personPickerTags)}>
        {selected.map((person) => {
          const name = person.name ?? t("Deleted user");
          return (
            <span key={person.id} className={classes.personTag}>
              <CustomAvatar
                avatarUrl={person.avatarUrl ?? ""}
                name={name}
                size={18}
                radius="xl"
              />
              <span className={classes.personTagName}>{name}</span>
              <button
                type="button"
                aria-label={t("Remove {{name}}", { name })}
                className={classes.personTagRemove}
                onClick={(event) => {
                  event.stopPropagation();
                  onToggle(person, false);
                  searchRef.current?.focus();
                }}
              >
                <IconX size={12} />
              </button>
            </span>
          );
        })}
        <input
          ref={searchRef}
          className={classes.personTagInput}
          placeholder={selected.length ? t("Search...") : label}
          role="combobox"
          aria-expanded
          aria-label={label}
          aria-controls={listId}
          aria-activedescendant={
            available[activeIndex] ? listId + "-" + activeIndex : undefined
          }
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || handleNavKey(event)) return;
            if (event.key === "Escape") {
              event.preventDefault();
              onEscape();
            } else if (event.key === "Enter" && available[activeIndex]) {
              event.preventDefault();
              select(available[activeIndex]);
            } else if (
              event.key === "Backspace" &&
              !search &&
              selected.length
            ) {
              event.preventDefault();
              onToggle(selected[selected.length - 1], false);
            }
          }}
          data-autofocus
        />
      </div>
      <div className={classes.personDropdownDivider} />
      <div
        className={classes.selectDropdown}
        role="listbox"
        id={listId}
        aria-label={label}
        aria-multiselectable={multiple}
      >
        {available.map((member, idx) => (
          <div
            key={member.id}
            id={listId + "-" + idx}
            role="option"
            aria-selected={false}
            ref={setOptionRef(idx)}
            className={clsx(
              classes.selectOption,
              idx === activeIndex && classes.selectOptionKeyboardActive,
            )}
            onMouseEnter={() => setActiveIndex(idx)}
            onClick={() => select(member)}
          >
            <CustomAvatar
              avatarUrl={member.avatarUrl ?? ""}
              name={member.name ?? ""}
              size={24}
              radius="xl"
            />
            <div className={classes.personOptionText}>
              <span className={classes.personOptionName}>{member.name}</span>
              {member.email && (
                <span className={classes.personOptionEmail}>
                  {member.email}
                </span>
              )}
            </div>
          </div>
        ))}
        {!available.length && (
          <div className={classes.personDropdownHint}>
            {t("No people found")}
          </div>
        )}
      </div>
    </div>
  );
}
