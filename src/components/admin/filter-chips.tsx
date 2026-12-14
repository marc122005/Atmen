"use client";

import { Button } from "~/components/ui/button";

/** One choice out of a few, as buttons. */
export function FilterChips<Value extends string>({
  label,
  value,
  choices,
  onChange,
}: {
  /** What is being chosen. Only read out loud. */
  label: string;
  value: Value;
  choices: readonly (readonly [Value, string])[];
  onChange: (value: Value) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {choices.map(([choice, name]) => (
        <Button
          key={choice}
          variant="outline"
          aria-pressed={choice === value}
          onClick={() => onChange(choice)}
          className="aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:text-primary"
        >
          {name}
        </Button>
      ))}
    </div>
  );
}
