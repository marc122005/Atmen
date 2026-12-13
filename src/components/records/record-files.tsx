"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { FileUpload } from "~/components/forms/file-upload";
import { Button } from "~/components/ui/button";
import type { FileKind } from "~/schemas/file";
import { MAX_RECORD_FILES } from "~/schemas/medical-record";

type Place = { key: number; fileId: string };

/** There is always one empty place for the next file, up to the limit. One upload at a time. */
export function RecordFiles({
  kind,
  a11y,
  onChange,
  onBusyChange,
}: {
  kind: FileKind;
  a11y: Pick<
    React.ComponentProps<typeof FileUpload>,
    "id" | "aria-invalid" | "aria-describedby"
  >;
  onChange: (fileIds: string[]) => void;
  onBusyChange: (isBusy: boolean) => void;
}) {
  const t = useTranslations("records.form");
  const [places, setPlaces] = useState<Place[]>([{ key: 0, fileId: "" }]);
  const [busyKey, setBusyKey] = useState<number | null>(null);

  const save = (next: Place[]) => {
    const hasRoom =
      next.length < MAX_RECORD_FILES && next.every(({ fileId }) => fileId);
    const nextKey = Math.max(...places.map(({ key }) => key)) + 1;
    setPlaces(hasRoom ? [...next, { key: nextKey, fileId: "" }] : next);
    onChange(next.flatMap(({ fileId }) => fileId || []));
  };

  return (
    <div className="flex flex-col gap-2">
      {places.map(({ key, fileId }, index) => (
        <div key={key} className="flex items-center gap-1">
          <div
            inert={busyKey !== null && busyKey !== key}
            className="min-w-0 flex-1"
          >
            <FileUpload
              {...(index === places.length - 1 && a11y)}
              kind={kind}
              value={fileId}
              onChange={(value) =>
                save(
                  places.map((place) =>
                    place.key === key ? { key, fileId: value } : place,
                  ),
                )
              }
              onBusyChange={(isBusy) => {
                setBusyKey(isBusy ? key : null);
                onBusyChange(isBusy);
              }}
            />
          </div>
          {fileId && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={busyKey !== null}
              aria-label={t("removeFile", { number: index + 1 })}
              onClick={() => save(places.filter((place) => place.key !== key))}
            >
              <X aria-hidden />
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}
