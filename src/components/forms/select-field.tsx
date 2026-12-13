"use client";

import { useLocale, useTranslations } from "next-intl";
import type { Control, FieldPath, FieldValues } from "react-hook-form";

import { FormField } from "~/components/forms/form-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { TEXT_DIRECTION } from "~/i18n/config";

/** A select can't have an empty choice. */
const NOTHING = "NOTHING";

/** A labelled list to choose one thing from. With `nothing`, choosing it gives null. */
export function SelectField<T extends FieldValues, Output>({
  choices,
  nothing,
  ...props
}: {
  control: Control<T, unknown, Output>;
  name: FieldPath<T>;
  label: string;
  error: string;
  choices: (readonly [value: string, label: React.ReactNode])[];
  nothing?: string;
  className?: string;
}) {
  const t = useTranslations("records.form");
  const dir = TEXT_DIRECTION[useLocale()];
  const all = nothing ? [[NOTHING, nothing] as const, ...choices] : choices;
  return (
    <FormField {...props}>
      {({ field: { onChange, value, ref, ...field }, a11y }) => (
        <Select
          {...field}
          dir={dir}
          value={typeof value === "string" ? value : nothing ? NOTHING : ""}
          onValueChange={(next) => onChange(next === NOTHING ? null : next)}
        >
          <SelectTrigger ref={ref} {...a11y}>
            <SelectValue placeholder={t("choose")} />
          </SelectTrigger>
          <SelectContent position="popper">
            {all.map(([choice, label]) => (
              <SelectItem key={choice} value={choice}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </FormField>
  );
}
