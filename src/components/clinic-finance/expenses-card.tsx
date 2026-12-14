"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import type { z } from "zod";

import { AuthAlert } from "~/components/auth/auth-alert";
import { ConfirmDialog } from "~/components/family/confirm-dialog";
import { TextField } from "~/components/forms/form-field";
import { SelectField } from "~/components/forms/select-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { RecordSheet } from "~/components/records/record-sheet";
import {
  CardPlaceholder,
  SettingsCard,
} from "~/components/settings/settings-card";
import { Button } from "~/components/ui/button";
import { formatDate, formatMoney } from "~/lib/format";
import { toCairo } from "~/lib/time";
import {
  type ExpenseDetails,
  expenseFormSchema,
} from "~/schemas/clinic-finance";
import { type RouterOutputs, useTRPC } from "~/trpc/react";
import { ExpenseCategory } from "../../../generated/prisma/enums";

const EXPENSES_SHOWN = 5;

type Expense = RouterOutputs["clinicFinance"]["expenses"]["items"][number];

/** What a branch spent in a period. */
export function ExpensesCard({
  branchId,
  period,
}: {
  branchId: string;
  period: { from: string; to: string };
}) {
  const t = useTranslations("clinicFinance.report");
  const tFinance = useTranslations("clinicFinance");
  const locale = useLocale();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: trpc.clinicFinance.pathKey() });
  const [isAdding, setIsAdding] = useState(false);
  const [removing, setRemoving] = useState<Expense | null>(null);
  const query = useInfiniteQuery(
    trpc.clinicFinance.expenses.infiniteQueryOptions(
      { branchId, ...period, limit: EXPENSES_SHOWN },
      { getNextPageParam: ({ nextCursor }) => nextCursor, staleTime: 0 },
    ),
  );
  const remove = useMutation(
    trpc.clinicFinance.removeExpense.mutationOptions({
      onSuccess: () => setRemoving(null),
      onSettled: refresh,
    }),
  );
  const expenses = query.data?.pages.flatMap(({ items }) => items);
  const describe = ({ category, amountPiasters }: Expense) => ({
    category: t(`category.${category}`),
    amount: formatMoney(amountPiasters, locale),
  });
  return (
    <SettingsCard
      title={t("expenses")}
      badge={
        <Button variant="outline" onClick={() => setIsAdding(true)}>
          <Plus aria-hidden />
          {t("add")}
        </Button>
      }
    >
      {!expenses ? (
        <CardPlaceholder
          rows={3}
          isError={query.isError}
          onRetry={() => void query.refetch()}
        />
      ) : expenses.length ? (
        <ul className="flex flex-col divide-y">
          {expenses.map((expense) => {
            const { id, spentOn, paidTo, note } = expense;
            const { category, amount } = describe(expense);
            return (
              <li key={id} className="flex items-center gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="font-bold break-words">
                    {category}
                    {paidTo && (
                      <>
                        {" · "}
                        <bdi>{paidTo}</bdi>
                      </>
                    )}
                  </p>
                  <p className="text-[0.8125rem] break-words text-muted-foreground">
                    {formatDate(spentOn, locale)}
                    {note && (
                      <>
                        {" · "}
                        <bdi>{note}</bdi>
                      </>
                    )}
                  </p>
                </div>
                <span className="shrink-0 font-bold">{amount}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t("removeOne", { category, amount })}
                  onClick={() => {
                    remove.reset();
                    setRemoving(expense);
                  }}
                >
                  <Trash2 aria-hidden />
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-muted-foreground">{t("noExpenses")}</p>
      )}
      {expenses && query.isError ? (
        <CardPlaceholder
          rows={1}
          isError
          onRetry={() => void query.refetch()}
        />
      ) : (
        query.hasNextPage && (
          <Button
            variant="outline"
            className="self-center"
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            {tFinance("more")}
          </Button>
        )
      )}
      {isAdding && (
        <AddExpense
          branchId={branchId}
          onClose={() => setIsAdding(false)}
          onAdded={async () => {
            await refresh();
            setIsAdding(false);
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={t("removeTitle")}
          body={t("removeBody", describe(removing))}
          confirm={t("remove")}
          failed={remove.isError ? tFinance("errors.failed") : null}
          isSending={remove.isPending}
          onConfirm={() => remove.mutate({ expenseId: removing.id })}
          onClose={() => setRemoving(null)}
        />
      )}
    </SettingsCard>
  );
}

function AddExpense({
  branchId,
  onClose,
  onAdded,
}: {
  branchId: string;
  onClose: () => void;
  onAdded: () => Promise<void>;
}) {
  const t = useTranslations("clinicFinance.report");
  const tFinance = useTranslations("clinicFinance");
  const trpc = useTRPC();
  const today = toCairo(new Date()).date;
  const add = useMutation(trpc.clinicFinance.addExpense.mutationOptions());
  const { control, handleSubmit, formState } = useForm<
    z.input<typeof expenseFormSchema>,
    unknown,
    ExpenseDetails
  >({
    resolver: zodResolver(expenseFormSchema),
    defaultValues: {
      category: "RENT",
      amountPiasters: "",
      spentOn: today,
      memberId: null,
      note: "",
    },
  });
  const isSalary = useWatch({ control, name: "category" }) === "SALARY";
  const team = useQuery(
    trpc.clinicTeam.get.queryOptions(undefined, { enabled: isSalary }),
  );
  const people = [
    ...(team.data?.doctors ?? []),
    ...(team.data?.staff ?? []),
  ].map(({ id, name }) => [id, name] as const);
  return (
    <RecordSheet title={t("add")} description={t("addBody")} onClose={onClose}>
      <form
        noValidate
        onSubmit={handleSubmit(async (details) => {
          try {
            await add.mutateAsync({ branchId, ...details });
          } catch {
            return; // Shown below, from `add.isError`.
          }
          await onAdded();
        })}
        className="flex flex-col gap-5"
      >
        <SelectField
          control={control}
          name="category"
          label={t("kind")}
          error={t("kindError")}
          choices={Object.values(ExpenseCategory).map(
            (category) => [category, t(`category.${category}`)] as const,
          )}
        />
        {isSalary && (
          <SelectField
            control={control}
            name="memberId"
            label={t("member")}
            error={t("kindError")}
            nothing={t("nobody")}
            choices={people}
          />
        )}
        <TextField
          control={control}
          name="amountPiasters"
          inputMode="decimal"
          autoComplete="off"
          isLatin
          label={tFinance("credit.amount")}
          error={tFinance("credit.amountError")}
        />
        <TextField
          control={control}
          name="spentOn"
          type="date"
          max={today}
          label={t("spentOn")}
          error={t("spentOnError")}
        />
        <TextField
          control={control}
          name="note"
          maxLength={300}
          autoComplete="off"
          label={t("note")}
          error={t("noteError")}
        />
        {add.isError && !formState.isSubmitting && (
          <AuthAlert>{tFinance("errors.failed")}</AuthAlert>
        )}
        <SubmitButton isSending={formState.isSubmitting}>
          {t("save")}
        </SubmitButton>
      </form>
    </RecordSheet>
  );
}
