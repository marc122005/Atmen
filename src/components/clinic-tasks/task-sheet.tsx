"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { AuthAlert } from "~/components/auth/auth-alert";
import type { Task, TaskBoardData } from "~/components/clinic-tasks/task-board";
import { ConfirmDialog } from "~/components/family/confirm-dialog";
import { FormField, TextField } from "~/components/forms/form-field";
import { SelectField } from "~/components/forms/select-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { RecordSheet } from "~/components/records/record-sheet";
import { Button } from "~/components/ui/button";
import { Textarea } from "~/components/ui/textarea";
import {
  TASK_COLUMNS,
  type TaskDetails,
  taskDetailsSchema,
} from "~/schemas/clinic-task";
import { useTRPC } from "~/trpc/react";
import { TaskPriority, type TaskStatus } from "../../../generated/prisma/enums";

/** A new task, or everything about one. */
export function TaskSheet({
  task,
  status,
  members,
  onClose,
  onSaved,
}: {
  task: Task | null;
  status: TaskStatus;
  members: TaskBoardData["members"];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const t = useTranslations("clinicTasks");
  const trpc = useTRPC();
  const [isRemoving, setIsRemoving] = useState(false);
  const save = useMutation(trpc.clinicTask.save.mutationOptions());
  const remove = useMutation(
    trpc.clinicTask.remove.mutationOptions({ onSuccess: onSaved }),
  );
  const { control, handleSubmit, formState } = useForm<TaskDetails>({
    resolver: zodResolver(taskDetailsSchema),
    defaultValues: {
      title: task?.title ?? "",
      description: task?.description ?? "",
      status,
      priority: task?.priority ?? "MEDIUM",
      assigneeId: task?.assigneeId ?? null,
      dueOn: task?.dueOn ?? "",
    },
  });
  // Someone who left can still have this task.
  const people = members.map(({ id, name }) => [id, name] as const);
  if (task?.assigneeId && !members.some(({ id }) => id === task.assigneeId))
    people.push([task.assigneeId, task.assigneeName ?? ""]);
  return (
    <RecordSheet
      title={t(task ? "edit" : "new")}
      description={t("formBody")}
      onClose={onClose}
    >
      <form
        noValidate
        onSubmit={handleSubmit(async (details) => {
          try {
            await save.mutateAsync({ taskId: task?.id ?? null, ...details });
          } catch {
            return; // Shown below, from `save.isError`.
          }
          await onSaved();
        })}
        className="flex flex-col gap-5"
      >
        <TextField
          control={control}
          name="title"
          maxLength={150}
          autoComplete="off"
          label={t("name")}
          error={t("nameError")}
        />
        <FormField
          control={control}
          name="description"
          label={t("description")}
          error={t("descriptionError")}
        >
          {({ field, a11y }) => (
            <Textarea
              {...field}
              {...a11y}
              value={field.value ?? ""}
              rows={3}
              maxLength={1_000}
            />
          )}
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            control={control}
            name="status"
            label={t("column")}
            error={t("chooseError")}
            choices={TASK_COLUMNS.map(
              (column) => [column, t(`status.${column}`)] as const,
            )}
          />
          <SelectField
            control={control}
            name="priority"
            label={t("priorityLabel")}
            error={t("chooseError")}
            choices={Object.values(TaskPriority).map(
              (priority) => [priority, t(`priority.${priority}`)] as const,
            )}
          />
          <SelectField
            control={control}
            name="assigneeId"
            label={t("assignee")}
            error={t("chooseError")}
            nothing={t("nobody")}
            choices={people}
          />
          <TextField
            control={control}
            name="dueOn"
            type="date"
            label={t("due")}
            error={t("dueError")}
          />
        </div>
        {save.isError && !formState.isSubmitting && (
          <AuthAlert>{t("failed")}</AuthAlert>
        )}
        <SubmitButton isSending={formState.isSubmitting}>
          {t("save")}
        </SubmitButton>
      </form>
      {task && (
        <Button
          variant="ghost"
          className="text-destructive"
          disabled={formState.isSubmitting}
          onClick={() => {
            remove.reset();
            setIsRemoving(true);
          }}
        >
          {t("remove")}
        </Button>
      )}
      {task && isRemoving && (
        <ConfirmDialog
          title={t("removeTitle")}
          body={t("removeBody", { name: task.title })}
          confirm={t("remove")}
          failed={remove.isError ? t("failed") : null}
          isSending={remove.isPending}
          onConfirm={() => remove.mutate({ taskId: task.id })}
          onClose={() => setIsRemoving(false)}
        />
      )}
    </RecordSheet>
  );
}
