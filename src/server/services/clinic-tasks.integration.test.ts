import { beforeEach, describe, expect, it } from "vitest";

import { saveTaskSchema } from "~/schemas/clinic-task";
import { db } from "~/server/db";
import { createClinicDb } from "~/server/lib/clinic-db";
import {
  getTaskBoard,
  moveTask,
  removeTask,
  saveTask,
} from "~/server/services/clinic-tasks";
import { createTestClinic } from "~/server/test/clinics";
import { setupTestDatabase } from "~/server/test/database";

setupTestDatabase();

type Clinic = Awaited<ReturnType<typeof createTestClinic>>;
let a: Clinic;
let b: Clinic;

const contextOf = ({ clinicId, ownerId }: Clinic) => ({
  actor: {
    actorUserId: ownerId,
    actorRole: "CLINIC_OWNER" as const,
    ip: null,
    userAgent: null,
  },
  clinicId,
  clinicDb: createClinicDb(clinicId),
});
const details = (changes: object = {}) =>
  saveTaskSchema.parse({
    taskId: null,
    title: "Order ECG paper",
    description: "",
    status: "TODO",
    priority: "HIGH",
    assigneeId: a.memberId,
    dueOn: "2026-12-20",
    ...changes,
  });
const getTasks = async (clinic = a) =>
  (await getTaskBoard(contextOf(clinic))).tasks;

beforeEach(async () => {
  a = await createTestClinic("a");
  b = await createTestClinic("b");
  await db.clinicTask.deleteMany({ where: { clinicId: a.clinicId } });
});

describe("the board", () => {
  it("keeps a task, with who does it and when", async () => {
    await saveTask(contextOf(a), details());
    const [task] = await getTasks();
    expect(task).toMatchObject({
      title: "Order ECG paper",
      status: "TODO",
      priority: "HIGH",
      assigneeName: "Owner a",
      dueOn: "2026-12-20",
      completedAt: null,
    });
    await saveTask(
      contextOf(a),
      details({
        taskId: task!.id,
        title: "Order gel",
        assigneeId: null,
        dueOn: "",
      }),
    );
    expect(await getTasks()).toMatchObject([
      { title: "Order gel", assigneeId: null, dueOn: null },
    ]);
  });

  it("remembers when a task was done, and forgets it when it comes back", async () => {
    await saveTask(contextOf(a), details());
    const { id: taskId } = (await getTasks())[0]!;
    const move = async (status: "IN_PROGRESS" | "DONE") => {
      await moveTask(contextOf(a), { taskId, status });
      return (await getTasks())[0]!;
    };
    expect((await move("IN_PROGRESS")).completedAt).toBeNull();
    const { completedAt } = await move("DONE");
    expect(completedAt).toBeInstanceOf(Date);
    expect((await move("DONE")).completedAt).toEqual(completedAt);
    expect((await move("IN_PROGRESS")).completedAt).toBeNull();
  });

  it("leaves out what was done long ago", async () => {
    await saveTask(contextOf(a), details({ status: "DONE" }));
    expect(await getTasks()).toHaveLength(1);
    await db.clinicTask.updateMany({
      where: { clinicId: a.clinicId },
      data: { completedAt: new Date("2026-01-01") },
    });
    expect(await getTasks()).toEqual([]);
  });

  it("gives nothing new to someone who left", async () => {
    await saveTask(contextOf(a), details());
    const { id: taskId } = (await getTasks())[0]!;
    await db.clinicMember.update({
      where: { id: a.memberId },
      data: { status: "REMOVED" },
    });
    await expect(saveTask(contextOf(a), details())).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    // What they had can still be changed.
    await saveTask(contextOf(a), details({ taskId, title: "Still theirs" }));
  });

  it("stays in its clinic (AUTHZ-06)", async () => {
    await saveTask(contextOf(a), details());
    const { id: taskId } = (await getTasks())[0]!;
    const other = contextOf(b);
    const hidden = { code: "NOT_FOUND" };
    expect((await getTasks(b)).map(({ id }) => id)).toEqual([b.taskId]);
    await expect(
      moveTask(other, { taskId, status: "DONE" }),
    ).rejects.toMatchObject(hidden);
    await expect(removeTask(other, taskId)).rejects.toMatchObject(hidden);
    await expect(
      saveTask(other, details({ taskId, assigneeId: null })),
    ).rejects.toMatchObject(hidden);
    // Nor someone who works in another one.
    await expect(saveTask(other, details())).rejects.toMatchObject(hidden);
    await removeTask(contextOf(a), taskId);
    expect(await getTasks()).toEqual([]);
  });
});
