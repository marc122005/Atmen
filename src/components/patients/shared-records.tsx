"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { usePortalSearch } from "~/components/portal/portal-search";
import { RecordPanel } from "~/components/records/record-panel";
import type { TimelineRecord } from "~/components/records/record-type";
import { RecordMonths } from "~/components/records/timeline";
import { useDelayed } from "~/components/records/use-delayed";
import { CardPlaceholder } from "~/components/settings/settings-card";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { useTRPC } from "~/trpc/react";
import type { RecordScope } from "../../../generated/prisma/enums";

/** Records from the parts of a file that are shared with the doctor. */
export function SharedRecords({
  patientId,
  scopes,
}: {
  patientId: string;
  scopes: RecordScope[];
}) {
  const t = useTranslations("patientFile");
  const trpc = useTRPC();
  const { text, setText } = usePortalSearch();
  const search = useDelayed(text.trim());
  const [openRecord, setOpenRecord] = useState<TimelineRecord | null>(null);

  // The next page with a search starts empty.
  useEffect(() => () => setText(""), [setText]);

  const query = useInfiniteQuery(
    trpc.doctorPatient.records.infiniteQueryOptions(
      { patientId, scopes, search: search || undefined },
      {
        getNextPageParam: ({ nextCursor }) => nextCursor,
        // Each time is in the audit log, so it only asks again when the doctor comes back to it.
        gcTime: 0,
        staleTime: Infinity,
        retry: false,
      },
    ),
  );
  const records = query.data?.pages.flatMap(({ items }) => items);
  return (
    <>
      {records?.length ? (
        <RecordMonths
          records={records}
          addedByOthers={t("byPatient")}
          onOpen={setOpenRecord}
        />
      ) : (
        <Card className="px-5.5">
          {records ? (
            <p className="text-muted-foreground">
              {t(search ? "noMatch" : "empty")}
            </p>
          ) : (
            <CardPlaceholder
              rows={4}
              isError={query.isError}
              onRetry={() => void query.refetch()}
            />
          )}
        </Card>
      )}
      {records && query.isError ? (
        <CardPlaceholder
          rows={1}
          isError
          onRetry={() => void query.fetchNextPage()}
        />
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
      {openRecord && (
        <RecordPanel
          record={openRecord}
          startsCorrecting={false}
          onClose={() => setOpenRecord(null)}
          onCorrected={() => setOpenRecord(null)}
        />
      )}
    </>
  );
}
