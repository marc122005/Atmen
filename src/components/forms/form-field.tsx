"use client";

import { cn } from "cn";
import { useLocale } from "next-intl";
import type * as React from "react";
import { useId } from "react";
import {
  type Control,
  Controller,
  type ControllerRenderProps,
  type FieldPath,
  type FieldValues,
} from "react-hook-form";

import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { TEXT_DIRECTION } from "~/i18n/config";

type FormFieldProps<T extends FieldValues, Output> = {
  control: Control<T, unknown, Output>;
  name: FieldPath<T>;
  label: React.ReactNode;
  /** Shown under the field when its value is not valid. */
  error: string;
  /** At the end of the label's line, such as a link. */
  action?: React.ReactNode;
  className?: string;
};

type ControlProps<T extends FieldValues> = {
  field: ControllerRenderProps<T, FieldPath<T>>;
  /** For the input: connects it to its label and error. */
  a11y: {
    id: string;
    "aria-invalid": boolean;
    "aria-describedby": string | undefined;
  };
};

/** A label, an input and its error (UI-11). */
export function FormField<T extends FieldValues, Output>({
  control,
  name,
  label,
  error,
  action,
  className,
  children,
}: FormFieldProps<T, Output> & {
  children: (props: ControlProps<T>) => React.ReactNode;
}) {
  const id = useId();
  const errorId = `${id}-error`;

  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState: { invalid } }) => (
        <div className={cn("flex flex-col gap-2", className)}>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor={id}>{label}</Label>
            {action}
          </div>
          {children({
            field,
            a11y: {
              id,
              "aria-invalid": invalid,
              "aria-describedby": invalid ? errorId : undefined,
            },
          })}
          {invalid && <FieldError id={errorId}>{error}</FieldError>}
        </div>
      )}
    />
  );
}

export function FieldError(props: React.ComponentProps<"p">) {
  return <p role="alert" className="text-sm text-destructive" {...props} />;
}

/** `isLatin` is for what is always written left to right: emails, numbers and passwords. */
export function TextField<T extends FieldValues, Output>({
  control,
  name,
  label,
  error,
  action,
  className,
  isLatin = false,
  ...props
}: FormFieldProps<T, Output> &
  Omit<React.ComponentProps<"input">, "name" | "className"> & {
    isLatin?: boolean;
  }) {
  const pageDirection = TEXT_DIRECTION[useLocale()];
  return (
    <FormField {...{ control, name, label, error, action, className }}>
      {({ field, a11y }) => (
        <Input
          {...props}
          {...field}
          {...a11y}
          // An empty field shows its hint, which is in the language of the page.
          {...(isLatin &&
            (field.value
              ? { dir: "ltr", className: "rtl:text-end" }
              : { dir: pageDirection }))}
        />
      )}
    </FormField>
  );
}
