import "server-only";

import { db } from "~/server/db";

/** Every query on these is limited to one clinic (AUTHZ-06). */
export const CLINIC_MODELS = new Set([
  "Clinic",
  "ClinicBranch",
  "Room",
  "ClinicMember",
  "ClinicInvitation",
  "ClinicPatient",
  "ClinicSubscription",
  "ClinicTask",
  "ClinicService",
  "VerificationRequest",
  "AvailabilityRule",
  "AvailabilityException",
  "Appointment",
  "Invoice",
  "InvoiceItem",
  "Payment",
  "Refund",
  "Expense",
]);

/**
 * These have a `clinicId`, but belong to a patient or a user. Being in the clinic is not enough to see
 * them, so clinicDb refuses them: they need `assertConsent`, or the user's own id (AUTHZ-07).
 */
export const PERSONAL_MODELS = new Set([
  "MedicalRecord",
  "File",
  "AiConversation",
  "AuditLog",
]);

/** What may be loaded along with a clinic row, such as the name of an appointment's doctor. */
const LOADED_WITH_CLINIC_MODELS = new Set([
  "User",
  "Patient",
  "Doctor",
  "DoctorSpecialty",
  "Specialty",
  "Area",
  "SubscriptionPlan",
  "VideoSession",
]);

const CREATE_OPERATIONS = new Set([
  "create",
  "createMany",
  "createManyAndReturn",
]);
const WRITTEN_VALUES = new Set(["data", "create", "update"]);
const NESTED_WRITES = new Set(["create", "createMany"]);

type Args = Record<string, unknown>;

const isObject = (value: unknown): value is Args =>
  typeof value === "object" && value !== null && !Array.isArray(value);

type Field = { name: string; kind: string; type: string };

/**
 * The model each relation leads to. Prisma has no public way to read this at runtime.
 * If an update removes it, everything here fails at once, and nothing is let through.
 */
const { models } = (
  db as unknown as {
    _runtimeDataModel: { models: Record<string, { fields: Field[] }> };
  }
)._runtimeDataModel;
const FIELDS = new Map(
  Object.entries(models).map(([model, { fields }]) => [
    model,
    new Map(fields.map((field) => [field.name, field])),
  ]),
);

function refuse(model: string, reason: string): never {
  throw new Error(`clinicDb refused a query on ${model}: ${reason}`);
}

const getClinicKey = (model: string) =>
  model === "Clinic" ? "id" : "clinicId";

/**
 * Follows every relation in a query, in `select` as well as `where`, `orderBy` and `data`.
 *
 * Two clinic tables are always linked by the clinic's id too, so going from one to another stays in the
 * clinic. Going through a person doesn't: `patient.appointments` are their appointments everywhere.
 */
function checkRelations(
  value: unknown,
  model: string,
  clinicId: string,
  isWritten: boolean,
): void {
  if (Array.isArray(value)) {
    for (const item of value) checkRelations(item, model, clinicId, isWritten);
    return;
  }
  if (!isObject(value)) return;

  for (const [key, child] of Object.entries(value)) {
    if (child === undefined || child === false) continue;
    if (isWritten && key === getClinicKey(model) && child !== clinicId)
      refuse(model, "it writes to another clinic");

    const field = FIELDS.get(model)?.get(key);
    if (!field) checkRelations(child, model, clinicId, isWritten);
    if (field?.kind !== "object") continue;

    const target = field.type;
    const isInClinic = CLINIC_MODELS.has(model) && CLINIC_MODELS.has(target);
    if (!isInClinic && !LOADED_WITH_CLINIC_MODELS.has(target))
      refuse(model, `"${key}" may hold data from outside the clinic`);
    // `connect` would move another clinic's row here, or this row there. The database checks plain ids.
    if (
      isWritten &&
      (!isInClinic ||
        target === "Clinic" ||
        !isObject(child) ||
        Object.keys(child).some((write) => !NESTED_WRITES.has(write)))
    )
      refuse(model, `set the id itself instead of writing through "${key}"`);
    checkRelations(child, target, clinicId, isWritten);
  }
}

const addClinicId = (data: unknown, clinicId: string): unknown =>
  Array.isArray(data)
    ? data.map((row) => addClinicId(row, clinicId))
    : { ...(data as Args), clinicId };

/** Limits one query to a clinic, or throws when that isn't possible. */
export function limitToClinic(
  clinicId: string,
  model: string,
  operation: string,
  args: Args = {},
): Args {
  // So that writeAudit works inside a transaction. Reading the log is still refused.
  if (model === "AuditLog" && operation === "create") return args;
  if (!CLINIC_MODELS.has(model)) refuse(model, "it is not a clinic table");
  const isCreate = CREATE_OPERATIONS.has(operation);
  if (
    model === "Clinic" &&
    (isCreate || operation === "upsert" || operation.startsWith("delete"))
  )
    refuse(model, "clinics are not created or deleted here");

  for (const [key, value] of Object.entries(args))
    checkRelations(value, model, clinicId, WRITTEN_VALUES.has(key));

  if (isCreate) return { ...args, data: addClinicId(args.data, clinicId) };

  const where = isObject(args.where) ? args.where : {};
  const and = where.AND === undefined ? [] : [where.AND].flat();
  return {
    ...args,
    where: { ...where, AND: [...and, { [getClinicKey(model)]: clinicId }] },
    ...(operation === "upsert" && {
      create: addClinicId(args.create, clinicId),
    }),
  };
}

/**
 * A database client that only sees and changes one clinic's rows (AUTHZ-06).
 * Not covered: raw SQL. Add `clinic_id = ...` to it yourself.
 */
export const createClinicDb = (clinicId: string) =>
  db.$extends({
    name: "clinic",
    query: {
      $allModels: {
        $allOperations: ({ model, operation, args, query }) =>
          query(
            limitToClinic(
              clinicId,
              model,
              operation,
              args as Args,
            ) as typeof args,
          ),
      },
    },
  });
