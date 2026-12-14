import { Button } from "@mantine/core";
import React from "react";
import { getBillingPortalLink } from "@/ee/billing/services/billing-service.ts";
import { SettingsRow } from "@/components/ui/settings-row";

export default function ManageBilling() {
  const handleBillingPortal = async () => {
    try {
      const portalLink = await getBillingPortalLink();
      window.location.href = portalLink.url;
    } catch (err) {
      console.error("Failed to get billing portal link", err);
    }
  };

  return (
    <>
      <SettingsRow
        label="Manage subscription"
        description="Manage your your subscription, invoices, update payment details, and more."
      >
        <Button style={{ flexShrink: 0 }} onClick={handleBillingPortal}>
          Manage
        </Button>
      </SettingsRow>
    </>
  );
}
