import { AppShell, Box, Container, rem, useDirection } from "@mantine/core";
import React, { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import SettingsSidebar from "@/components/settings/settings-sidebar.tsx";
import { useAtom } from "jotai";
import {
  asideStateAtom,
  desktopSidebarAtom,
  mobileSidebarAtom,
  sidebarWidthAtom,
} from "@/components/layouts/global/hooks/atoms/sidebar-atom.ts";
import { SpaceSidebar } from "@/features/space/components/sidebar/space-sidebar.tsx";
import { lazyWithPrefetch } from "@/lib/lazy-prefetch.ts";

const AiChatSidebar = lazyWithPrefetch(
  () => import("@/ee/ai-chat/components/ai-chat-sidebar.tsx"),
);
import { AppHeader } from "@/components/layouts/global/app-header.tsx";
import Aside from "@/components/layouts/global/aside.tsx";
import classes from "./app-shell.module.css";
import { useTrialEndAction } from "@/ee/hooks/use-trial-end-action.tsx";
import AnnouncementBanners from "@/ee/announcement/components/announcement-banners.tsx";
import GlobalSidebar from "@/components/layouts/global/global-sidebar.tsx";
import { ASIDE_PANEL_ID } from "@/hooks/use-toggle-aside.tsx";
import { LicenseBar } from "@/ee/licence/components/license-bar.tsx";
import { useLicenseReminder } from "@/ee/licence/hooks/use-license-reminder.ts";
import { MAIN_CONTENT_ID, SkipToMain } from "@/components/ui/skip-to-main.tsx";

export default function GlobalAppShell({
  children,
  sessionPending = false,
}: {
  children: React.ReactNode;
  sessionPending?: boolean;
}) {
  const { t } = useTranslation();
  const { dir } = useDirection();
  useTrialEndAction(!sessionPending);
  const [mobileOpened, setMobileOpened] = useAtom(mobileSidebarAtom);
  const [desktopOpened] = useAtom(desktopSidebarAtom);
  const [{ isAsideOpen, tab: asideTab }, setAsideState] =
    useAtom(asideStateAtom);
  const [sidebarWidth, setSidebarWidth] = useAtom(sidebarWidthAtom);
  const [isResizing, setIsResizing] = useState(false);
  const [announcementsHeight, setAnnouncementsHeight] = useState(0);
  const licenseReminder = useLicenseReminder();
  const sidebarRef = useRef(null);

  const startResizing = React.useCallback((mouseDownEvent) => {
    mouseDownEvent.preventDefault();
    setIsResizing(true);
  }, []);

  const stopResizing = React.useCallback(() => {
    setIsResizing(false);
  }, []);

  const resize = React.useCallback(
    (mouseMoveEvent) => {
      if (isResizing) {
        const { left, right } = sidebarRef.current.getBoundingClientRect();
        const newWidth = dir === "rtl"
          ? right - mouseMoveEvent.clientX
          : mouseMoveEvent.clientX - left;
        if (newWidth < 220) {
          setSidebarWidth(220);
          return;
        }
        if (newWidth > 600) {
          setSidebarWidth(600);
          return;
        }
        setSidebarWidth(newWidth);
      }
    },
    [isResizing, dir],
  );

  useEffect(() => {
    //https://codesandbox.io/p/sandbox/kz9de
    window.addEventListener("mousemove", resize);
    window.addEventListener("mouseup", stopResizing);
    return () => {
      window.removeEventListener("mousemove", resize);
      window.removeEventListener("mouseup", stopResizing);
    };
  }, [resize, stopResizing]);

  const location = useLocation();
  const isSettingsRoute = location.pathname.startsWith("/settings");
  const isSpaceRoute = location.pathname.startsWith("/s/");
  const isAiRoute = location.pathname.startsWith("/ai");
  const isPageRoute = location.pathname.includes("/p/");
  const showGlobalSidebar = !isSpaceRoute && !isSettingsRoute && !isAiRoute;
  const isMobileOverlayOpened = mobileOpened || (isPageRoute && isAsideOpen);

  const closeMobilePanels = () => {
    setMobileOpened(false);
    setAsideState((s) => ({ ...s, isAsideOpen: false }));
  };

  // On mobile only one panel fits; whichever opened last wins
  useEffect(() => {
    if (isAsideOpen) setMobileOpened(false);
  }, [isAsideOpen]);

  useEffect(() => {
    if (mobileOpened) setAsideState((s) => ({ ...s, isAsideOpen: false }));
  }, [mobileOpened]);

  return (
    <>
      <SkipToMain />
      <AppShell
      // Mantine reads numeric sizes as rem; the measured banner height is in px
      header={{ height: `calc(${rem(45)} + ${announcementsHeight}px)` }}
      navbar={{
        width: isSpaceRoute ? sidebarWidth : 300,
        breakpoint: "sm",
        collapsed: {
          mobile: !mobileOpened,
          desktop: !desktopOpened,
        },
      }}
      aside={
        isPageRoute && {
          width: 350,
          breakpoint: "sm",
          collapsed: { mobile: !isAsideOpen, desktop: !isAsideOpen },
        }
      }
      padding="md"
    >
      <AppShell.Header className={classes.header}>
        {!sessionPending && (
          <>
            <AnnouncementBanners
              surface="app"
              onHeightChange={setAnnouncementsHeight}
              leading={
                licenseReminder && (
                  <LicenseBar
                    license={licenseReminder.license}
                    reminder={licenseReminder.reminder}
                    onDismiss={licenseReminder.dismiss}
                  />
                )
              }
              leadingKey={
                licenseReminder
                  ? `${licenseReminder.reminder.state}:${licenseReminder.reminder.step ?? ""}`
                  : undefined
              }
            />
            <Box px="md" h={45}>
              <AppHeader />
            </Box>
          </>
        )}
      </AppShell.Header>
      <AppShell.Navbar
        className={classes.navbar}
        withBorder={false}
        ref={sidebarRef}
        aria-label={
          isSpaceRoute
            ? t("Space navigation")
            : isSettingsRoute
              ? t("Settings navigation")
              : isAiRoute
                ? t("AI navigation")
                : t("Main navigation")
        }
      >
        {!sessionPending && (
          <>
            {isSpaceRoute && (
              <>
                <div className={classes.resizeHandle} onMouseDown={startResizing} />
                <SpaceSidebar />
              </>
            )}
            {isSettingsRoute && <SettingsSidebar />}
            {isAiRoute && (
              <React.Suspense fallback={null}>
                <AiChatSidebar />
              </React.Suspense>
            )}
            {showGlobalSidebar && <GlobalSidebar />}
          </>
        )}
      </AppShell.Navbar>
      <Box
        hiddenFrom="sm"
        className={classes.mobileOverlay}
        mod={{ opened: isMobileOverlayOpened }}
        onClick={closeMobilePanels}
      />
      <AppShell.Main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className={classes.main}
      >
        {isSettingsRoute ? (
          <Container size={900} pb={80}>
            {children}
          </Container>
        ) : (
          children
        )}
      </AppShell.Main>

      {isPageRoute && (
        <AppShell.Aside
          id={ASIDE_PANEL_ID}
          tabIndex={-1}
          className={classes.aside}
          p="md"
          withBorder={false}
          aria-label={
            asideTab === "comments"
              ? t("Comments")
              : asideTab === "toc"
                ? t("Table of contents")
                : asideTab === "chat"
                  ? t("AI Chat")
                  : asideTab === "details"
                    ? t("Details")
                    : undefined
          }
        >
          {!sessionPending && <Aside />}
        </AppShell.Aside>
      )}
    </AppShell>
    </>
  );
}
