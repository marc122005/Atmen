import { cn } from "cn";
import { ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

/** The width of every section, and the space around it. */
export const CONTAINER = "mx-auto w-full max-w-[77.5rem] px-4 sm:px-6";

/** Parts of the page that links go to. */
export const SECTIONS = {
  ai: "ai",
  file: "your-file",
  why: "why",
  patients: "for-patients",
  doctors: "for-doctors",
  clinics: "for-clinics",
} as const;

export const FOCUS_RING =
  "rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
/** For links on dark backgrounds. */
export const FOCUS_RING_INVERSE =
  "rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-mint";

/** Stands in for a photo until there are licensed ones. Decorative, so it has no text. */
export function Photo({
  sizes,
  className,
}: {
  sizes: string;
  className?: string;
}) {
  return (
    <div className={cn("relative overflow-hidden bg-sage", className)}>
      <Image
        src="/placeholders/photo.svg"
        alt=""
        fill
        sizes={sizes}
        className="object-cover"
        unoptimized
      />
    </div>
  );
}

export function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-sm font-bold tracking-wide text-destructive uppercase">
      {children}
    </p>
  );
}

/** A link with an arrow that points forward in both languages. */
export function ArrowLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-primary underline-offset-4 hover:underline",
        FOCUS_RING,
        className,
      )}
    >
      {children}
      <ArrowRight aria-hidden className="size-4 rtl:-scale-x-100" />
    </Link>
  );
}

/** For the emphasized words in a heading. */
export const em = (chunks: React.ReactNode) => <em>{chunks}</em>;
/** The same on a dark background. */
export const emOnDark = (chunks: React.ReactNode) => (
  <em className="text-mint!">{chunks}</em>
);
