"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import type { z } from "zod";

import { AuthAlert } from "~/components/auth/auth-alert";
import { FieldError, TextField } from "~/components/forms/form-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { setReturnPath } from "~/lib/return-path";
import { ROUTES } from "~/lib/routes";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "~/schemas/auth";
import { staffAccountFormSchema } from "~/schemas/clinic-member";
import { useTRPC } from "~/trpc/react";

/** Signing in leads back to the invitation. */
export function SignInToJoin() {
  const t = useTranslations("clinicInvitation");
  return (
    <Button asChild size="lg">
      <Link
        href={ROUTES.signIn}
        onClick={() => setReturnPath(window.location.pathname)}
      >
        {t("signIn")}
      </Link>
    </Button>
  );
}

/** For someone signed in, with the right account. */
export function AnswerButtons({ token }: { token: string }) {
  const t = useTranslations("clinicInvitation");
  const router = useRouter();
  const trpc = useTRPC();
  const answer = useMutation(
    trpc.clinicTeam.answerInvitation.mutationOptions({
      onSuccess: (_, { accept }) => {
        if (!accept) return;
        router.replace(ROUTES.start);
        router.refresh();
      },
    }),
  );
  const { variables, isSuccess } = answer;
  if (isSuccess && !variables.accept)
    return (
      <>
        <div role="status" className="flex flex-col gap-1 text-center">
          <p className="font-bold">{t("declined.title")}</p>
          <p className="text-muted-foreground">{t("declined.body")}</p>
        </div>
        <Button asChild variant="outline" size="lg">
          <Link href={ROUTES.start}>{t("continue")}</Link>
        </Button>
      </>
    );
  // Stays on while the next page loads.
  const isBusy = answer.isPending || isSuccess;
  const send = (accept: boolean) =>
    answer.mutate({ invitation: { token }, accept });
  return (
    <>
      {answer.isError && <AuthAlert>{t("failed")}</AuthAlert>}
      <SubmitButton
        type="button"
        isSending={isBusy && variables?.accept === true}
        disabled={isBusy}
        onClick={() => send(true)}
      >
        {t("accept")}
      </SubmitButton>
      <SubmitButton
        type="button"
        variant="outline"
        isSending={isBusy && variables?.accept === false}
        disabled={isBusy}
        onClick={() => send(false)}
      >
        {t("decline")}
      </SubmitButton>
    </>
  );
}

/** For staff, who can't sign up any other way (AUTH-02). */
export function StaffAccountForm({ token }: { token: string }) {
  const t = useTranslations("auth");
  const tInvitation = useTranslations("clinicInvitation");
  const locale = useLocale();
  const router = useRouter();
  const trpc = useTRPC();
  const create = useMutation(
    trpc.clinicTeam.createStaffAccount.mutationOptions(),
  );
  const [isDone, setIsDone] = useState(false);
  const { control, handleSubmit, formState } = useForm<
    z.input<typeof staffAccountFormSchema>,
    unknown,
    z.output<typeof staffAccountFormSchema>
  >({
    resolver: zodResolver(staffAccountFormSchema),
    defaultValues: { name: "", password: "" },
  });

  const submit = handleSubmit(async (values) => {
    try {
      await create.mutateAsync({ ...values, token, locale });
    } catch {
      return; // Shown below, from `create.error`.
    }
    setIsDone(true);
    router.replace(ROUTES.signIn);
  });

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      <TextField
        control={control}
        name="name"
        autoComplete="name"
        label={t("fields.name.label")}
        error={t("fields.name.error")}
      />
      <TextField
        control={control}
        name="password"
        type="password"
        autoComplete="new-password"
        isLatin
        label={t("fields.newPassword.label")}
        placeholder={t("fields.newPassword.placeholder", {
          min: MIN_PASSWORD_LENGTH,
        })}
        error={t("fields.newPassword.error", {
          min: MIN_PASSWORD_LENGTH,
          max: MAX_PASSWORD_LENGTH,
        })}
      />
      <Controller
        control={control}
        name="agreesToTerms"
        render={({
          field: { value, onChange, ...field },
          fieldState: { invalid },
        }) => (
          <div className="flex flex-col gap-1">
            <label className="flex min-h-11 cursor-pointer items-start gap-3 px-1 py-1 text-sm leading-relaxed text-muted-foreground">
              <Checkbox
                {...field}
                className="mt-0.5"
                checked={value ?? false}
                onCheckedChange={(checked) =>
                  onChange(checked === true ? true : undefined)
                }
                aria-invalid={invalid}
                aria-describedby={invalid ? "agree-error" : undefined}
              />
              {t("signUp.agreeProfessional")}
            </label>
            {invalid && (
              <FieldError id="agree-error">
                {t("fields.agreesToTerms.error")}
              </FieldError>
            )}
          </div>
        )}
      />
      {create.isError && !formState.isSubmitting && (
        <AuthAlert>
          {create.error.message === "HAS_ACCOUNT"
            ? t("fields.email.taken")
            : tInvitation("failed")}
        </AuthAlert>
      )}
      <SubmitButton isSending={formState.isSubmitting || isDone}>
        {tInvitation("createAccount")}
      </SubmitButton>
    </form>
  );
}
