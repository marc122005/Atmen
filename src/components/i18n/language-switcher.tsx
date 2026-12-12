import { useLocale } from "next-intl";

import { Button } from "~/components/ui/button";
import { setLocale } from "~/i18n/actions";
import { LOCALE_NAMES, TEXT_DIRECTION } from "~/i18n/config";

/** Switches to the other language. A plain form, so it works before JavaScript loads. */
export function LanguageSwitcher() {
  const next = useLocale() === "ar" ? "en" : "ar";

  return (
    <form action={setLocale.bind(null, next)}>
      <Button
        type="submit"
        variant="outline"
        lang={next}
        dir={TEXT_DIRECTION[next]}
      >
        {LOCALE_NAMES[next]}
      </Button>
    </form>
  );
}
