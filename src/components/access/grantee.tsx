import { useLocale, useTranslations } from "next-intl";

import { Avatar, AvatarFallback } from "~/components/ui/avatar";
import type { RouterOutputs } from "~/trpc/react";

type Grantee = Pick<
  RouterOutputs["consent"]["list"]["active"][number],
  "doctor" | "clinic"
>;

/** "Dr. Tarek Mansour", or the name of the clinic. */
export function useGranteeName() {
  const t = useTranslations();
  const locale = useLocale();
  return ({ doctor, clinic }: Grantee) => {
    if (doctor) return t("records.doctor", { name: doctor.name });
    if (clinic) return locale === "ar" ? clinic.nameAr : clinic.nameEn;
    return t("access.log.aDoctor");
  };
}

export function GranteeAvatar({
  consent: { doctor, clinic },
}: {
  consent: Grantee;
}) {
  const locale = useLocale();
  const name =
    doctor?.name ?? (locale === "ar" ? clinic?.nameAr : clinic?.nameEn) ?? "";
  return (
    <Avatar className="size-11">
      <AvatarFallback aria-hidden>
        {name.charAt(0).toUpperCase()}
      </AvatarFallback>
    </Avatar>
  );
}
