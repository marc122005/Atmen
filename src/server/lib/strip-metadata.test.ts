import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { stripMetadata } from "./strip-metadata";

const SECRET = "Samsung test phone";

/** A picture with the details a phone adds. */
const createPhoto = () =>
  sharp({
    create: { width: 40, height: 20, channels: 3, background: "teal" },
  }).withExif({
    IFD0: { Make: SECRET },
    IFD3: { GPSLatitudeRef: "N", GPSLatitude: "30/1 2/1 0/1" },
  });

const getPixels = (file: Buffer) => sharp(file).raw().toBuffer();

const photos = {
  "image/jpeg": () => createPhoto().jpeg().toBuffer(),
  "image/png": () => createPhoto().png().toBuffer(),
  "image/webp": () => createPhoto().webp().toBuffer(),
} as const;
const types = ["image/jpeg", "image/png", "image/webp"] as const;

describe("stripMetadata (FILE-07)", () => {
  it.each(types)(
    "removes hidden details from %s, and nothing else",
    async (type) => {
      const photo = await photos[type]();
      expect(photo.includes(SECRET)).toBe(true);

      const clean = stripMetadata(photo, type)!;
      expect(clean.includes(SECRET)).toBe(false);
      expect((await sharp(clean).metadata()).exif).toBeUndefined();
      // Exactly the same picture, not compressed again.
      expect(await getPixels(clean)).toEqual(await getPixels(photo));
      expect(stripMetadata(clean, type)).toEqual(clean);
    },
  );

  it("keeps a photo the right way up", async () => {
    const photo = await createPhoto()
      .withMetadata({ orientation: 6 })
      .withExifMerge({ IFD0: { Make: SECRET } })
      .jpeg()
      .toBuffer();
    expect(photo.includes(SECRET)).toBe(true);
    const clean = stripMetadata(photo, "image/jpeg")!;
    expect(clean.includes(SECRET)).toBe(false);
    expect((await sharp(clean).metadata()).orientation).toBe(6);
  });

  it("keeps progressive pictures and color profiles", async () => {
    const photo = await createPhoto()
      .withIccProfile("p3")
      .jpeg({ progressive: true })
      .toBuffer();
    const clean = stripMetadata(photo, "image/jpeg")!;
    expect((await sharp(clean).metadata()).icc).toBeDefined();
    expect(await getPixels(clean)).toEqual(await getPixels(photo));
  });

  it.each(["image/jpeg", "image/png"] as const)(
    "drops what is hidden after the end of %s",
    async (type) => {
      const photo = await photos[type]();
      const clean = stripMetadata(
        Buffer.concat([photo, Buffer.from(SECRET)]),
        type,
      )!;
      expect(clean.includes(SECRET)).toBe(false);
    },
  );

  it.each(types)("refuses a damaged %s", async (type) => {
    const photo = await photos[type]();
    for (const length of [4, 14, 60, photo.length - 3])
      expect(stripMetadata(photo.subarray(0, length), type)).toBeNull();
  });

  it("leaves a PDF as it is", () => {
    const pdf = Buffer.from("%PDF-1.4");
    expect(stripMetadata(pdf, "application/pdf")).toBe(pdf);
  });
});
