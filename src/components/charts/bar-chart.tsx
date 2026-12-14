import { cn } from "cn";

type Bar = {
  id: string;
  name: string;
  /** How high. Below zero there is no bar. */
  value: number;
  /** Over the bar. */
  text: string;
  /** The one that stands out, such as today. */
  isCurrent: boolean;
};

/** A few bars next to each other. The numbers are there as text, so the bars are only looks. */
export function BarChart({ bars }: { bars: Bar[] }) {
  const most = Math.max(1, ...bars.map(({ value }) => value));
  return (
    <ul className="flex items-end gap-2 sm:gap-4">
      {bars.map(({ id, name, value, text, isCurrent }) => (
        <li
          key={id}
          aria-current={isCurrent ? "date" : undefined}
          className="flex min-w-0 flex-1 flex-col-reverse items-center gap-2 text-xs text-muted-foreground"
        >
          <span className={cn(isCurrent && "font-bold text-primary")}>
            {name}
          </span>
          <span
            aria-hidden
            className="flex h-32 w-full flex-col items-center justify-end gap-1.5"
          >
            <span className="whitespace-nowrap">{text}</span>
            <span
              className={cn(
                "min-h-1 w-full max-w-9 shrink-0 rounded-t-md bg-mint",
                isCurrent && "bg-primary",
              )}
              // The number above needs the rest.
              style={{ height: `${(Math.max(0, value) / most) * 80}%` }}
            />
          </span>
          <span className="sr-only">{text}</span>
        </li>
      ))}
    </ul>
  );
}
