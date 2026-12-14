import { Check } from "lucide-react";
import { useTranslations } from "next-intl";

import { Card } from "~/components/ui/card";
import { type Action, can } from "~/server/lib/permissions";

const ROLES = ["PATIENT", "DOCTOR", "CLINIC_OWNER", "ADMIN"] as const;

/** Read from the real permissions, so it can't say something else than the server does. */
const ROWS = [
  ["ownRecords", "records:export"],
  ["sharedRecords", "consents:request"],
  ["registerPatients", "clinic-patients:manage"],
  ["manageMembers", "members:manage"],
  ["approveLicenses", "licenses:review"],
  ["manageUsers", "users:manage"],
] as const satisfies [string, Action][];

export function RoleTable() {
  const t = useTranslations("adminUsers.permissions");
  const tRoles = useTranslations("adminUsers.role");
  return (
    <Card className="gap-4 px-4 sm:px-5.5">
      <h2 className="text-lg">{t("title")}</h2>
      {/* It scrolls on a phone, so the keyboard has to reach it. */}
      <div
        role="region"
        aria-label={t("title")}
        tabIndex={0}
        className="overflow-x-auto rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <table className="w-full text-sm">
          <thead className="text-xs text-muted-foreground uppercase">
            <tr className="*:px-2 *:pb-3 *:font-semibold">
              <th scope="col" className="text-start">
                {t("permission")}
              </th>
              {ROLES.map((role) => (
                <th key={role} scope="col" className="text-center">
                  {tRoles(role)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {ROWS.map(([name, action]) => (
              <tr key={name} className="*:px-2 *:py-3">
                <th scope="row" className="text-start font-normal">
                  {t(name)}
                </th>
                {ROLES.map((role) => (
                  <td key={role} className="text-center">
                    {can(role, action) ? (
                      <Check
                        role="img"
                        aria-label={t("yes")}
                        className="mx-auto size-4 text-primary"
                      />
                    ) : (
                      <span className="text-muted-foreground">
                        <span aria-hidden>—</span>
                        <span className="sr-only">{t("no")}</span>
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
