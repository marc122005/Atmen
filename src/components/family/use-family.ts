import { useFormatter, useTranslations } from "next-intl";

import { getRelationshipKey } from "~/lib/family";
import type { RouterOutputs } from "~/trpc/react";
import type {
  FamilyRelationship,
  RecordScope,
  Sex,
} from "../../../generated/prisma/enums";

export type Family = RouterOutputs["family"]["get"];
export type FamilyMember = Family["members"][number];

/** "Son", "Daughter", or "Child" when it isn't known. */
export function useRelationshipName() {
  const t = useTranslations("family.relationships");
  return (relationship: FamilyRelationship, sex?: Sex | null) =>
    t(getRelationshipKey(relationship, sex));
}

/** "Labs, Scans, and Medicines" */
export function useScopeNames() {
  const t = useTranslations("access.scopes");
  const format = useFormatter();
  return (scopes: RecordScope[]) =>
    format.list(scopes.map((scope) => t(scope)));
}
