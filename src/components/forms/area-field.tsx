"use client";

import { useLocale, useTranslations } from "next-intl";
import type { Control, FieldPath, FieldValues } from "react-hook-form";

import { FormField } from "~/components/forms/form-field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { TEXT_DIRECTION } from "~/i18n/config";
import type { Governorate } from "../../../generated/prisma/enums";

export type AreaChoice = { id: string; name: string; governorate: Governorate };

/** A select can't have an empty choice. */
const NOTHING = "NOTHING";

/** The neighbourhood of a clinic, in a list by governorate. */
export function AreaField<T extends FieldValues, Output>({
  areas,
  nothing,
  ...props
}: {
  control: Control<T, unknown, Output>;
  name: FieldPath<T>;
  areas: AreaChoice[];
  /** The text for no area at all, which gives null. Without it an area is required. */
  nothing?: string;
}) {
  const t = useTranslations("auth");
  const tGovernorate = useTranslations("governorates");
  const dir = TEXT_DIRECTION[useLocale()];
  const governorates = [...new Set(areas.map((area) => area.governorate))];
  return (
    <FormField
      {...props}
      label={t("fields.areaId.label")}
      error={t("fields.areaId.error")}
    >
      {({ field: { onChange, value, ref, ...field }, a11y }) => (
        <Select
          {...field}
          dir={dir}
          value={typeof value === "string" ? value : nothing ? NOTHING : ""}
          onValueChange={(next) => onChange(next === NOTHING ? null : next)}
        >
          <SelectTrigger ref={ref} {...a11y}>
            <SelectValue placeholder={t("signUp.area")} />
          </SelectTrigger>
          <SelectContent position="popper">
            {nothing && <SelectItem value={NOTHING}>{nothing}</SelectItem>}
            {governorates.map((governorate) => (
              <SelectGroup key={governorate}>
                <SelectLabel>{tGovernorate(governorate)}</SelectLabel>
                {areas
                  .filter((area) => area.governorate === governorate)
                  .map(({ id, name }) => (
                    <SelectItem key={id} value={id}>
                      {name}
                    </SelectItem>
                  ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      )}
    </FormField>
  );
}
