import "server-only";

import { accountRouter } from "~/server/api/routers/account";
import { visitRouter } from "~/server/api/routers/visit";
import { adminAuditRouter } from "~/server/api/routers/admin-audit";
import { adminClinicRouter } from "~/server/api/routers/admin-clinic";
import { adminPlatformRouter } from "~/server/api/routers/admin-platform";
import { adminUserRouter } from "~/server/api/routers/admin-user";
import { adminVerificationRouter } from "~/server/api/routers/admin-verification";
import { bookingRouter } from "~/server/api/routers/booking";
import { breakGlassRouter } from "~/server/api/routers/break-glass";
import { clinicRouter } from "~/server/api/routers/clinic";
import { clinicCalendarRouter } from "~/server/api/routers/clinic-calendar";
import {
  clinicLinkRouter,
  clinicPatientRouter,
} from "~/server/api/routers/clinic-patient";
import { clinicFinanceRouter } from "~/server/api/routers/clinic-finance";
import { clinicInvoiceRouter } from "~/server/api/routers/clinic-invoice";
import { clinicOverviewRouter } from "~/server/api/routers/clinic-overview";
import { clinicTaskRouter } from "~/server/api/routers/clinic-task";
import { clinicTeamRouter } from "~/server/api/routers/clinic-team";
import { consentRouter } from "~/server/api/routers/consent";
import { directoryRouter } from "~/server/api/routers/directory";
import { doctorPatientRouter } from "~/server/api/routers/doctor-patient";
import { doctorRouter } from "~/server/api/routers/doctor";
import { emergencyCardRouter } from "~/server/api/routers/emergency-card";
import { familyRouter } from "~/server/api/routers/family";
import { fileRouter } from "~/server/api/routers/file";
import { medicalRecordRouter } from "~/server/api/routers/medical-record";
import { notificationRouter } from "~/server/api/routers/notification";
import { patientRouter } from "~/server/api/routers/patient";
import { createCallerFactory, createTRPCRouter } from "~/server/api/trpc";

/** Primary tRPC router. Register every router from src/server/api/routers here. */

export const appRouter = createTRPCRouter({
  adminAudit: adminAuditRouter,
  adminClinic: adminClinicRouter,
  adminPlatform: adminPlatformRouter,
  adminUser: adminUserRouter,
  adminVerification: adminVerificationRouter,
  account: accountRouter,
  booking: bookingRouter,
  visit: visitRouter,
  breakGlass: breakGlassRouter,
  clinic: clinicRouter,
  clinicCalendar: clinicCalendarRouter,
  clinicLink: clinicLinkRouter,
  clinicFinance: clinicFinanceRouter,
  clinicInvoice: clinicInvoiceRouter,
  clinicOverview: clinicOverviewRouter,
  clinicPatient: clinicPatientRouter,
  clinicTask: clinicTaskRouter,
  clinicTeam: clinicTeamRouter,
  consent: consentRouter,
  directory: directoryRouter,
  doctor: doctorRouter,
  doctorPatient: doctorPatientRouter,
  emergencyCard: emergencyCardRouter,
  family: familyRouter,
  file: fileRouter,
  medicalRecord: medicalRecordRouter,
  notification: notificationRouter,
  patient: patientRouter,
});

export type AppRouter = typeof appRouter;

/** Server-side caller for the tRPC API. */
export const createCaller = createCallerFactory(appRouter);
