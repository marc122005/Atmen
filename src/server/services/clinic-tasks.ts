import "server-only";

import { TRPCError } from "@trpc/server";

import { daysAfter, fromCairoLocal, toCairo } from "~/lib/time";
import type { SavedTask, TaskMove } from "~/schemas/clinic-task";
import type { ClinicContext } from "~/server/services/clinic-settings";
import type { TaskStatus } from "../../../generated/prisma/enums";

/** How long a finished task stays on the board. */
const DONE_DAYS = 30;
const MAX_TASKS = 300;

const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });

/** The board of a clinic, and who a task can be given to. */
export async function getTaskBoard({ clinicDb }: ClinicContext) {
  const [tasks, members] = await Promise.all([
    clinicDb.clinicTask.findMany({
      where: {
        OR: [
          { status: { not: "DONE" } },
          { completedAt: { gte: daysAfter(new Date(), -DONE_DAYS) } },
        ],
      },
      orderBy: [
        { completedAt: { sort: "desc", nulls: "first" } },
        { dueAt: { sort: "asc", nulls: "last" } },
        { id: "asc" },
      ],
      take: MAX_TASKS,
      select: {
        id: true,
        title: true,
        description: true,
        status: true,
        priority: true,
        assigneeMemberId: true,
        dueAt: true,
        completedAt: true,
        assignee: { select: { user: { select: { name: true } } } },
      },
    }),
    clinicDb.clinicMember.findMany({
      where: { status: "ACTIVE" },
      orderBy: { id: "asc" },
      select: { id: true, user: { select: { name: true } } },
    }),
  ]);
  return {
    tasks: tasks.map(({ assignee, assigneeMemberId, dueAt, ...task }) => ({
      ...task,
      assigneeId: assigneeMemberId,
      assigneeName: assignee?.user.name ?? null,
      dueOn: dueAt && toCairo(dueAt).date,
    })),
    members: members.map(({ id, user }) => ({ id, name: user.name })),
  };
}

/** When it was finished. Moving it to the same column again doesn't change that. */
const getCompletedAt = (
  status: TaskStatus,
  old: { completedAt: Date | null } | null,
) => (status === "DONE" ? (old?.completedAt ?? new Date()) : null);

export async function saveTask(
  { actor, clinicId, clinicDb }: ClinicContext,
  { taskId, assigneeId, dueOn, description, ...details }: SavedTask,
): Promise<void> {
  const [old, assignee] = await Promise.all([
    taskId
      ? clinicDb.clinicTask.findUnique({
          where: { id: taskId },
          select: { completedAt: true, assigneeMemberId: true },
        })
      : null,
    assigneeId
      ? clinicDb.clinicMember.findUnique({
          where: { id: assigneeId },
          select: { status: true },
        })
      : null,
  ]);
  if (taskId && !old) throw notFound();
  // Someone who left keeps the tasks they had, and gets no new ones.
  if (
    assigneeId &&
    assignee?.status !== "ACTIVE" &&
    old?.assigneeMemberId !== assigneeId
  )
    throw notFound();
  const data = {
    ...details,
    description: description || null,
    assigneeMemberId: assigneeId,
    dueAt: dueOn ? fromCairoLocal(dueOn, "23:59") : null,
    completedAt: getCompletedAt(details.status, old),
  };
  if (taskId)
    await clinicDb.clinicTask.update({
      where: { id: taskId },
      data,
      select: { id: true },
    });
  else
    await clinicDb.clinicTask.create({
      data: { ...data, clinicId, createdById: actor.actorUserId! },
      select: { id: true },
    });
}

export async function moveTask(
  { clinicDb }: ClinicContext,
  { taskId, status }: TaskMove,
): Promise<void> {
  const old = await clinicDb.clinicTask.findUnique({
    where: { id: taskId },
    select: { completedAt: true },
  });
  if (!old) throw notFound();
  await clinicDb.clinicTask.update({
    where: { id: taskId },
    data: { status, completedAt: getCompletedAt(status, old) },
    select: { id: true },
  });
}

export async function removeTask(
  { clinicDb }: ClinicContext,
  taskId: string,
): Promise<void> {
  const { count } = await clinicDb.clinicTask.deleteMany({
    where: { id: taskId },
  });
  if (!count) throw notFound();
}
