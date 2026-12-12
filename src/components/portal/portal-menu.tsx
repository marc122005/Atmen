"use client";

import { Menu } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "~/components/ui/sheet";

/** The sidebar on phones and tablets: slides in over the page. */
export function PortalMenu({ children }: { children: React.ReactNode }) {
  const t = useTranslations("portals");
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      <SheetTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          aria-label={t("openMenu")}
          className="lg:hidden"
        >
          <Menu aria-hidden />
        </Button>
      </SheetTrigger>
      <SheetContent
        side="left"
        closeLabel={t("closeMenu")}
        aria-describedby={undefined}
        className="w-72 gap-0 bg-card p-0"
        onClick={({ target }) => {
          if (target instanceof Element && target.closest("a"))
            setIsOpen(false);
        }}
      >
        <SheetTitle className="sr-only">{t("menu")}</SheetTitle>
        {children}
      </SheetContent>
    </Sheet>
  );
}
