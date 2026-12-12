"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { authClient } from "~/lib/auth-client";
import { createIdleTimer } from "~/lib/idle-timer";
import { ROUTES } from "~/lib/routes";

const ACTIVITY = ["pointerdown", "keydown", "wheel", "touchmove"] as const;
/** Only a time. It lets open tabs know that another one is being used. */
const STORAGE_KEY = "atmen-session-renewed-at";

/** Keeps the session going while someone works, and warns them before it ends (AUTH-06). */
export function IdleGuard({ idleSeconds }: { idleSeconds: number }) {
  const t = useTranslations("portals.idle");
  const [isWarning, setIsWarning] = useState(false);
  const timer = useRef<ReturnType<typeof createIdleTimer>>(null);

  useEffect(() => {
    const created = createIdleTimer({
      idleSeconds,
      renew: async () => {
        const { data, error } = await authClient.getSession();
        if (error) return "unknown";
        return data ? "active" : "ended";
      },
      shared: {
        get: () => Number(localStorage.getItem(STORAGE_KEY)),
        set: (time) => localStorage.setItem(STORAGE_KEY, String(time)),
      },
      onWarning: setIsWarning,
      onEnd: () => void leave(),
    });
    timer.current = created;
    const { touch, stop } = created;
    for (const event of ACTIVITY)
      window.addEventListener(event, touch, { passive: true });
    return () => {
      stop();
      for (const event of ACTIVITY) window.removeEventListener(event, touch);
    };
  }, [idleSeconds]);

  return (
    <AlertDialog open={isWarning}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("title")}</AlertDialogTitle>
          <AlertDialogDescription>{t("body")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction
            onClick={(event) => {
              // It closes once the server has answered.
              event.preventDefault();
              void timer.current?.extend();
            }}
          >
            {t("continue")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

async function leave() {
  // The page goes away even without a connection: someone else may be looking at the screen.
  await authClient.signOut().catch(() => null);
  window.location.assign(ROUTES.sessionExpired);
}
