import { useTranslations } from "next-intl";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "~/components/ui/sheet";

/** The panel that slides in over the timeline, to add or read a record. */
export function RecordSheet({
  title,
  description,
  onClose,
  children,
}: {
  title: React.ReactNode;
  description: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const t = useTranslations("records");
  return (
    <Sheet open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <SheetContent
        closeLabel={t("close")}
        className="w-full gap-6 overflow-y-auto p-6 sm:max-w-lg"
      >
        <div className="flex flex-col gap-1 pe-12">
          <SheetTitle className="text-xl font-extrabold tracking-tight break-words">
            {title}
          </SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </div>
        {children}
      </SheetContent>
    </Sheet>
  );
}
