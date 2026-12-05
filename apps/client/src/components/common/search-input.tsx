import React, { useState, useEffect } from "react";
import { Group } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { useTranslation } from "react-i18next";
import { SearchInput as SearchInputBase } from "@/components/ui/search-input";

export interface SearchInputProps {
  placeholder?: string;
  ariaLabel?: string;
  debounceDelay?: number;
  onSearch: (value: string) => void;
}

export function SearchInput({
  placeholder,
  ariaLabel,
  debounceDelay = 500,
  onSearch,
}: SearchInputProps) {
  const { t } = useTranslation();
  const [value, setValue] = useState("");
  const [debouncedValue] = useDebouncedValue(value, debounceDelay);

  useEffect(() => {
    onSearch(debouncedValue);
  }, [debouncedValue, onSearch]);

  return (
    <Group mb="sm">
      <SearchInputBase
        placeholder={placeholder || t("Search...")}
        aria-label={ariaLabel || placeholder || t("Search")}
        value={value}
        onChange={(e) => setValue(e.currentTarget.value)}
      />
    </Group>
  );
}
