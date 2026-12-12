import "server-only";

import { Prisma } from "../../../generated/prisma/client";

/**
 * Deleting these only hides them: the row stays, with `deletedAt` set (DATA-05).
 * A prescription has no `deletedAt` of its own, because it is the details of a medical record.
 */
const NOT_DELETED = {
  MedicalRecord: { deletedAt: null },
  Appointment: { deletedAt: null },
  Invoice: { deletedAt: null },
  Consent: { deletedAt: null },
  Prescription: { record: { deletedAt: null } },
};

export const SOFT_DELETE_MODELS = Object.keys(NOT_DELETED);

/**
 * The lists of those models on other models, such as `patient.medicalRecords`. Prisma doesn't report
 * what an `include` loads, so the names are needed here. soft-delete.test.ts fails if one is missing.
 */
export const SOFT_DELETE_LISTS: Record<string, keyof typeof NOT_DELETED> = {
  medicalRecords: "MedicalRecord",
  medicalRecordsCreated: "MedicalRecord",
  medicalRecordsVerified: "MedicalRecord",
  supersededBy: "MedicalRecord",
  appointments: "Appointment",
  appointmentsBooked: "Appointment",
  appointmentsCancelled: "Appointment",
  invoices: "Invoice",
  invoicesCreated: "Invoice",
  consents: "Consent",
  consentsRequested: "Consent",
  consentsRevoked: "Consent",
  prescriptions: "Prescription",
};

const FILTERED_OPERATIONS = new Set([
  "findUnique",
  "findUniqueOrThrow",
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
  "update",
  "updateMany",
  "updateManyAndReturn",
]);

type Args = Record<string, unknown>;

const isObject = (value: unknown): value is Args =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Adds the filter, unless the query asks about `deletedAt` itself, e.g. to restore a row. */
function withoutDeleted(args: Args, model: keyof typeof NOT_DELETED): Args {
  const where = isObject(args.where) ? args.where : {};
  if (where.deletedAt !== undefined) return args;

  const and = where.AND === undefined ? [] : [where.AND].flat();
  return { ...args, where: { ...where, AND: [...and, NOT_DELETED[model]] } };
}

/** Filters the lists a query loads along with its result, at any depth. */
function filterLists(args: Args): Args {
  const result = { ...args };
  for (const key of ["include", "select"] as const) {
    const fields = args[key];
    if (!isObject(fields)) continue;

    result[key] = Object.fromEntries(
      Object.entries(fields).map(([name, value]) => {
        const model = Object.hasOwn(SOFT_DELETE_LISTS, name)
          ? SOFT_DELETE_LISTS[name]
          : undefined;
        if (model && value === true) return [name, withoutDeleted({}, model)];
        if (!isObject(value)) return [name, value];
        // Also covers `_count: { select: { appointments: true } }`.
        const nested = filterLists(value);
        return [name, model ? withoutDeleted(nested, model) : nested];
      }),
    );
  }
  return result;
}

export function hideDeleted(
  model: string | undefined,
  operation: string,
  args: Args,
): Args {
  const filtered = filterLists(args);
  return model &&
    Object.hasOwn(NOT_DELETED, model) &&
    FILTERED_OPERATIONS.has(operation)
    ? withoutDeleted(filtered, model as keyof typeof NOT_DELETED)
    : filtered;
}

/** `delete` and `deleteMany` that set `deletedAt`. They keep Prisma's own types and work in transactions. */
const hideInsteadOfDelete = {
  delete<T, A>(
    this: T,
    args: Prisma.Exact<A, Prisma.Args<T, "delete">>,
  ): Prisma.PrismaPromise<Prisma.Result<T, A, "delete">> {
    const model = Prisma.getExtensionContext(this) as unknown as Updatable;
    return model.update({
      ...(args as Args),
      data: { deletedAt: new Date() },
    }) as Prisma.PrismaPromise<Prisma.Result<T, A, "delete">>;
  },
  deleteMany<T, A>(
    this: T,
    args?: Prisma.Exact<A, Prisma.Args<T, "deleteMany">>,
  ): Prisma.PrismaPromise<Prisma.BatchPayload> {
    const model = Prisma.getExtensionContext(this) as unknown as Updatable;
    return model.updateMany({
      ...(args as Args | undefined),
      data: { deletedAt: new Date() },
    }) as Prisma.PrismaPromise<Prisma.BatchPayload>;
  },
};

type Updatable = Record<
  "update" | "updateMany",
  (args: Args) => Prisma.PrismaPromise<unknown>
>;

/**
 * Hides deleted rows from every normal query, and makes deleting only hide (DATA-05).
 *
 * Not covered, because Prisma gives an extension no way to do it:
 * - Raw SQL: add `deleted_at IS NULL` yourself.
 * - Conditions on a list, such as `where: { appointments: { some: {} } }`: add `deletedAt: null`.
 * - One row loaded through another, such as `labReport.record`: start from the record instead.
 * Prescriptions are deleted through their medical record: `db.medicalRecord.delete`.
 */
export const softDelete = Prisma.defineExtension({
  name: "soft-delete",
  model: {
    medicalRecord: hideInsteadOfDelete,
    appointment: hideInsteadOfDelete,
    invoice: hideInsteadOfDelete,
    consent: hideInsteadOfDelete,
  },
  query: {
    $allModels: {
      $allOperations: ({ model, operation, args, query }) =>
        query(hideDeleted(model, operation, args as Args) as typeof args),
    },
  },
});
