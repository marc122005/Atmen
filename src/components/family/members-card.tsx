"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import {
  type FamilyMember,
  useRelationshipName,
  useScopeNames,
} from "~/components/family/use-family";
import { SettingsCard } from "~/components/settings/settings-card";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { getInitials } from "~/lib/initials";
import { PORTALS } from "~/lib/portals";

/** Who is in the family, and what each side can see. */
export function MembersCard({
  members,
  onChangeAccess,
}: {
  members: FamilyMember[];
  onChangeAccess: (member: FamilyMember) => void;
}) {
  const t = useTranslations("family.members");
  return (
    <SettingsCard title={t("title")}>
      {members.length ? (
        <ul className="flex flex-col gap-4 divide-y *:not-last:pb-4">
          {members.map((member) => (
            <MemberRow
              key={member.patientId}
              member={member}
              onChangeAccess={() => onChangeAccess(member)}
            />
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">{t("empty")}</p>
      )}
    </SettingsCard>
  );
}

function MemberRow({
  member: { patientId, name, sex, relationship, isDependent, ...member },
  onChangeAccess,
}: {
  member: FamilyMember;
  onChangeAccess: () => void;
}) {
  const t = useTranslations("family.members");
  const getRelationship = useRelationshipName();
  const getScopes = useScopeNames();
  const { ownFile, theirFile } = member;
  const canOpen = theirFile.access !== "NONE";

  const getDetails = () => {
    if (isDependent) return [t("manages")];
    const what = getScopes(ownFile.scopes);
    const own =
      ownFile.access === "NONE"
        ? t("linked")
        : !what
          ? t("theyCard")
          : t(ownFile.access === "MANAGE" ? "theyManage" : "theySee", { what });
    const theirs = getScopes(theirFile.scopes);
    return canOpen
      ? [own, theirs ? t("youSee", { what: theirs }) : t("youCard")]
      : [own];
  };

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span
        aria-hidden
        className="grid size-10 shrink-0 place-items-center rounded-full bg-sage text-sm font-bold text-primary"
      >
        {getInitials(name)}
      </span>
      <div className="min-w-0 flex-1 basis-48">
        <p className="text-[0.9375rem] font-bold break-words">
          <bdi>{name}</bdi>{" "}
          <span className="font-normal text-muted-foreground">
            · {getRelationship(relationship, sex)}
          </span>
        </p>
        {getDetails().map((detail) => (
          <p
            key={detail}
            className="text-[0.8125rem] break-words text-muted-foreground"
          >
            {detail}
          </p>
        ))}
      </div>
      {isDependent ? (
        <Badge>{t("guardian")}</Badge>
      ) : ownFile.access === "NONE" ? (
        <Badge variant="secondary">{t("linkedBadge")}</Badge>
      ) : (
        <Badge variant="warning">{t("caregiver")}</Badge>
      )}
      <div className="flex flex-wrap gap-2">
        {canOpen && (
          <Button asChild variant="outline" size="sm">
            <Link
              href={`${PORTALS.patient.family}/${patientId}`}
              aria-label={t("openFileOne", { name })}
            >
              {t("openFile")}
            </Link>
          </Button>
        )}
        {!isDependent && (
          <Button
            variant="secondary"
            size="sm"
            aria-label={t("changeOne", { name })}
            onClick={onChangeAccess}
          >
            {t("change")}
          </Button>
        )}
      </div>
    </li>
  );
}
