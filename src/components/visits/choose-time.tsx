"use client";

import { useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { TimePicker } from "~/components/booking/time-picker";
import {
  placeOf,
  type Slot,
  useSlotTime,
} from "~/components/booking/use-slots";
import { SubmitButton } from "~/components/forms/submit-button";
import { RecordSheet } from "~/components/records/record-sheet";
import { toCairo } from "~/lib/time";

/** Another free time for a visit, with the same doctor in the same place. */
export function ChooseTime({
  visit,
  title,
  description,
  confirm,
  failed,
  isSending,
  onConfirm,
  onClose,
}: {
  visit: { doctorId: string; branchId: string | null };
  title: string;
  description: string;
  confirm: string;
  /** What went wrong the last time. */
  failed: string | null;
  isSending: boolean;
  onConfirm: (startsAt: Date) => void;
  onClose: () => void;
}) {
  const getTime = useSlotTime();
  const today = toCairo(new Date()).date;
  const [weekStart, setWeekStart] = useState(today);
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  return (
    <RecordSheet
      title={title}
      description={description}
      onClose={() => !isSending && onClose()}
    >
      <TimePicker
        doctorId={visit.doctorId}
        place={placeOf(visit)}
        today={today}
        weekStart={weekStart}
        day={day}
        slot={slot}
        onWeek={(start) => {
          setWeekStart(start);
          setDay(null);
          setSlot(null);
        }}
        onDay={(next) => {
          setDay(next);
          setSlot(null);
        }}
        onSlot={setSlot}
      />
      {slot && <p className="font-bold">{getTime(slot)}</p>}
      {failed && !isSending && <AuthAlert>{failed}</AuthAlert>}
      <SubmitButton
        type="button"
        isSending={isSending}
        disabled={isSending || !slot}
        onClick={() => slot && onConfirm(new Date(slot.startsAt))}
      >
        {confirm}
      </SubmitButton>
    </RecordSheet>
  );
}
