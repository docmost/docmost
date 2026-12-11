import { Link } from "react-router-dom";
import { Text } from "@mantine/core";
import classes from "@/ee/analytics/styles/analytics.module.css";
import { IAnalyticsUser } from "@/ee/analytics/types/analytics.types";
import { useProfileUrl } from "@/ee/analytics/hooks/use-profile-url";

export function UserName({ user }: { user: IAnalyticsUser }) {
  const profileUrl = useProfileUrl()(user);
  const name = user.name || user.email;

  if (!profileUrl) {
    return (
      <Text size="sm" fw={500} truncate>
        {name}
      </Text>
    );
  }

  return (
    <Text
      component={Link}
      to={profileUrl}
      size="sm"
      fw={500}
      truncate
      className={classes.titleLink}
      display="block"
    >
      {name}
    </Text>
  );
}
