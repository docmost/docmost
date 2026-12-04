import SettingsTitle from "@/components/settings/settings-title.tsx";
import React from "react";
import { Skeleton, Stack } from "@mantine/core";
import useUserRole from "@/hooks/use-user-role.tsx";
import LicenseDetails from "@/ee/licence/components/license-details.tsx";
import ActivateLicenseForm from "@/ee/licence/components/activate-license-modal.tsx";
import InstallationDetails from "@/ee/licence/components/installation-details.tsx";
import OssDetails from "@/ee/licence/components/oss-details.tsx";
import { useLicenseInfo } from "@/ee/licence/queries/license-query.ts";
import { DocumentTitle } from "@/components/ui/document-title.tsx";

export default function License() {
  const { isAdmin } = useUserRole();
  const { data, isFetched } = useLicenseInfo({ enabled: isAdmin });

  if (!isAdmin) {
    return null;
  }

  return (
    <>
      <DocumentTitle title="License" />
      <SettingsTitle title="License" />

      <ActivateLicenseForm />

      <InstallationDetails />

      {!isFetched ? (
        <Stack gap="md" aria-hidden>
          <Skeleton height={20} width="40%" />
          <Skeleton height={120} />
        </Stack>
      ) : data ? (
        <LicenseDetails />
      ) : (
        <OssDetails />
      )}
    </>
  );
}
