// Adapted from assistant-ui/assistant-ui@051af3400680fbbdf0aa84365359320d0f903ac3
// packages/ui/src/components/react/assistant-ui/elements/thread-list.aui.tsx
// MIT, Copyright (c) 2026 AgentbaseAI Inc. See ../../ui/LICENSE.assistant-ui.
// Printroom uses zero for an unknown local day during server rendering.
import { useSyncExternalStore } from "react";

const startOfLocalDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

const subscribeToNextDay = (onDayChange: () => void) => {
  let timeout: number;
  const scheduleNextDay = () => {
    const now = new Date();
    const startOfTomorrow = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
    ).getTime();
    timeout = window.setTimeout(() => {
      onDayChange();
      scheduleNextDay();
    }, startOfTomorrow - now.getTime());
  };
  scheduleNextDay();
  // Recheck after a suspended tab wakes or the local time zone changes.
  const resync = () => {
    window.clearTimeout(timeout);
    onDayChange();
    scheduleNextDay();
  };
  window.addEventListener("focus", resync);
  window.addEventListener("pageshow", resync);
  return () => {
    window.clearTimeout(timeout);
    window.removeEventListener("focus", resync);
    window.removeEventListener("pageshow", resync);
  };
};

const getStartOfToday = () => startOfLocalDay(new Date());

// A server render and hydration see no day start, so a prerender never reads
// the clock; a client-only mount groups on its first render.
const getServerStartOfToday = () => 0;

export const useStartOfToday = () =>
  useSyncExternalStore<number>(
    subscribeToNextDay,
    getStartOfToday,
    getServerStartOfToday,
  );
