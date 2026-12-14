"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { Search } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";

import { AuthAlert } from "~/components/auth/auth-alert";
import { useDirectoryFilters } from "~/components/directory/directory-filters";
import { Rating, VerifiedBadge } from "~/components/directory/doctor-facts";
import { type AreaChoice, AreaField } from "~/components/forms/area-field";
import { TextField } from "~/components/forms/form-field";
import { SelectField } from "~/components/forms/select-field";
import { SwitchRow } from "~/components/settings/settings-card";
import { Avatar, AvatarFallback } from "~/components/ui/avatar";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { formatMoney } from "~/lib/format";
import { getInitials } from "~/lib/initials";
import { ROUTES } from "~/lib/routes";
import {
  type DirectoryFilters,
  type DirectoryForm,
  directoryFormSchema,
  NO_FILTERS,
} from "~/schemas/directory";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

export type FoundDoctor = RouterOutputs["directory"]["search"]["items"][number];
type Choices = {
  specialties: { id: string; name: string }[];
  areas: AreaChoice[];
};

const PAGE_SIZE = 12;

/** The public page. */
export function DirectoryScreen(choices: Choices) {
  const t = useTranslations("directory");
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="text-xs font-bold tracking-wide text-primary uppercase">
          {t("eyebrow")}
        </p>
        <h1 className="text-4xl tracking-tight">{t("title")}</h1>
        <p className="text-muted-foreground">{t("subtitle")}</p>
      </div>
      <DoctorFinder
        {...choices}
        renderAction={(doctor) => <ProfileLink doctor={doctor} />}
      />
    </div>
  );
}

/** The search and what it finds. `renderAction` is at the end of each doctor's card. */
export function DoctorFinder({
  renderAction,
  ...choices
}: Choices & { renderAction: (doctor: FoundDoctor) => React.ReactNode }) {
  const t = useTranslations("directory");
  const trpc = useTRPC();
  const { filters, setFilters } = useDirectoryFilters();
  const query = useInfiniteQuery(
    trpc.directory.search.infiniteQueryOptions(
      { filters: directoryFormSchema.parse(filters), limit: PAGE_SIZE },
      {
        getNextPageParam: ({ nextCursor }) => nextCursor,
        placeholderData: keepPreviousData,
      },
    ),
  );
  const doctors = query.data?.pages.flatMap(({ items }) => items);
  const showAll = () => setFilters(NO_FILTERS);

  return (
    <>
      <FiltersForm {...choices} filters={filters} onSearch={setFilters} />
      {doctors ? (
        <div
          aria-busy={query.isPlaceholderData}
          className={cn(
            "flex flex-col gap-5",
            query.isPlaceholderData && "opacity-60",
          )}
        >
          {doctors.length ? (
            <ul
              aria-label={t("list")}
              className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
            >
              {doctors.map((doctor) => (
                <DoctorCard key={doctor.id} doctor={doctor}>
                  {renderAction(doctor)}
                </DoctorCard>
              ))}
            </ul>
          ) : (
            <Card className="items-center gap-2 px-6 py-12 text-center">
              <h2 className="text-lg">{t("empty.title")}</h2>
              <p className="text-muted-foreground">{t("empty.body")}</p>
              <Button variant="outline" className="mt-2" onClick={showAll}>
                {t("empty.clear")}
              </Button>
            </Card>
          )}
          {query.isError ? (
            <LoadError onRetry={() => void query.refetch()} />
          ) : (
            query.hasNextPage && (
              <Button
                variant="outline"
                className="self-center"
                disabled={query.isFetchingNextPage}
                onClick={() => void query.fetchNextPage()}
              >
                {t("more")}
              </Button>
            )
          )}
        </div>
      ) : query.isError ? (
        <LoadError onRetry={() => void query.refetch()} />
      ) : (
        <div role="status" className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <span className="sr-only">{t("loading")}</span>
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-52 rounded-xl" />
          ))}
        </div>
      )}
    </>
  );
}

