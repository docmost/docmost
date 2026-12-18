import { IconStar, IconStarFilled } from "@tabler/icons-react";

type FavoriteIconProps = {
  favorited: boolean;
  size?: number;
};

// The star beside "Add to favorites" and "Remove from favorites" in menus: filled yellow once favorited.
export function FavoriteIcon({ favorited, size = 16 }: FavoriteIconProps) {
  return favorited ? (
    <IconStarFilled size={size} color="var(--mantine-color-yellow-filled)" />
  ) : (
    <IconStar size={size} />
  );
}
