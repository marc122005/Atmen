/** The pages of each portal, in the order of its sidebar. The first one is its home. */
export const PORTALS = {
  patient: {
    home: "/patient",
    medicalHistory: "/patient/medical-history",
    aiAssistant: "/patient/ai-assistant",
    book: "/patient/book",
    calendar: "/patient/calendar",
    labAnalyzer: "/patient/lab-analyzer",
    access: "/patient/access",
    emergencyCard: "/patient/emergency-card",
    family: "/patient/family",
    settings: "/patient/settings",
  },
  doctor: {
    home: "/doctor",
    schedule: "/doctor/schedule",
    requests: "/doctor/requests",
    patients: "/doctor/patients",
    patientRecord: "/doctor/patient-record",
    aiAssistant: "/doctor/ai-assistant",
    video: "/doctor/video",
    settings: "/doctor/settings",
  },
  clinic: {
    home: "/clinic",
    calendar: "/clinic/calendar",
    doctors: "/clinic/doctors",
    patients: "/clinic/patients",
    finance: "/clinic/finance",
    aiAssistant: "/clinic/ai-assistant",
    tasks: "/clinic/tasks",
    settings: "/clinic/settings",
  },
  admin: {
    home: "/admin",
    verifications: "/admin/verifications",
    users: "/admin/users",
    clinics: "/admin/clinics",
    aiSafety: "/admin/ai-safety",
    security: "/admin/security",
    settings: "/admin/settings",
  },
} as const;

export type Portal = keyof typeof PORTALS;
export type PortalPage<P extends Portal = Portal> = P extends Portal
  ? keyof (typeof PORTALS)[P]
  : never;
