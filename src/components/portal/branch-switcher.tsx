"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useOptimistic, useState, useTransition } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { TEXT_DIRECTION } from "~/i18n/config";

type Clinic = {
  clinicId: string;
  nameAr: string;
  nameEn: string;
  branches: { id: string; name: string }[];
};

/** For someone with more than one branch or clinic: which one the pages are about. */
export function BranchSwitcher({
  clinics,
  branchId,
  onSwitch,
}: {
  clinics: Clinic[];
  branchId: string;
  onSwitch: (branchId: string) => Promise<void>;
}) {
  const t = useTranslations("portals.switcher");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const [isSwitching, startSwitching] = useTransition();
  const [chosen, setChosen] = useOptimistic(branchId);
  const [hasFailed, setHasFailed] = useState(false);
  if (clinics.flatMap(({ branches }) => branches).length < 2) return null;

  const choose = (next: string) =>
    startSwitching(async () => {
      setChosen(next);
      setHasFailed(false);
      try {
        await onSwitch(next);
      } catch {
        setHasFailed(true);
        return;
      }
      // Nothing of the clinic before stays on the screen.
      await queryClient.resetQueries();
    });

  return (
    <>
      <Select
        dir={TEXT_DIRECTION[locale]}
        value={chosen}
        disabled={isSwitching}
        onValueChange={choose}
      >
        <SelectTrigger
          aria-label={t("label")}
          className="w-auto max-w-40 sm:max-w-64"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper">
          {clinics.map(({ clinicId, nameAr, nameEn, branches }) => (
            <SelectGroup key={clinicId}>
              <SelectLabel>{locale === "ar" ? nameAr : nameEn}</SelectLabel>
              {branches.map(({ id, name }) => (
                <SelectItem key={id} value={id}>
                  {name}
                </SelectItem>
              ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
      {hasFailed && <AuthAlert>{t("failed")}</AuthAlert>}
    </>
  );
}
