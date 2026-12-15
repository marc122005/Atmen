"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import {
  useInvoiceError,
  useRefreshInvoices,
} from "~/components/clinic-finance/use-invoices";
import { useLocalName } from "~/components/doctor-profile/use-doctor";
import { SubmitButton } from "~/components/forms/submit-button";
import { RecordSheet } from "~/components/records/record-sheet";
import { CardPlaceholder } from "~/components/settings/settings-card";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { formatMoney, formatShortDay, formatTime } from "~/lib/format";
import { toCairo } from "~/lib/time";
import { MAX_QUANTITY } from "~/schemas/clinic-invoice";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

type Billable = RouterOutputs["clinicInvoice"]["billable"];
type Visit = Billable["visits"][number];

/** Makes an invoice for a visit that happened. The amounts here only show what the server will write. */
export function NewInvoiceSheet({
  branchId,
  visitId: firstVisitId,
  onClose,
  onCreated,
}: {
  branchId: string;
  /** Chosen already. */
  visitId?: string;
  onClose: () => void;
  onCreated: (invoiceId: string) => void;
}) {
  const t = useTranslations("clinicFinance.create");
  const trpc = useTRPC();
  const { data, isError, refetch } = useQuery(
    trpc.clinicInvoice.billable.queryOptions({ branchId }, { staleTime: 0 }),
  );
  const [visitId, setVisitId] = useState(firstVisitId ?? null);
  const visit = data?.visits.find(({ id }) => id === visitId);
  return (
    <RecordSheet title={t("title")} description={t("body")} onClose={onClose}>
      {!data ? (
        <CardPlaceholder
          rows={4}
          isError={isError}
          onRetry={() => void refetch()}
        />
      ) : visit ? (
        <Items
          key={visit.id}
          visit={visit}
          services={data.services}
          onBack={() => setVisitId(null)}
          onCreated={onCreated}
        />
      ) : data.visits.length ? (
        <section className="flex flex-col gap-2">
          <h3 className="text-base">{t("visit")}</h3>
          <ul className="divide-y rounded-md border">
            {data.visits.map((visit) => (
              <li key={visit.id}>
                <button
                  type="button"
                  onClick={() => setVisitId(visit.id)}
                  className="min-h-11 w-full cursor-pointer px-4 py-2.5 text-start outline-none hover:bg-sage/50 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <VisitName visit={visit} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className="text-muted-foreground">{t("noVisits")}</p>
      )}
    </RecordSheet>
  );
}

function VisitName({
  visit: { patientName, doctorName, startsAt },
}: {
  visit: Visit;
}) {
  const tRecords = useTranslations("records");
  const locale = useLocale();
  return (
    <>
      <span className="block font-bold break-words">
        <bdi>{patientName}</bdi>
      </span>
      <span className="block text-[0.8125rem] break-words text-muted-foreground">
        {[
          tRecords("doctor", { name: doctorName }),
          formatShortDay(startsAt, locale),
          formatTime(startsAt, locale),
        ].join(" · ")}
      </span>
    </>
  );
}

function Items({
  visit,
  services,
  onBack,
  onCreated,
}: {
  visit: Visit;
  services: Billable["services"];
  onBack: () => void;
  onCreated: (invoiceId: string) => void;
}) {
  const t = useTranslations("clinicFinance");
  const trpc = useTRPC();
  const locale = useLocale();
  const getName = useLocalName();
  const getError = useInvoiceError();
  const refresh = useRefreshInvoices();
  const dueId = useId();
  const { feePiasters } = visit;
  const today = toCairo(new Date()).date;
  const [withFee, setWithFee] = useState(feePiasters !== null);
  const [chosen, setChosen] = useState<Record<string, number>>({});
  const [dueOn, setDueOn] = useState(today);
  const create = useMutation(
    trpc.clinicInvoice.create.mutationOptions({
      onSuccess: ({ id }) => onCreated(id),
      onSettled: refresh,
    }),
  );

  const items = services.flatMap(({ id, pricePiasters }) =>
    chosen[id] ? { serviceId: id, quantity: chosen[id], pricePiasters } : [],
  );
  const total = items.reduce(
    (sum, { quantity, pricePiasters }) => sum + quantity * pricePiasters,
    withFee ? (feePiasters ?? 0) : 0,
  );
  const setQuantity = (id: string, quantity: number) =>
    setChosen((old) => ({ ...old, [id]: quantity }));
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        create.mutate({
          appointmentId: visit.id,
          withFee,
          services: items.map(({ serviceId, quantity }) => ({
            serviceId,
            quantity,
          })),
          dueOn,
        });
      }}
    >
      <div className="flex items-center justify-between gap-3 rounded-md bg-sage px-4 py-2">
        <div className="min-w-0">
          <VisitName visit={visit} />
        </div>
        <Button
          type="button"
          variant="ghost"
          disabled={create.isPending}
          onClick={onBack}
        >
          {t("create.change")}
        </Button>
      </div>
      <fieldset className="flex flex-col">
        <legend className="pb-2 text-sm font-semibold">
          {t("create.items")}
        </legend>
        {feePiasters !== null && (
          <Choice
            name={t("consultation")}
            price={formatMoney(feePiasters, locale)}
            checked={withFee}
            onCheckedChange={setWithFee}
          />
        )}
        {services.map((service) => {
          const { id, pricePiasters } = service;
          const quantity = chosen[id] ?? 0;
          const name = getName(service);
          return (
            <Choice
              key={id}
              name={name}
              price={formatMoney(pricePiasters, locale)}
              checked={quantity > 0}
              onCheckedChange={(isChosen) => setQuantity(id, isChosen ? 1 : 0)}
            >
              {quantity > 0 && (
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label={t("create.fewer", { name })}
                    disabled={quantity === 1}
                    onClick={() => setQuantity(id, quantity - 1)}
                  >
                    −
                  </Button>
                  <output className="min-w-8 text-center font-bold">
                    {quantity}
                  </output>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label={t("create.moreOf", { name })}
                    disabled={quantity === MAX_QUANTITY}
                    onClick={() => setQuantity(id, quantity + 1)}
                  >
                    +
                  </Button>
                </div>
              )}
            </Choice>
          );
        })}
        {!services.length && (
          <p className="py-2 text-sm text-muted-foreground">
            {t("create.noServices")}
          </p>
        )}
      </fieldset>
      <div className="flex flex-col gap-2">
        <Label htmlFor={dueId}>{t("create.due")}</Label>
        <Input
          id={dueId}
          type="date"
          min={today}
          value={dueOn}
          onChange={({ target }) => setDueOn(target.value || today)}
        />
      </div>
      <p className="flex items-center justify-between gap-4 text-lg font-bold">
        <span>{t("pdf.total")}</span>
        <output>{formatMoney(total, locale)}</output>
      </p>
      {create.isError && <AuthAlert>{getError(create.error)}</AuthAlert>}
      <SubmitButton
        isSending={create.isPending}
        disabled={create.isPending || (!withFee && !items.length)}
      >
        {t("create.confirm")}
      </SubmitButton>
    </form>
  );
}

function Choice({
  name,
  price,
  checked,
  onCheckedChange,
  children,
}: {
  name: string;
  price: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  children?: React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 border-b py-1 last:border-b-0">
      <Label
        htmlFor={id}
        className="min-h-11 min-w-0 flex-1 cursor-pointer gap-3 font-normal"
      >
        <Checkbox
          id={id}
          checked={checked}
          onCheckedChange={(next) => onCheckedChange(next === true)}
        />
        <bdi className="min-w-0 break-words">{name}</bdi>
      </Label>
      {children}
      <span className="font-bold">{price}</span>
    </div>
  );
}
