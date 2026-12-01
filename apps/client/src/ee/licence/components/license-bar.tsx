import { ActionIcon, VisuallyHidden } from "@mantine/core";
import { IconX } from "@tabler/icons-react";
import { Link } from "react-router-dom";
import type { ReactNode } from "react";
import { Trans, useTranslation } from "react-i18next";
import { MAIN_CONTENT_ID } from "@/components/ui/skip-to-main.tsx";
import {
  ANNOUNCEMENT_COLOR_STYLES,
  ANNOUNCEMENT_TYPE_LABELS,
  ANNOUNCEMENT_TYPE_ICONS,
} from "@/ee/announcement/announcement.constants";
import classes from "@/ee/announcement/components/announcement-banners.module.css";
import { getEditionName } from "@/ee/licence/license.utils.ts";
import {
  ILicenseInfo,
  LicenseReminder,
} from "@/ee/licence/types/license.types.ts";
import { formatLocalized, useDateFnsLocale } from "@/lib/date-locale.ts";
import APP_ROUTE from "@/lib/app-route.ts";

type LicenseBarProps = {
  license: ILicenseInfo;
  reminder: LicenseReminder;
  onDismiss: () => void;
};

export function LicenseBar({ license, reminder, onDismiss }: LicenseBarProps) {
  const { t } = useTranslation();
  const locale = useDateFnsLocale();
  const colors = reminder.closable
    ? ANNOUNCEMENT_COLOR_STYLES.yellow
    : ANNOUNCEMENT_COLOR_STYLES.red;
  const TypeIcon = reminder.closable
    ? ANNOUNCEMENT_TYPE_ICONS.warning
    : ANNOUNCEMENT_TYPE_ICONS.critical;

  const typeLabel = reminder.closable
    ? ANNOUNCEMENT_TYPE_LABELS.warning
    : ANNOUNCEMENT_TYPE_LABELS.critical;

  const formatDate = (date: Date) =>
    formatLocalized(date, "dd MMMM, yyyy", "PPP", locale);
  const edition = getEditionName(license.licenseType);
  const date = formatDate(license.expiresAt);
  const endDate = formatDate(license.graceEndsAt);
  const { trial } = license;

  const isOverSeatLimit = reminder.state === "over-seat-limit";

  let message: ReactNode;
  if (isOverSeatLimit) {
    message = (
      <Trans
        i18nKey="Your license is over its seat limit. {{edition}} features are read-only until you <upgrade>upgrade</upgrade> or <members>deactivate members</members>."
        values={{ edition }}
        components={{
          upgrade: <Link to={APP_ROUTE.SETTINGS.WORKSPACE.LICENSE} />,
          members: <Link to={APP_ROUTE.SETTINGS.WORKSPACE.MEMBERS} />,
        }}
      />
    );
  } else if (reminder.state === "lapsed") {
    message = trial
      ? t("Your trial has ended. {{edition}} features are now read-only.", { edition })
      : t("Your license has expired. {{edition}} features are now read-only.", {
          edition,
        });
  } else if (reminder.state === "grace") {
    message = trial
      ? t("Your trial ended on {{date}}. {{edition}} features become read-only on {{endDate}}.", { date, edition, endDate })
      : t("Your license expired on {{date}}. {{edition}} features become read-only on {{endDate}}.", { date, edition, endDate });
  } else if (reminder.closable) {
    message = trial
      ? t("Your trial ends on {{date}}. Buy a license to keep {{edition}} features.", { date, edition })
      : t("Your license expires on {{date}}. Renew it to keep {{edition}} features.", { date, edition });
  } else if (reminder.daysLeft === 0) {
    message = trial ? t("Your trial ends today.") : t("Your license expires today.");
  } else {
    const count = reminder.daysLeft ?? 0;
    message = trial
      ? t("Your trial ends in {{count}} days", { count })
      : t("Your license expires in {{count}} days", { count });
  }

  return (
    <div
      className={classes.bar}
      data-dismissible={reminder.closable || undefined}
      style={{ backgroundColor: colors.background, color: colors.text }}
    >
      {TypeIcon && <TypeIcon size={18} className={classes.icon} aria-hidden />}
      <div>
        {/* The colon stays out of the key: i18next reads a spaceless "x:" key as a namespace */}
        <VisuallyHidden>{`${t(typeLabel)}: `}</VisuallyHidden>
        {message}
        {!isOverSeatLimit && (
          <>
            {" "}
            <Link to={APP_ROUTE.SETTINGS.WORKSPACE.LICENSE}>
              {t("Manage license")}
            </Link>
          </>
        )}
      </div>
      {reminder.closable && (
        <span className={classes.close}>
          <ActionIcon
            variant="subtle"
            color={colors.text}
            aria-label={t("Dismiss license reminder")}
            onClick={() => {
              onDismiss();
              document
                .getElementById(MAIN_CONTENT_ID)
                ?.focus({ preventScroll: true });
            }}
          >
            <IconX size={16} aria-hidden />
          </ActionIcon>
        </span>
      )}
    </div>
  );
}
