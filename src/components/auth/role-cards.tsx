"use client";

import { cn } from "cn";
import { useLocale, useTranslations } from "next-intl";

import { RadioGroup, RadioGroupItem } from "~/components/ui/radio-group";
import { TEXT_DIRECTION } from "~/i18n/config";
import { type AccountType, accountTypeSchema } from "~/schemas/auth";

const LOOKS = {
  /** On the green sign-in panel. */
  panel: {
    group: "gap-2.5",
    card: "items-center rounded-lg border-white/25 bg-white/10 px-4 py-3 has-data-[state=checked]:bg-white has-data-[state=checked]:text-primary has-focus-visible:ring-white has-focus-visible:ring-offset-primary",
    about: "text-xs",
    radio:
      "order-last border-white bg-transparent data-[state=checked]:border-primary focus-visible:ring-0",
  },
  /** On the sign-up page. */
  page: {
    group: "gap-3 sm:grid-cols-3",
    card: "items-start rounded-xl bg-card p-4.5 has-data-[state=checked]:border-primary has-data-[state=checked]:bg-sage has-data-[state=checked]:ring-1 has-data-[state=checked]:ring-primary has-focus-visible:ring-2 has-focus-visible:ring-ring",
    about: "text-[0.8125rem] text-muted-foreground",
    radio: "order-last mt-1 border-muted-foreground focus-visible:ring-0",
  },
};

export function RoleCards({
  look,
  label,
  describe,
  value,
  onChange,
}: {
  look: keyof typeof LOOKS;
  label: string;
  describe: (type: AccountType) => string;
  value: AccountType;
  onChange: (type: AccountType) => void;
}) {
  const t = useTranslations("auth.accountTypes");
  const locale = useLocale();
  const styles = LOOKS[look];

  return (
    <RadioGroup
      dir={TEXT_DIRECTION[locale]}
      aria-label={label}
      value={value}
      onValueChange={(type) => onChange(accountTypeSchema.parse(type))}
      className={styles.group}
    >
      {accountTypeSchema.options.map((type) => (
        <label
          key={type}
          className={cn(
            "flex cursor-pointer justify-between gap-3 border transition-colors has-focus-visible:ring-2 has-focus-visible:ring-offset-2",
            styles.card,
          )}
        >
          <RadioGroupItem value={type} className={styles.radio} />
          <span className="flex flex-col gap-0.5">
            <span className="font-bold">{t(type)}</span>
            <span className={styles.about}>{describe(type)}</span>
          </span>
        </label>
      ))}
    </RadioGroup>
  );
}
