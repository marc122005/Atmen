import { notFound } from "next/navigation";

import { PatientFile } from "~/components/patients/patient-file";
import { patientFileSchema } from "~/schemas/doctor-patient";
import { requirePortal } from "~/server/lib/portal-access";

export default async function DoctorPatientFilePage({
  params,
}: {
  params: Promise<{ patientId: string }>;
}) {
  await requirePortal("doctor");
  const { success, data } = patientFileSchema.safeParse(await params);
  if (!success) notFound();
  return <PatientFile patientId={data.patientId} />;
}
