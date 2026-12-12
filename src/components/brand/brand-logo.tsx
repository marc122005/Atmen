import { cn } from "cn";
import Image from "next/image";

type BrandLogoProps = {
  /** `inverse` is for dark surfaces: the admin sidebar and the landing footer. */
  tone?: "default" | "inverse";
  className?: string;
};

const ICON_SIZE_PX = 38;

/** Official lockup: icon + "Atmen | أطمن". Same order in both languages (UI-16). */
export function BrandLogo({ tone = "default", className }: BrandLogoProps) {
  const isInverse = tone === "inverse";

  return (
    <span
      dir="ltr"
      className={cn("inline-flex items-center gap-2.5", className)}
    >
      {/* Decorative: the name is written next to it. */}
      <Image
        src="/brand/atmen-icon.svg"
        alt=""
        width={ICON_SIZE_PX}
        height={ICON_SIZE_PX}
        unoptimized
      />
      <span
        className={cn(
          "text-base font-bold whitespace-nowrap",
          isInverse ? "text-white" : "text-foreground",
        )}
      >
        Atmen{" "}
        <span
          className={
            isInverse ? "text-admin-foreground" : "text-muted-foreground"
          }
        >
          | <span lang="ar">أطمن</span>
        </span>
      </span>
    </span>
  );
}
