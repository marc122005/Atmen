import { cn } from "cn";

import { Card } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";

/** One number, in a `dl`. `value` is undefined while loading, and null when that failed. */
export function Tile({
  name,
  value,
  detail,
  isUrgent = false,
}: {
  name: string;
  value: number | string | null | undefined;
  detail: string | null;
  isUrgent?: boolean;
}) {
  return (
    <Card className="gap-1 px-5 py-4.5">
      <dt className="text-[0.8125rem] text-muted-foreground">{name}</dt>
      {value === undefined ? (
        <dd>
          <Skeleton className="h-14" />
        </dd>
      ) : (
        <>
          <dd
            className={cn(
              "text-3xl font-bold tracking-tight break-words text-primary",
              isUrgent && "text-terracotta",
            )}
          >
            {value ?? "—"}
          </dd>
          <dd className="min-h-5 text-[0.8125rem] text-muted-foreground">
            {value !== null && detail}
          </dd>
        </>
      )}
    </Card>
  );
}
