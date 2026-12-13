import { z } from "zod";

const MB = 1024 * 1024;

const DOCUMENT = {
  maxBytes: 10 * MB,
  mimeTypes: ["application/pdf", "image/jpeg", "image/png"],
} as const;

const PICTURE = {
  bucket: "avatars",
  maxBytes: 2 * MB,
  mimeTypes: ["image/jpeg", "image/png", "image/webp"],
} as const;

/** What can be uploaded, where it is kept and its limits (FILE-04). The buckets have the same limits. */
export const FILE_KINDS = {
  LAB_REPORT: { bucket: "records", ...DOCUMENT },
  IMAGING: { bucket: "records", ...DOCUMENT },
  PRESCRIPTION: { bucket: "records", ...DOCUMENT },
  MEDICAL_DOCUMENT: { bucket: "records", ...DOCUMENT },
  LICENSE: { bucket: "licenses", ...DOCUMENT },
  AVATAR: PICTURE,
  CLINIC_LOGO: PICTURE,
} as const;
export type FileKind = keyof typeof FILE_KINDS;
export type MimeType = (typeof FILE_KINDS)[FileKind]["mimeTypes"][number];

export const isAllowedType = (
  kind: FileKind,
  mimeType: string | undefined,
): mimeType is MimeType =>
  (FILE_KINDS[kind].mimeTypes as readonly string[]).includes(mimeType ?? "");

export const isAllowedSize = (kind: FileKind, size: number) =>
  size > 0 && size <= FILE_KINDS[kind].maxBytes;

const fileKindSchema = z.enum(Object.keys(FILE_KINDS) as [FileKind]);

export const uploadSchema = z
  .object({
    kind: fileKindSchema,
    mimeType: z.string().max(100),
    size: z.int(),
  })
  .refine(({ kind, mimeType }) => isAllowedType(kind, mimeType))
  .refine(({ kind, size }) => isAllowedSize(kind, size));
/** For the sign-up form, where nothing but a license can be uploaded. */
export const licenseUploadSchema = uploadSchema.refine(
  ({ kind }) => kind === "LICENSE",
);
export type Upload = z.infer<typeof uploadSchema>;

const MAX_NAME_LENGTH = 255;

/** Encrypted by the server, so it can be given to a browser and trusted when it comes back. */
export const ticketSchema = z.string().min(1).max(3000);

export const confirmUploadSchema = z.object({
  ticket: ticketSchema,
  /** Only to show it again. Never part of a path or a link, because it can hold someone's name. */
  name: z
    .string()
    .trim()
    .min(1)
    .transform((name) => name.slice(-MAX_NAME_LENGTH)),
});
export type UploadConfirmation = z.infer<typeof confirmUploadSchema>;

export const fileIdSchema = z.object({ fileId: z.uuid() });
