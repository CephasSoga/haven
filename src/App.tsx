import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { HashRouter, Navigate, Route, Routes, useLocation } from "react-router";
import { Shell } from "@/components/Shell";
import { ConfirmHost } from "@/components/confirm";
import { MODULES } from "@/modules/registry";
import { TodayPage } from "@/pages/TodayPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { applyTheme, useSettings } from "@/store/settings";
import { useMorningScheduler } from "@/modules/feed/scheduler";
import { useReminders } from "@/lib/notify";
import { useBackgroundMode } from "@/lib/desktop";
import { useReleaseChecker } from "@/modules/releases/check";
import { UpdateBanner } from "@/components/UpdateBanner";
import { Notices } from "@/components/Notices";
import { RecordingPill } from "@/modules/meetings/RecordingPill";
import { FocusPill } from "@/modules/focus/FocusPill";
import { PlayerBar } from "@/modules/podcasts/PlayerBar";
import { usePodcastChecker } from "@/modules/podcasts/player";
import { useAudiobookRunner } from "@/modules/library/audiobook";
import { useFocusEngine } from "@/modules/focus/engine";
import { useMeditationEngine } from "@/modules/focus/meditation/engine";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LockGuard } from "@/components/LockScreen";
import { useAutoLock } from "@/lib/lock";
import { cloudEnabled, startAuth, useAuth } from "@/lib/cloud";
import { startPlan } from "@/lib/plan";
import { startSync, stopSync } from "@/lib/sync";
import { AuthScreen } from "@/pages/AuthScreen";
import { HomeScreen } from "@/pages/HomeScreen";
import { inApp } from "@/lib/platform";

const RecapPage = lazy(() => import("@/modules/recap/RecapPage").then((m) => ({ default: m.RecapPage })));

/** Whether this browser has been past the home screen (or signed in) before: if so, it goes straight to signing in. */
const VISITED = "haven:visited";
const visitedBefore = () => {
  try {
    return !!localStorage.getItem(VISITED) || !!localStorage.getItem("haven:auth");
  } catch {
    return false;
  }
};
const markVisited = () => {
  try {
    localStorage.setItem(VISITED, "1");
  } catch {
    /* only a convenience */
  }
};

startAuth();
startPlan();

function useThemeSync() {
  const theme = useSettings((s) => s.theme);
  useEffect(() => {
    applyTheme(theme);
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [theme]);
}

export function App() {
  return (
    <ErrorBoundary fullScreen>
      <Root />
    </ErrorBoundary>
  );
}

function Root() {
  useThemeSync();
  const status = useAuth((s) => s.status);
  const account = useAuth((s) => s.account);
  // On the web, someone new starts at the home screen; the apps (already installed) go straight in.
  const [entry, setEntry] = useState<"home" | "signin" | "signup" | "in">(() => (!inApp && !visitedBefore() ? "home" : "signin"));
  const start = (mode: "signin" | "signup") => {
    markVisited();
    setEntry(cloudEnabled ? mode : "in");
  };
  useEffect(() => {
    if (status === "signed-in") markVisited();
  }, [status]);

  // Signed in: keep this device and the account in step.
  useEffect(() => {
    if (!cloudEnabled || status !== "signed-in" || !account) return;
    void startSync(account).then(() => {
      if (!useSettings.getState().name && account.name) useSettings.getState().set({ name: account.name });
    });
    return () => stopSync();
  }, [status, account?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (cloudEnabled && status === "loading") return <Splash />;
  if (entry === "home" && (!cloudEnabled || status === "signed-out")) return <HomeScreen onStart={start} />;
  if (cloudEnabled && status === "signed-out")
    return (
      <>
        <AuthScreen key={entry} start={entry === "signup" ? "signup" : "signin"} onHome={inApp ? undefined : () => setEntry("home")} />
        <ConfirmHost />
        <Notices />
      </>
    );
  return <Main />;
}

function Splash() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas">
      <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-14 animate-pulse rounded-2xl shadow-card" />
    </div>
  );
}

function Main() {
  useMorningScheduler();
  useReminders();
  useBackgroundMode();
  useFocusEngine();
  useMeditationEngine();
  useAutoLock();
  usePodcastChecker();
  useAudiobookRunner();
  useReleaseChecker();
  return (
    <HashRouter>
      <Shell>
        <PageBoundary>
        <Suspense fallback={<div className="h-[60dvh]" />}>
        <Routes>
          <Route path="/" element={<TodayPage />} />
          {MODULES.map(({ id, path, name, page: Page }) => (
            <Route
              key={id}
              path={path}
              element={
                <LockGuard id={id} name={name}>
                  <Page />
                </LockGuard>
              }
            />
          ))}
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/recap" element={<RecapPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
        </PageBoundary>
      </Shell>
      <ConfirmHost />
      <UpdateBanner />
      <RecordingPill />
      <FocusPill />
      <PlayerBar />
      <Notices />
    </HashRouter>
  );
}

/** A crash on one page leaves the menu working, and clears when you go to another page. */
function PageBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return <ErrorBoundary resetKey={pathname}>{children}</ErrorBoundary>;
}
