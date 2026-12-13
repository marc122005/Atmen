import { cn } from "cn";
import { useTranslations } from "next-intl";

import {
  type Family,
  useRelationshipName,
} from "~/components/family/use-family";
import { Card } from "~/components/ui/card";
import { getInitials } from "~/lib/initials";
import { getAge } from "~/lib/time";
import type { FamilyRelationship } from "../../../generated/prisma/enums";

/** From the oldest to the youngest. The patient is in the middle one. */
const GENERATIONS: FamilyRelationship[][] = [
  ["GRANDPARENT"],
  ["PARENT"],
  ["SPOUSE", "SIBLING"],
  ["CHILD"],
  ["GRANDCHILD"],
];
const OWN_GENERATION = 2;

type Person = {
  key: string;
  name: string;
  detail: string;
  isPatient?: boolean;
};

/** Who is who, one row for each generation. "Other" relatives have no place in it. */
export function FamilyTree({ family: { own, members } }: { family: Family }) {
  const t = useTranslations("family");
  const tCard = useTranslations("emergencyCard.bloodTypes");
  const getRelationship = useRelationshipName();
  const now = new Date();
  const getAgeText = (dateOfBirth: Date) =>
    t("age", { age: getAge(dateOfBirth, now) });

  const patient: Person = {
    key: "own",
    name: t("you", { name: own.name }),
    // Otherwise Arabic shows the blood type as "+O".
    detail: [
      getAgeText(own.dateOfBirth),
      own.bloodType && `⁦${tCard(own.bloodType)}⁩`,
    ]
      .filter(Boolean)
      .join(" · "),
    isPatient: true,
  };
  const rows = GENERATIONS.map((relationships, index) => [
    ...(index === OWN_GENERATION ? [patient] : []),
    ...members
      .filter(({ relationship }) => relationships.includes(relationship))
      .map(({ patientId, name, relationship, sex, dateOfBirth }): Person => ({
        key: patientId,
        name,
        detail: [
          getRelationship(relationship, sex),
          dateOfBirth && getAgeText(dateOfBirth),
        ]
          .filter(Boolean)
          .join(" · "),
      })),
  ]).filter((row) => row.length > 0);

  return (
    <Card role="region" aria-label={t("tree.title")} className="gap-2 px-5.5">
      <ol className="flex flex-col items-center">
        {rows.map((row, index) => (
          <li key={index} className="flex w-full flex-col items-center">
            {index > 0 && (
              <span aria-hidden className="my-2 h-5.5 w-0.5 bg-border" />
            )}
            <ul className="flex flex-wrap justify-center gap-x-6 gap-y-4">
              {row.map(({ key, name, detail, isPatient }) => (
                <li
                  key={key}
                  className="flex w-32 flex-col items-center gap-1 text-center"
                >
                  <span
                    aria-hidden
                    className={cn(
                      "grid size-14 place-items-center rounded-full font-bold",
                      isPatient
                        ? "bg-primary text-primary-foreground"
                        : "bg-sage text-primary",
                    )}
                  >
                    {getInitials(name)}
                  </span>
                  <span className="max-w-full text-sm font-bold break-words">
                    {name}
                  </span>
                  <span className="max-w-full text-xs break-words text-muted-foreground">
                    {detail}
                  </span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {members.length === 0 && (
        <p className="pt-2 text-center text-sm text-muted-foreground">
          {t("tree.empty")}
        </p>
      )}
    </Card>
  );
}
