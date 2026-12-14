"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { TaskSheet } from "~/components/clinic-tasks/task-sheet";
import {
  PortalSearch,
  usePortalSearch,
} from "~/components/portal/portal-search";
import { CardPlaceholder } from "~/components/settings/settings-card";
import { Avatar, AvatarFallback } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { TEXT_DIRECTION } from "~/i18n/config";
import { formatShortDay } from "~/lib/format";
import { getInitials } from "~/lib/initials";
import { fromCairoLocal, toCairo } from "~/lib/time";
import { TASK_COLUMNS } from "~/schemas/clinic-task";
import { type RouterOutputs, useTRPC } from "~/trpc/react";
import type { TaskStatus } from "../../../generated/prisma/enums";

export type TaskBoardData = RouterOutputs["clinicTask"]["board"];
export type Task = TaskBoardData["tasks"][number];

const PRIORITY_LOOK = {
  LOW: "secondary",
  MEDIUM: "warning",
  HIGH: "destructive",
} as const;

const EVERYONE = "EVERYONE";
const NOBODY = "NOBODY";

/** What the team has to do. A card is dragged to another column, or opened to change it. */
export function TaskBoard() {
  const t = useTranslations("clinicTasks");
  const tPages = useTranslations("portals.clinic");
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const filterId = useId();
  const dir = TEXT_DIRECTION[useLocale()];
  const { text, setText } = usePortalSearch();
  const [person, setPerson] = useState(EVERYONE);
  /** An open task, or the column for a new one. */
  const [opened, setOpened] = useState<Task | TaskStatus | null>(null);

  // The next page with a search starts empty.
  useEffect(() => () => setText(""), [setText]);

  const board = trpc.clinicTask.board.queryOptions(undefined, {
    // Others move them too.
    staleTime: 0,
  });
  const { data, isError, refetch } = useQuery(board);
  const reload = () =>
    queryClient.invalidateQueries({ queryKey: trpc.clinicTask.pathKey() });
  const move = useMutation(
    trpc.clinicTask.move.mutationOptions({
      // The card moves at once, and goes back when it isn't saved (UI-13).
      onMutate: async ({ taskId, status }) => {
        await queryClient.cancelQueries({ queryKey: board.queryKey });
        const before = queryClient.getQueryData(board.queryKey);
        queryClient.setQueryData(
          board.queryKey,
          (old) =>
            old && {
              ...old,
              tasks: old.tasks.map((task) =>
                task.id === taskId
                  ? {
                      ...task,
                      status,
                      completedAt: status === "DONE" ? new Date() : null,
                    }
                  : task,
              ),
            },
        );
        return { before };
      },
      onError: (_error, _move, context) =>
        queryClient.setQueryData(board.queryKey, context?.before),
      onSettled: reload,
    }),
  );

  const search = text.trim().toLowerCase();
  const shown = data?.tasks.filter(
    ({ title, assigneeId }) =>
      title.toLowerCase().includes(search) &&
      (person === EVERYONE || (assigneeId ?? NOBODY) === person),
  );
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-xs font-bold tracking-wide text-primary uppercase">
            {tPages("tasks")}
          </p>
          <h1 className="text-4xl tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground">{t("intro")}</p>
        </div>
        <Button size="lg" disabled={!data} onClick={() => setOpened("TODO")}>
          <Plus aria-hidden />
          {t("new")}
        </Button>
      </div>
      {/* On phones the header has no room for it. */}
      <PortalSearch portal="clinic" className="sm:hidden" />
      {data && (
        <div className="flex max-w-xs flex-col gap-2">
          <Label htmlFor={filterId}>{t("filter")}</Label>
          <Select dir={dir} value={person} onValueChange={setPerson}>
            <SelectTrigger id={filterId} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              <SelectItem value={EVERYONE}>{t("everyone")}</SelectItem>
              <SelectItem value={NOBODY}>{t("nobody")}</SelectItem>
              {data.members.map(({ id, name }) => (
                <SelectItem key={id} value={id}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      {move.isError && <AuthAlert>{t("moveFailed")}</AuthAlert>}
      {!shown ? (
        <Card className="px-5.5">
          <CardPlaceholder
            rows={5}
            isError={isError}
            onRetry={() => void refetch()}
          />
        </Card>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-3">
          {TASK_COLUMNS.map((status) => (
            <Column
              key={status}
              status={status}
              tasks={shown.filter((task) => task.status === status)}
              onOpen={setOpened}
              onMoveHere={(taskId) => {
                const task = data?.tasks.find(({ id }) => id === taskId);
                if (task && task.status !== status)
                  move.mutate({ taskId, status });
              }}
            />
          ))}
        </div>
      )}
      {opened && data && (
        <TaskSheet
          task={typeof opened === "string" ? null : opened}
          status={typeof opened === "string" ? opened : opened.status}
          members={data.members}
          onClose={() => setOpened(null)}
          onSaved={async () => {
            await reload();
            setOpened(null);
          }}
        />
      )}
    </div>
  );
}

function Column({
  status,
  tasks,
  onOpen,
  onMoveHere,
}: {
  status: TaskStatus;
  tasks: Task[];
  onOpen: (opened: Task | TaskStatus) => void;
  onMoveHere: (taskId: string) => void;
}) {
  const t = useTranslations("clinicTasks");
  const id = useId();
  const [isOver, setIsOver] = useState(false);
  return (
    <section
      aria-labelledby={id}
      onDragOver={(event) => {
        event.preventDefault();
        setIsOver(true);
      }}
      onDragLeave={({ currentTarget, relatedTarget }) => {
        // Not when it only moves over a card in here.
        if (!currentTarget.contains(relatedTarget as Node | null))
          setIsOver(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setIsOver(false);
        onMoveHere(event.dataTransfer.getData("text/plain"));
      }}
      className={cn(
        "flex min-w-0 flex-col gap-2.5 rounded-lg border border-transparent bg-secondary p-3.5",
        isOver && "border-primary",
      )}
    >
      <div className="flex items-center justify-between gap-2 px-1 pb-1">
        <h2 id={id} className="text-base">
          {t(`status.${status}`)}
        </h2>
        <span className="rounded-full bg-card px-2.5 py-0.5 text-xs font-semibold">
          {tasks.length}
        </span>
      </div>
      {tasks.length > 0 && (
        <ul className="flex flex-col gap-2.5">
          {tasks.map((task) => (
            <TaskCard key={task.id} task={task} onOpen={() => onOpen(task)} />
          ))}
        </ul>
      )}
      <Button
        variant="ghost"
        aria-label={t("addTo", { column: t(`status.${status}`) })}
        onClick={() => onOpen(status)}
      >
        <Plus aria-hidden />
        {t("add")}
      </Button>
    </section>
  );
}

function TaskCard({ task, onOpen }: { task: Task; onOpen: () => void }) {
  const t = useTranslations("clinicTasks");
  const locale = useLocale();
  const { id, title, status, priority, assigneeName, dueOn, completedAt } =
    task;
  const isDone = status === "DONE";
  const isLate = !isDone && dueOn !== null && dueOn < toCairo(new Date()).date;
  const day = dueOn && formatShortDay(fromCairoLocal(dueOn, "12:00"), locale);
  const when =
    isDone && completedAt
      ? t("doneOn", { date: formatShortDay(completedAt, locale) })
      : day && (isLate ? t("late", { date: day }) : day);
  return (
    <li
      draggable
      onDragStart={({ dataTransfer }) => {
        dataTransfer.setData("text/plain", id);
        dataTransfer.effectAllowed = "move";
      }}
    >
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full cursor-pointer flex-col gap-2.5 rounded-md border bg-card px-3.5 py-3 text-start outline-none hover:border-primary focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="font-bold break-words">
          <bdi>{title}</bdi>
        </span>
        <span className="flex items-center gap-2 text-[0.8125rem] text-muted-foreground">
          {assigneeName && (
            <Avatar className="size-7">
              <AvatarFallback aria-hidden className="text-xs">
                {getInitials(assigneeName)}
              </AvatarFallback>
            </Avatar>
          )}
          <span className="min-w-0 flex-1 break-words">
            {assigneeName && <bdi className="sr-only">{assigneeName}</bdi>}
            <span className={cn(isLate && "font-semibold text-destructive")}>
              {when}
            </span>
          </span>
          {!isDone && (
            <Badge variant={PRIORITY_LOOK[priority]}>
              {t(`priority.${priority}`)}
            </Badge>
          )}
        </span>
      </button>
    </li>
  );
}
