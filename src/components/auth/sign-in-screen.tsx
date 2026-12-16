"use client";

import { cn } from "cn";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";

import doctorInClinic from "~/assets/auth/doctor-in-clinic.jpg";
import { AuthAlert } from "~/components/auth/auth-alert";
import { RoleCards } from "~/components/auth/role-cards";
import { SignInForm } from "~/components/auth/sign-in-form";
import { Photo } from "~/components/media/photo";
import { ROUTES } from "~/lib/routes";
import type { AccountType } from "~/schemas/auth";

type Notice =
  | "sessionExpired"
  | "linkInvalid"
  | "emailConfirmed"
  | "passwordChanged"
  | "accountClosed";

export function SignInScreen({ notice }: { notice: Notice | null }) {
  const t = useTranslations("auth.signIn");
  // The server refuses it when the account is of another type.
  const [accountType, setAccountType] = useState<AccountType>("PATIENT");

  return (
    <div className="mx-auto grid w-full max-w-[63.125rem] gap-2 rounded-3xl border bg-card p-3.5 shadow-card lg:grid-cols-[28.5rem_1fr]">
      <section className="relative isolate flex flex-col justify-between gap-8 overflow-hidden rounded-xl bg-primary p-6 text-primary-foreground sm:p-9 lg:min-h-[42rem]">
        <Photo
          src={doctorInClinic}
          preload
          sizes="(min-width: 1024px) 29rem, 100vw"
          className="absolute! inset-x-0 -top-[6%] bottom-0 -z-20"
        />
        {/* Dark enough for the text. On a computer it is lighter between the title and the cards, where the face is. */}
        <div className="absolute inset-0 -z-10 bg-primary-hover/85 lg:bg-transparent lg:bg-linear-to-b lg:from-primary-hover/85 lg:from-22% lg:via-primary-hover/35 lg:via-31% lg:to-primary-hover/85 lg:to-41%" />
        <div className="flex flex-col gap-2">
          <p className="text-xs font-bold tracking-wide text-mint uppercase">
            {t("eyebrow")}
          </p>
          <h1 className="text-4xl tracking-tight">{t("title")}</h1>
          <p>{t("intro")}</p>
        </div>
        <RoleCards
          look="panel"
          label={t("accountType")}
          describe={(type) => t(`about.${type}`)}
          value={accountType}
          onChange={setAccountType}
        />
        <p className="text-sm text-mint">{t("verifiedNote")}</p>
      </section>
      <section className="flex flex-col gap-5 px-3 py-6 sm:px-8 sm:py-7">
        <SignInTabs />
        <SignInMethods />
        {notice && (
          <AuthAlert tone={notice === "linkInvalid" ? "error" : "success"}>
            {t(notice)}
          </AuthAlert>
        )}
        <SignInForm accountType={accountType} />
      </section>
    </div>
  );
}

const PILL =
  "inline-flex min-h-11 items-center rounded-full px-4.5 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

function SignInTabs() {
  const t = useTranslations("auth.tabs");
  return (
    <nav
      aria-label={t("label")}
      className="flex w-fit gap-1 rounded-full bg-sand p-1"
    >
      <Link
        href={ROUTES.signIn}
        aria-current="page"
        className={cn(PILL, "bg-primary text-primary-foreground")}
      >
        {t("signIn")}
      </Link>
      <Link
        href={ROUTES.signUp}
        className={cn(PILL, "text-muted-foreground hover:text-foreground")}
      >
        {t("signUp")}
      </Link>
    </nav>
  );
}

/** Only email works for now. The others are shown as coming soon (task 2.4). */
function SignInMethods() {
  const t = useTranslations("auth");
  return (
    <ul
      aria-label={t("signIn.methods.label")}
      className="flex flex-wrap items-start gap-2"
    >
      <li
        aria-current="true"
        className={cn(PILL, "border border-primary bg-sage text-primary")}
      >
        {t("signIn.methods.email")}
      </li>
      {(["mrn", "qr"] as const).map((method) => (
        <li
          key={method}
          className={cn(PILL, "gap-2 border text-muted-foreground")}
        >
          {t(`signIn.methods.${method}`)}
          <span className="rounded-full bg-sand px-2 py-0.5 text-xs">
            {t("comingSoon")}
          </span>
        </li>
      ))}
    </ul>
  );
}
