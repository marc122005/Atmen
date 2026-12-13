"use client";

import { LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { signOut } from "~/lib/sign-out";

export function SignOutButton({
  look,
}: {
  look: "icon" | "iconOnDark" | "full";
}) {
  const t = useTranslations("portals");
  const [isSending, setIsSending] = useState(false);

  const submit = async () => {
    setIsSending(true);
    if (!(await signOut())) setIsSending(false);
  };

  if (look === "full")
    return (
      <Button variant="outline" size="lg" disabled={isSending} onClick={submit}>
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
      onClick={submit}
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
