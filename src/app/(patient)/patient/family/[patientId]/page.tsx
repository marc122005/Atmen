import { notFound } from "next/navigation";

import { FamilyFile } from "~/components/family/family-file";
import { familyMemberSchema } from "~/schemas/family";
import { requirePortal } from "~/server/lib/portal-access";

export default async function PatientFamilyFilePage({
  params,
}: {
  params: Promise<{ patientId: string }>;
}) {
  await requirePortal("patient");
  const { success, data } = familyMemberSchema.safeParse(await params);
  if (!success) notFound();
  return <FamilyFile patientId={data.patientId} />;
}
