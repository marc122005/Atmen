"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";
import { useController, useForm } from "react-hook-form";
import type { z } from "zod";

import { AuthAlert } from "~/components/auth/auth-alert";
import { FormField } from "~/components/forms/form-field";
import { SubmitButton } from "~/components/forms/submit-button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { Textarea } from "~/components/ui/textarea";
import {
  useRefreshVisits,
  useVisitError,
} from "~/components/visits/use-visits";
import type { PatientVisit } from "~/components/visits/visit-row";
import { formatNumber } from "~/lib/format";
import { cn } from "cn";
import { RATINGS, reviewVisitSchema } from "~/schemas/visit";
import { useTRPC } from "~/trpc/react";

const formSchema = reviewVisitSchema.omit({ appointmentId: true });

/** The stars they gave, or a button to give them. Only for a visit that took place. */
export function ReviewVisit({
  visit,
  onDone,
}: {
  visit: PatientVisit;
  onDone: (message: string | null) => void;
}) {
  const t = useTranslations("visits.review");
  const tRecords = useTranslations("records");
  const locale = useLocale();
  const trpc = useTRPC();
  const refresh = useRefreshVisits();
  const getError = useVisitError();
  const [isOpen, setIsOpen] = useState(false);
  const review = useMutation(
    trpc.visit.review.mutationOptions({
      onMutate: () => onDone(null),
      onSuccess: () => {
        setIsOpen(false);
        onDone(t("done"));
      },
      onSettled: refresh,
    }),
  );
  if (visit.status !== "COMPLETED") return null;
  if (visit.rating !== null)
    return (
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <Star aria-hidden className="size-3.5 fill-current text-primary" />
        {t("given", { rating: formatNumber(visit.rating, locale) })}
      </p>
    );
  return (
    <>
      <Button
        variant="outline"
        className="self-start"
        onClick={() => {
          review.reset();
          setIsOpen(true);
        }}
      >
        {t("open")}
      </Button>
      {isOpen && (
        <ReviewDialog
          name={tRecords("doctor", { name: visit.doctorName })}
          failed={getError(review.error)}
          isSending={review.isPending}
          onConfirm={(values) =>
            review.mutate({ appointmentId: visit.id, ...values })
          }
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  );
}

function ReviewDialog({
  name,
  failed,
  isSending,
  onConfirm,
  onClose,
}: {
  name: string;
  failed: string | null;
  isSending: boolean;
  onConfirm: (values: z.output<typeof formSchema>) => void;
  onClose: () => void;
}) {
  const t = useTranslations("visits.review");
  const tSettings = useTranslations("settings");
  const locale = useLocale();
  const errorId = useId();
  const { control, handleSubmit } = useForm({
    resolver: zodResolver(formSchema),
    // No stars until they choose.
    defaultValues: { comment: "" },
  });
  const {
    field: { value, onChange, onBlur, ref, name: fieldName },
    fieldState: { error },
  } = useController({ control, name: "rating" });
  return (
    <AlertDialog open onOpenChange={(open) => !open && !isSending && onClose()}>
      <AlertDialogContent>
        <form
          noValidate
          onSubmit={handleSubmit(onConfirm)}
          className="grid gap-4"
        >
          <AlertDialogHeader>
            <AlertDialogTitle>{t("title", { name })}</AlertDialogTitle>
            <AlertDialogDescription>{t("body")}</AlertDialogDescription>
          </AlertDialogHeader>
          <fieldset
            aria-describedby={error && errorId}
            className="flex flex-col gap-2"
          >
            <legend className="text-sm font-bold">{t("rating")}</legend>
            <div className="flex">
              {RATINGS.map((rating) => (
                <label
                  key={rating}
                  className="flex size-11 cursor-pointer items-center justify-center rounded-md has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
                >
                  <input
                    type="radio"
                    name={fieldName}
                    // Where the focus goes when no star was chosen.
                    ref={rating === 1 ? ref : undefined}
                    className="sr-only"
                    checked={value === rating}
                    onBlur={onBlur}
                    onChange={() => onChange(rating)}
                  />
                  <Star
                    aria-hidden
                    className={cn(
                      "size-7 text-primary",
                      rating <= value && "fill-current",
                    )}
                  />
                  <span className="sr-only">
                    {t("stars", { rating: formatNumber(rating, locale) })}
                  </span>
                </label>
              ))}
            </div>
            {error && (
              <p id={errorId} className="text-sm text-destructive">
                {t("ratingError")}
              </p>
            )}
          </fieldset>
          <FormField
            control={control}
            name="comment"
            label={t("comment")}
            error={t("commentError")}
          >
            {({ field, a11y }) => (
              <Textarea {...field} {...a11y} value={String(field.value)} />
            )}
          </FormField>
          {failed && !isSending && <AuthAlert>{failed}</AuthAlert>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSending}>
              {tSettings("cancel")}
            </AlertDialogCancel>
            <SubmitButton size="default" isSending={isSending}>
              {t("send")}
            </SubmitButton>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
