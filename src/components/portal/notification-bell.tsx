"use client";

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { cn } from "cn";
import { Bell } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { SubmitButton } from "~/components/forms/submit-button";
import { RecordSheet } from "~/components/records/record-sheet";
import { CardPlaceholder } from "~/components/settings/settings-card";
import { Button } from "~/components/ui/button";
import { formatDateTime, formatNumber } from "~/lib/format";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

const MOST_SHOWN = 99;

/** How many notifications are new, and a panel with all of them. */
export function NotificationBell() {
  const t = useTranslations("bell");
  const locale = useLocale();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  // On every page and when they come back to the tab. Never on a timer: requests keep the session going, and
  // then someone who left would never be signed out (AUTH-06).
  const { data: unread = 0 } = useQuery(
    trpc.notification.unread.queryOptions(undefined, { staleTime: 0 }),
  );
  useEffect(() => {
    void queryClient.invalidateQueries(trpc.notification.unread.queryFilter());
  }, [pathname, queryClient, trpc]);

  const count =
    unread > MOST_SHOWN
      ? `${formatNumber(MOST_SHOWN, locale)}+`
      : formatNumber(unread, locale);
  return (
    <>
      <Button
        variant="outline"
        size="icon"
        className="relative"
        aria-label={unread ? t("openUnread", { count }) : t("open")}
        aria-haspopup="dialog"
        onClick={() => setIsOpen(true)}
      >
        <Bell aria-hidden />
        {unread > 0 && (
          <span
            aria-hidden
            className="absolute -end-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[0.6875rem] font-bold text-white"
          >
            {count}
          </span>
        )}
      </Button>
      {isOpen && (
        <RecordSheet
          title={t("title")}
          description={t("body")}
          onClose={() => setIsOpen(false)}
        >
          <Notifications unread={unread} onLeave={() => setIsOpen(false)} />
        </RecordSheet>
      )}
    </>
  );
}

function Notifications({
  unread,
  onLeave,
}: {
  unread: number;
  onLeave: () => void;
}) {
  const t = useTranslations("bell");
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const query = useInfiniteQuery(
    trpc.notification.list.infiniteQueryOptions(
      {},
      { getNextPageParam: ({ nextCursor }) => nextCursor, staleTime: 0 },
    ),
  );
  const read = useMutation(
    trpc.notification.markRead.mutationOptions({
      onSettled: () =>
        Promise.all([
          queryClient.invalidateQueries(trpc.notification.unread.queryFilter()),
          queryClient.invalidateQueries({
            queryKey: trpc.notification.list.pathKey(),
          }),
        ]),
    }),
  );
  const notifications = query.data?.pages.flatMap(({ items }) => items);
  if (!notifications)
    return (
      <CardPlaceholder
        rows={4}
        isError={query.isError}
        onRetry={() => void query.refetch()}
      />
    );
  if (!notifications.length)
    return <p className="text-muted-foreground">{t("empty")}</p>;
  return (
    <div className="flex flex-col gap-4">
      {read.isError && <AuthAlert>{t("failed")}</AuthAlert>}
      {unread > 0 && (
        <Button
          variant="outline"
          className="self-start"
          disabled={read.isPending}
          onClick={() => read.mutate({})}
        >
          {t("readAll")}
        </Button>
      )}
      <ul className="flex flex-col gap-2">
        {notifications.map((notification) => (
          <li key={notification.id}>
            <NotificationRow
              notification={notification}
              onOpen={() => {
                if (!notification.isRead)
                  read.mutate({ notificationId: notification.id });
                onLeave();
              }}
            />
          </li>
        ))}
      </ul>
      {query.hasNextPage && (
        <SubmitButton
          type="button"
          variant="outline"
          size="default"
          className="self-center"
          isSending={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {t("more")}
        </SubmitButton>
      )}
    </div>
  );
}

function NotificationRow({
  notification: { title, body, link, isRead, createdAt },
  onOpen,
}: {
  notification: RouterOutputs["notification"]["list"]["items"][number];
  onOpen: () => void;
}) {
  const t = useTranslations("bell");
  const locale = useLocale();
  const className = cn(
    "flex flex-col gap-1 rounded-lg border p-4 text-start",
    isRead ? "bg-card" : "bg-sage",
  );
  // Written in the language they had then, which may not be the one of the page.
  const content = (
    <>
      <span className="flex items-start justify-between gap-3">
        <span dir="auto" className="min-w-0 font-bold break-words">
          {title}
        </span>
        {!isRead && (
          <span className="shrink-0 text-xs font-bold text-primary">
            {t("new")}
          </span>
        )}
      </span>
      <span dir="auto" className="text-sm break-words">
        {body}
      </span>
      <time
        dateTime={createdAt.toISOString()}
        className="text-[0.8125rem] text-muted-foreground"
      >
        {formatDateTime(createdAt, locale)}
      </time>
    </>
  );
  return link ? (
    <Link
      href={link}
      onClick={onOpen}
      className={cn(
        className,
        "outline-none hover:border-primary focus-visible:ring-2 focus-visible:ring-ring",
      )}
    >
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}
