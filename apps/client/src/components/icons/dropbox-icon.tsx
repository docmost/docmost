import { rem } from "@mantine/core";

export function DropboxIcon({ size = 24 }: { size?: number | string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      style={{ width: rem(size), height: rem(size) }}
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="#0061ff"
    >
      <path d="M6.1 2 0.3 5.8l5.8 3.7 5.9-3.7zM17.9 2 12 5.8l5.9 3.7 5.8-3.7zM6.1 9.5.3 13.3l5.8 3.8 5.9-3.8zm11.8 0L12 13.3l5.9 3.8 5.8-3.8zM12 14.7l-5.9 3.8 5.9 3.8 5.9-3.8z" />
    </svg>
  );
}
