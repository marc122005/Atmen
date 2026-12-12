"use client";

import { LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { authClient } from "~/lib/auth-client";
import { ROUTES } from "~/lib/routes";

export function SignOutButton({
  look,
}: {
  look: "icon" | "iconOnDark" | "full";
}) {
  const t = useTranslations("portals");
  const [isSending, setIsSending] = useState(false);

  const signOut = async () => {
    setIsSending(true);
    const { error } = await authClient.signOut();
    if (error) return setIsSending(false);
    // A full page load, so nothing of this person stays in the browser's memory.
    window.location.assign(ROUTES.signIn);
  };

  if (look === "full")
    return (
      <Button
        variant="outline"
        size="lg"
        disabled={isSending}
        onClick={signOut}
      >
        {t("signOut")}
      </Button>
    );
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={t("signOut")}
      title={t("signOut")}
      disabled={isSending}
      onClick={signOut}
      className={
        look === "iconOnDark"
          ? "text-admin-foreground hover:bg-admin-surface hover:text-white"
          : undefined
      }
    >
      <LogOut aria-hidden className="rtl:-scale-x-100" />
    </Button>
  );
}
