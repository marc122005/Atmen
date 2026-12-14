import { BadgeCheck } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import type {
  Member,
  Team,
  TeamDoctor,
} from "~/components/clinic-team/team-screen";
import { SettingRow, SettingsCard } from "~/components/settings/settings-card";
import { Avatar, AvatarFallback } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { formatWeekday } from "~/lib/format";
import { getInitials } from "~/lib/initials";
import { WEEK } from "~/lib/time";

/** The days with the same hours, together: "Sunday, Tuesday" and "17:00–21:00". */
function groupHours(hours: TeamDoctor["hours"]) {
  const groups = new Map<string, Set<number>>();
  for (const { weekday, startTime, endTime } of hours) {
    const time = `${startTime}–${endTime}`;
    groups.set(time, (groups.get(time) ?? new Set()).add(weekday));
  }
  return [...groups].map(([time, days]) => ({
    time,
    days: WEEK.filter((day) => days.has(day)),
  }));
}

export function DoctorCard({
  doctor,
  onEdit,
}: {
  doctor: TeamDoctor;
  onEdit?: () => void;
}) {
  const t = useTranslations("clinicTeam");
  const tRecords = useTranslations("records");
  const locale = useLocale();
  const { specialty, visitCount, slotCount } = doctor;
  const name = tRecords("doctor", { name: doctor.name });
  const place = [
    specialty && (locale === "ar" ? specialty.nameAr : specialty.nameEn),
    doctor.room,
  ].filter(Boolean);
  const hours = groupHours(doctor.hours);

  return (
    <Card role="group" aria-label={name} className="h-full gap-4 px-5">
      <div className="flex items-start gap-3">
        <Avatar className="size-12">
          <AvatarFallback aria-hidden>
            {getInitials(doctor.name)}
          </AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="text-base break-words">{name}</h2>
            {doctor.isVerified && (
              <Badge>
                <BadgeCheck aria-hidden />
                {t("verified")}
              </Badge>
            )}
          </div>
          {place.length > 0 && (
            <p className="text-sm break-words text-muted-foreground">
              {place.join(" · ")}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-1 text-sm text-muted-foreground">
        {hours.length ? (
          hours.map(({ time, days }) => (
            <p key={time}>
              {days
                .map((day) => formatWeekday(day, locale))
                .join(locale === "ar" ? "، " : ", ")}{" "}
              · <bdi dir="ltr">{time}</bdi>
            </p>
          ))
        ) : (
          <p>{t("noHours")}</p>
        )}
      </div>
      <div className="mt-auto flex flex-col gap-1.5">
        <div className="flex justify-between gap-2 text-xs text-muted-foreground">
          <span>{t("today")}</span>
          <span>{t("visits", { count: visitCount, total: slotCount })}</span>
        </div>
        <div aria-hidden className="h-2 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary"
            style={{
              width: `${slotCount ? (visitCount / slotCount) * 100 : 0}%`,
            }}
          />
        </div>
      </div>
      {onEdit && (
        <Button
          variant="outline"
          aria-label={t("manageOne", { name })}
          onClick={onEdit}
        >
          {t("manage")}
        </Button>
      )}
    </Card>
  );
}

/** Everyone who isn't a doctor, such as the reception and the owner. */
export function StaffCard({
  staff,
  onEdit,
}: {
  staff: Team["staff"];
  onEdit?: (member: Member) => void;
}) {
  const t = useTranslations("clinicTeam");
  return (
    <SettingsCard title={t("staff.title")}>
      {staff.length ? (
        <ul className="flex flex-col gap-3 divide-y *:not-last:pb-3">
          {staff.map((person) => (
            <li key={person.id}>
              <SettingRow
                title={<bdi>{person.name}</bdi>}
                detail={[
                  t(`roles.${person.memberRole}`),
                  person.jobTitle,
                  person.room,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              >
                {onEdit && (
                  <Button
                    variant="outline"
                    aria-label={t("manageOne", { name: person.name })}
                    onClick={() => onEdit(person)}
                  >
                    {t("manage")}
                  </Button>
                )}
              </SettingRow>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">{t("staff.empty")}</p>
      )}
    </SettingsCard>
  );
}
