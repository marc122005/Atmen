"use client";

import { useTranslations } from "next-intl";
import type { Control } from "react-hook-form";

import { FormField } from "~/components/forms/form-field";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "~/components/ui/input-otp";
import { toWesternDigits } from "~/lib/digits";
import { CODE_LENGTH } from "~/schemas/auth";

/** Six boxes for a code. Arabic digits and spaces are cleaned while typing. */
export function CodeField({ control }: { control: Control<{ code: string }> }) {
  const t = useTranslations("auth.fields.code");

  return (
    <FormField
      control={control}
      name="code"
      label={<span className="sr-only">{t("label")}</span>}
      error={t("error")}
      className="items-center"
    >
      {({ field: { onChange, ...field }, a11y }) => (
        <div dir="ltr">
          <InputOTP
            {...field}
            {...a11y}
            maxLength={CODE_LENGTH}
            onChange={(value) =>
              onChange(toWesternDigits(value).replace(/\D/g, ""))
            }
            pasteTransformer={(text) =>
              toWesternDigits(text).replace(/\D/g, "")
            }
            autoComplete="one-time-code"
            autoFocus
          >
            <InputOTPGroup>
              {Array.from({ length: CODE_LENGTH }, (_, index) => (
                <InputOTPSlot
                  key={index}
                  index={index}
                  aria-invalid={a11y["aria-invalid"]}
                />
              ))}
            </InputOTPGroup>
          </InputOTP>
        </div>
      )}
    </FormField>
  );
}
