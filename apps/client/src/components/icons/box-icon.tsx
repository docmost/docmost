import { rem } from "@mantine/core";

export function BoxIcon({ size = 24 }: { size?: number | string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      style={{ width: rem(size), height: rem(size) }}
      viewBox="0 0 32 32"
      aria-hidden="true"
      fill="none"
      stroke="#1473e6"
      strokeWidth="2.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2.3 8v10" />
      <circle cx="6.4" cy="18.1" r="4.1" />
      <circle cx="16.4" cy="18.1" r="4.1" />
      <path d="m22.5 14 7.2 8.2m0-8.2-7.2 8.2" />
    </svg>
  );
}
