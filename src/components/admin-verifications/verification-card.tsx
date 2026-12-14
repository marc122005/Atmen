"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { ReasonDialog } from "~/components/admin/reason-dialog";
import { AuthAlert } from "~/components/auth/auth-alert";
import { ConfirmDialog } from "~/components/family/confirm-dialog";
import { CardPlaceholder } from "~/components/settings/settings-card";
import { Avatar, AvatarFallback } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { formatDateTime } from "~/lib/format";
import { getInitials } from "~/lib/initials";
import type { Review } from "~/schemas/admin-verification";
import { useTRPC } from "~/trpc/react";

type Decision = Review["decision"];

const STATUS_LOOK = {
  PENDING: "warning",
  APPROVED: "default",
  REJECTED: "destructive",
  REVOKED: "destructive",
} as const;

/** One license next to what was typed at sign-up, and the decision about it. */
export function VerificationCard({
  requestId,
  onReviewed,
}: {
  requestId: string;
  onReviewed: (decision: Decision) => Promise<void>;
}) {
  const t = useTranslations("adminVerifications");
  const locale = useLocale();
  const isArabic = locale === "ar";
  const trpc = useTRPC();
  const [asking, setAsking] = useState<Decision | null>(null);
  const { data, isError, refetch } = useQuery(
    trpc.adminVerification.get.queryOptions({ requestId }, { staleTime: 0 }),
  );
  const getLink = useMutation(
    trpc.adminVerification.openLicense.mutationOptions({ gcTime: 0 }),
  );
  const review = useMutation(
    trpc.adminVerification.review.mutationOptions({
      onSuccess: (_data, { decision }) => onReviewed(decision),
    }),
  );
  if (!data)
    return (
      <Card className="px-5.5">
        <CardPlaceholder
          rows={6}
          isError={isError}
          onRetry={() => void refetch()}
        />
      </Card>
    );

  const inLanguage = (names: { nameAr: string; nameEn: string }) =>
    isArabic ? names.nameAr : names.nameEn;
  const { person, clinic, licenseFile, status, reviewedAt } = data;
  const name = clinic ? inLanguage(clinic) : person.name;
  const details: [string, React.ReactNode][] = [
    [t("licenseNumber"), <bdi key="license">{data.licenseNumber}</bdi>],
    ...(clinic
      ? ([
          [t("otherName"), isArabic ? clinic.nameEn : clinic.nameAr],
          [t("owner"), person.name],
          [
            t("address"),
            clinic.address &&
              `${clinic.address.addressLine}، ${inLanguage(clinic.address.area)}`,
          ],
        ] as [string, React.ReactNode][])
      : []),
    [t("email"), <bdi key="email">{person.email}</bdi>],
    [t("emailConfirmed"), t(person.emailVerified ? "yes" : "no")],
    [t("submittedAt"), formatDateTime(data.submittedAt, locale)],
  ];

  async function openLicense() {
    // Opened right away: browsers block a tab that only opens after waiting.
    const tab = window.open("about:blank", "_blank");
    try {
      const { url } = await getLink.mutateAsync({ requestId });
      if (!tab) return window.location.assign(url);
      tab.opener = null;
      tab.location.replace(url);
    } catch {
      tab?.close(); // Shown below, from `getLink.isError`.
    }
  }

  const failed = review.isError
    ? t(
        review.error.message === "ALREADY_REVIEWED"
          ? "alreadyReviewed"
          : "failed",
      )
    : null;
  const ask = (decision: Decision) => {
    review.reset();
    setAsking(decision);
  };
  return (
    <Card className="min-w-0 gap-5 px-4 sm:px-6">
      <div className="flex items-center gap-3.5">
        <Avatar className="size-13">
          <AvatarFallback aria-hidden>{getInitials(name)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <h2 className="text-2xl tracking-tight break-words">
            <bdi>{name}</bdi>
          </h2>
          <p className="text-sm text-muted-foreground">
            {clinic
              ? t("clinic")
              : data.specialties.map(inLanguage).join(" · ") || t("doctor")}
          </p>
        </div>
        <Badge variant={STATUS_LOOK[status]}>{t(`status.${status}`)}</Badge>
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        <div className="flex min-h-50 flex-col items-center justify-center gap-2 rounded-lg border bg-secondary p-4 text-center">
          <FileText aria-hidden className="size-9 text-muted-foreground" />
          <p className="max-w-full font-bold break-words">
            <bdi>{licenseFile.originalName ?? t("license")}</bdi>
          </p>
          <Button
            variant="link"
            disabled={getLink.isPending}
            onClick={() => void openLicense()}
          >
            {t("open")}
          </Button>
        </div>
        <dl className="flex flex-col divide-y">
          {details.map(([label, value]) => (
            <div
              key={label}
              className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3"
            >
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="min-w-0 font-bold break-words">{value ?? "—"}</dd>
            </div>
          ))}
        </dl>
      </div>
      {getLink.isError && <AuthAlert>{t("openFailed")}</AuthAlert>}
      {reviewedAt && (
        <p className="text-sm break-words text-muted-foreground">
          {t("reviewed", {
            name: data.reviewedByName ?? "—",
            date: formatDateTime(reviewedAt, locale),
          })}
          {data.reviewNotes && (
            <>
              {" "}
              <bdi>{data.reviewNotes}</bdi>
            </>
          )}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2.5">
        {status === "PENDING" && (
          <Button
            variant="destructive"
            size="lg"
            onClick={() => ask("REJECTED")}
          >
            {t("reject")}
          </Button>
        )}
        {status === "APPROVED" ? (
          <Button
            variant="destructive"
            size="lg"
            onClick={() => ask("REVOKED")}
          >
            {t("revoke")}
          </Button>
        ) : (
          <Button size="lg" onClick={() => ask("APPROVED")}>
            {t(clinic ? "approveClinic" : "approveDoctor")}
          </Button>
        )}
      </div>
      {asking === "APPROVED" && (
        <ConfirmDialog
          title={t("approveTitle", { name })}
          body={t("approveBody")}
          confirm={t("approve")}
          failed={failed}
          isSending={review.isPending}
          onConfirm={() => review.mutate({ requestId, decision: "APPROVED" })}
          onClose={() => setAsking(null)}
        />
      )}
      {(asking === "REJECTED" || asking === "REVOKED") && (
        <ReasonDialog
          title={t(`${asking}Title`, { name })}
          body={t(`${asking}Body`)}
          confirm={t(asking === "REJECTED" ? "reject" : "revoke")}
          failed={failed}
          isSending={review.isPending}
          onConfirm={(reason) =>
            review.mutate({ requestId, decision: asking, reason })
          }
          onClose={() => setAsking(null)}
        />
      )}
    </Card>
  );
}
