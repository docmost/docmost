import { Popover } from "@mantine/core";
import { IBaseProperty, PersonTypeOptions } from "@/ee/base/types/base.types";
import {
  useReferenceStore,
  useHydrateUsers,
} from "@/ee/base/reference/reference-store";
import { PersonPicker } from "./person-picker";
import { PersonReadList } from "@/ee/base/components/cells/person-read-list";
import cellClasses from "@/ee/base/styles/cells.module.css";

type CellPersonProps = {
  value: unknown;
  property: IBaseProperty;
  rowId: string;
  isEditing: boolean;
  onCommit: (value: unknown) => void;
  onValueChange: (value: unknown) => void;
  onCancel: () => void;
};

export function CellPerson({
  value,
  property,
  isEditing,
  onCommit,
  onValueChange,
  onCancel,
}: CellPersonProps) {
  const allowMultiple =
    (property.typeOptions as PersonTypeOptions)?.allowMultiple === true;

  const personIds = Array.isArray(value)
    ? (value as string[])
    : typeof value === "string"
      ? [value]
      : [];

  const store = useReferenceStore(property.pageId);
  const hydrateUsers = useHydrateUsers(property.pageId);

  if (isEditing) {
    return (
      <Popover
        opened
        onChange={(o) => {
          if (!o) onCancel();
        }}
        onClose={onCancel}
        position="bottom-start"
        width={300}
        trapFocus
        closeOnClickOutside
        closeOnEscape
        hideDetached={false}
      >
        <Popover.Target>
          <div className={cellClasses.popoverTarget}>
            <PersonReadList personIds={personIds} users={store.users} />
          </div>
        </Popover.Target>
        <Popover.Dropdown p={0}>
          <PersonPicker
            multiple={allowMultiple}
            selected={personIds.map((id) => ({
              id,
              name: store.users[id]?.name ?? id.substring(0, 8),
              avatarUrl: store.users[id]?.avatarUrl ?? null,
            }))}
            onEscape={onCancel}
            onToggle={(person, selected) => {
              if (selected) hydrateUsers([person]);
              if (!allowMultiple) {
                onCommit(selected ? person.id : null);
                return;
              }
              const ids = selected
                ? [...personIds, person.id]
                : personIds.filter((id) => id !== person.id);
              onValueChange(ids.length ? ids : null);
            }}
          />
        </Popover.Dropdown>
      </Popover>
    );
  }

  if (personIds.length === 0) {
    return <span className={cellClasses.emptyValue} />;
  }

  return <PersonReadList personIds={personIds} users={store.users} />;
}
