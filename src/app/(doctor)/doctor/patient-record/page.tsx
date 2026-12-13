import { getTranslations } from "next-intl/server";

import { FileMessage } from "~/components/patients/patient-file";
import { requirePortal } from "~/server/lib/portal-access";

/** From the sidebar, without a patient. */
export default async function DoctorPatientRecordPage() {
  await requirePortal("doctor");
  const t = await getTranslations("patientFile.choose");
  return <FileMessage title={t("title")} body={t("body")} />;
}
