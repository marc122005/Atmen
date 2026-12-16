import { cn } from "cn";
import Image, { type StaticImageData } from "next/image";

/** Fills its box, so the edges can be cut off. Decorative, so it has no text. */
export function Photo({
  src,
  sizes,
  preload,
  focus,
  className,
}: {
  src: StaticImageData;
  sizes: string;
  /** For what shows before scrolling. */
  preload?: boolean;
  /** An object-position class, for when the middle of the photo would cut someone off. */
  focus?: string;
  className?: string;
}) {
  return (
    <div className={cn("relative overflow-hidden bg-sage", className)}>
      <Image
        src={src}
        alt=""
        fill
        sizes={sizes}
        preload={preload}
        placeholder="blur"
        className={cn("object-cover", focus)}
      />
    </div>
  );
}
