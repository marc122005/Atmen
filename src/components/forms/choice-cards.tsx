"use client";

import { useLocale } from "next-intl";

import { RadioGroup, RadioGroupItem } from "~/components/ui/radio-group";
import { TEXT_DIRECTION } from "~/i18n/config";

/** One choice out of a few, each with a short explanation. */
export function ChoiceCards<T extends string>({
  label,
  choices,
  value,
  disabled,
  onChange,
}: {
  label: string;
  choices: { value: T; title: string; detail: string }[];
  value: T;
  disabled?: boolean;
  onChange: (value: T) => void;
}) {
  return (
    <RadioGroup
      dir={TEXT_DIRECTION[useLocale()]}
      aria-label={label}
      value={value}
      disabled={disabled}
      onValueChange={(next) => onChange(next as T)}
    >
      {choices.map((choice) => (
        <label
          key={choice.value}
          className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border bg-card p-4 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring has-data-[state=checked]:border-primary has-data-[state=checked]:bg-sage"
        >
          <RadioGroupItem
            value={choice.value}
            className="order-last mt-1 border-muted-foreground focus-visible:ring-0"
          />
          <span className="flex flex-col gap-0.5">
            <span className="font-bold">{choice.title}</span>
            <span className="text-[0.8125rem] text-muted-foreground">
              {choice.detail}
            </span>
          </span>
        </label>
      ))}
    </RadioGroup>
  );
}
