"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import motherAndDaughter from "~/assets/auth/mother-and-daughter.jpg";
import { CheckEmail } from "~/components/auth/check-email";
import { RoleCards } from "~/components/auth/role-cards";
import { SignUpForm } from "~/components/auth/sign-up-form";
import type { Choice } from "~/components/auth/sign-up-fields";
import type { AreaChoice } from "~/components/forms/area-field";
import { Photo } from "~/components/media/photo";
import type { AccountType } from "~/schemas/auth";

export function SignUpScreen({
  specialties,
  areas,
}: {
  specialties: Choice[];
  areas: AreaChoice[];
}) {
  const t = useTranslations("auth.signUp");
  const [accountType, setAccountType] = useState<AccountType>("PATIENT");
  const [sentTo, setSentTo] = useState<string | null>(null);

  if (sentTo) return <CheckEmail email={sentTo} />;

  return (
    <div className="mx-auto grid w-full max-w-[74.5rem] gap-9 lg:grid-cols-[28.75rem_1fr]">
      <aside className="relative hidden h-[45rem] flex-col justify-end rounded-3xl bg-sage p-4.5 lg:flex">
        <Photo
          src={motherAndDaughter}
          preload
          sizes="(min-width: 1024px) 30rem, 1px"
          className="absolute! inset-0 rounded-3xl"
        />
        <div className="relative flex flex-col gap-2 rounded-lg bg-card p-4.5">
          <p className="text-lg font-bold">{t("panelTitle")}</p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {t("panelBody")}
          </p>
        </div>
      </aside>
      <div className="flex flex-col gap-5.5">
        <div className="flex flex-col gap-2">
          <h1 className="text-4xl tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground">{t("intro")}</p>
        </div>
        <RoleCards
          look="page"
          label={t("intro")}
          describe={(type) => t(`about.${type}`)}
          value={accountType}
          onChange={setAccountType}
        />
        <SignUpForm
          accountType={accountType}
          specialties={specialties}
          areas={areas}
          onSent={setSentTo}
        />
      </div>
    </div>
  );
}