function FiltersForm({
  specialties,
  areas,
  filters,
  onSearch,
}: Choices & {
  filters: DirectoryForm;
  onSearch: (filters: DirectoryForm) => void;
}) {
  const t = useTranslations("directory.filters");
  const { control, handleSubmit, getValues, reset } = useForm<
    DirectoryForm,
    unknown,
    DirectoryFilters
  >({
    resolver: zodResolver(directoryFormSchema),
    // Also follows the button that shows all doctors again.
    values: filters,
  });
  return (
    <form
      noValidate
      role="search"
      aria-label={t("label")}
      // What was typed is kept, so it looks the same when someone comes back.
      onSubmit={handleSubmit(() => onSearch(getValues()))}
      className="flex flex-col gap-5 rounded-xl border bg-card p-5 shadow-card"
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <SelectField
          control={control}
          name="specialtyId"
          label={t("specialty")}
          error={t("specialty")}
          nothing={t("anySpecialty")}
          choices={specialties.map(({ id, name }) => [id, name] as const)}
        />
        <AreaField
          control={control}
          name="areaId"
          areas={areas}
          nothing={t("anyArea")}
        />
        <TextField
          control={control}
          name="name"
          type="search"
          autoComplete="off"
          label={t("name")}
          error={t("nameError")}
        />
        <TextField
          control={control}
          name="minFee"
          inputMode="decimal"
          isLatin
          label={t("minFee")}
          error={t("feeError")}
        />
        <TextField
          control={control}
          name="maxFee"
          inputMode="decimal"
          isLatin
          label={t("maxFee")}
          error={t("maxFeeError")}
        />
        <div className="flex flex-col justify-end sm:pb-1">
          <Controller
            control={control}
            name="isVideo"
            render={({ field: { value, onChange } }) => (
              <SwitchRow
                title={t("video")}
                detail={t("videoHint")}
                checked={value}
                onCheckedChange={onChange}
              />
            )}
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-2.5">
        <Button type="submit">
          <Search aria-hidden />
          {t("search")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            reset(NO_FILTERS);
            onSearch(NO_FILTERS);
          }}
        >
          {t("clear")}
        </Button>
      </div>
    </form>
  );
}

function DoctorCard({
  doctor,
  children,
}: {
  doctor: FoundDoctor;
  children: React.ReactNode;
}) {
  const t = useTranslations("directory");
  const tRecords = useTranslations("records");
  const locale = useLocale();
  const getName = (item: { nameAr: string; nameEn: string }) =>
    locale === "ar" ? item.nameAr : item.nameEn;
  const { feeInClinicPiasters: inClinic, feeTelehealthPiasters: video } =
    doctor;
  const name = tRecords("doctor", { name: doctor.name });
  const areas = new Set(doctor.places.map(({ area }) => getName(area)));
  const facts = [
    doctor.specialties[0] && getName(doctor.specialties[0]),
    ...areas,
  ].filter(Boolean);
  return (
    <li className="flex">
      <Card className="flex-1 gap-4 p-5">
        <div className="flex items-start gap-3.5">
          <Avatar className="size-12">
            <AvatarFallback aria-hidden>
              {getInitials(doctor.name)}
            </AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
            <h2 className="text-base font-bold break-words">{name}</h2>
            <VerifiedBadge />
            <p className="text-[0.8125rem] break-words text-muted-foreground">
              {facts.join(" · ")}
            </p>
            <p className="text-[0.8125rem] text-muted-foreground">
              <Rating {...doctor} />
            </p>
          </div>
        </div>
        <div className="mt-auto flex flex-col gap-4">
          {inClinic === null && video === null ? (
            <p className="text-sm text-muted-foreground">{t("noFee")}</p>
          ) : (
            <dl className="flex flex-col gap-0.5 text-sm">
              {inClinic !== null && (
                <Fee label={t("inClinic")} piasters={inClinic} />
              )}
              {video !== null && <Fee label={t("video")} piasters={video} />}
            </dl>
          )}
          {children}
        </div>
      </Card>
    </li>
  );
}

function ProfileLink({ doctor }: { doctor: FoundDoctor }) {
  const t = useTranslations("directory");
  const tRecords = useTranslations("records");
  return (
    <Button asChild variant="outline" className="self-start">
      <Link
        href={`${ROUTES.doctors}/${doctor.id}`}
        aria-label={t("viewOne", {
          name: tRecords("doctor", { name: doctor.name }),
        })}
      >
        {t("view")}
      </Link>
    </Button>
  );
}

function Fee({ label, piasters }: { label: string; piasters: number }) {
  const locale = useLocale();
  return (
    <div className="flex gap-1.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-bold text-primary">
        {formatMoney(piasters, locale)}
      </dd>
    </div>
  );
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("directory");
  return (
    <div className="flex flex-col items-start gap-3">
      <AuthAlert>{t("failed")}</AuthAlert>
      <Button variant="outline" onClick={onRetry}>
        {t("retry")}
      </Button>
    </div>
  );
}
