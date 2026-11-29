import SettingsTitle from "@/components/settings/settings-title.tsx";
import React from "react";
import useUserRole from "@/hooks/use-user-role.tsx";
import LicenseDetails from "@/ee/licence/components/license-details.tsx";
import ActivateLicenseForm from "@/ee/licence/components/activate-license-modal.tsx";
import InstallationDetails from "@/ee/licence/components/installation-details.tsx";
import OssDetails from "@/ee/licence/components/oss-details.tsx";
import { useLicenseInfo } from "@/ee/licence/queries/license-query.ts";
import { DocumentTitle } from "@/components/ui/document-title.tsx";

export default function License() {
  const hasLicense = Boolean(useLicenseInfo().data);
  const { isAdmin } = useUserRole();

  if (!isAdmin) {
    return null;
  }

  return (
    <>
      <DocumentTitle title="License" />
      <SettingsTitle title="License" />

      <ActivateLicenseForm />

      <InstallationDetails />

      {hasLicense ? <LicenseDetails /> : <OssDetails />}
    </>
  );
}
