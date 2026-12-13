import { z } from "zod";

import { pageSchema } from "~/schemas/api";
import { typedPounds } from "~/schemas/money";

const filters = {
  name: z.string().trim().max(100),
  specialtyId: z.uuid().nullable(),
  areaId: z.uuid().nullable(),
  /** Only doctors who do video visits. The fees are then those of a video visit. */
  isVideo: z.boolean(),
};
const fee = z.int().min(0).nullable();

/** Fees are in piasters. */
export const directoryFiltersSchema = z
  .object({ ...filters, minFee: fee, maxFee: fee })
  .refine(
    ({ minFee, maxFee }) =>
      minFee === null || maxFee === null || minFee <= maxFee,
    { path: ["maxFee"] },
  );
export type DirectoryFilters = z.infer<typeof directoryFiltersSchema>;

export const directoryFormSchema = z
  .object({ ...filters, minFee: typedPounds, maxFee: typedPounds })
  .pipe(directoryFiltersSchema);
export type DirectoryForm = z.input<typeof directoryFormSchema>;

export const NO_FILTERS: DirectoryForm = {
  name: "",
  specialtyId: null,
  areaId: null,
  isVideo: false,
  minFee: "",
  maxFee: "",
};

export const searchDoctorsSchema = pageSchema.extend({
  filters: directoryFiltersSchema,
});
export type DoctorSearch = z.infer<typeof searchDoctorsSchema>;

const MAX_SLOT_DAYS = 14;
/** `from` is a date in Cairo. */
export const doctorSlotsSchema = z.object({
  doctorId: z.uuid(),
  from: z.iso.date(),
  days: z.int().min(1).max(MAX_SLOT_DAYS),
});
export type DoctorSlots = z.infer<typeof doctorSlotsSchema>;
