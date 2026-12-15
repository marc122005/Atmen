import { beforeEach, describe, expect, it, vi } from "vitest";

import { ACCOUNT_TYPE_HEADER } from "~/lib/constants";
import { daysAfter, fromCairoLocal, toCairo, weekdayOf } from "~/lib/time";
import { createCaller } from "~/server/api/root";
import { auth } from "~/server/auth";
import { db } from "~/server/db";
import { createClinicDb } from "~/server/lib/clinic-db";
import { sendEmail } from "~/server/lib/email";
import { clearAttempts, MAX_ATTEMPTS } from "~/server/lib/ratelimit";
import {
  answerInvitation,
  createStaffAccount,
  findInvitation,
  listOwnInvitations,
} from "~/server/services/clinic-invitations";
import {
  assignRoom,
  cancelInvitation,
  getTeam,
  inviteMember,
  removeMember,
} from "~/server/services/clinic-members";
import { listNotifications } from "~/server/services/notifications";
import { createTestClinic } from "~/server/test/clinics";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor, createTestPatient } from "~/server/test/people";

vi.mock("~/server/lib/email", () => ({ sendEmail: vi.fn() }));
setupTestDatabase();

const NOT_FOUND = { code: "NOT_FOUND" };
const FROM = { ip: null, userAgent: null };
const PASSWORD = "correct horse";

type Clinic = Awaited<ReturnType<typeof createTestClinic>>;
let a: Clinic;
let b: Clinic;
let doctor: Awaited<ReturnType<typeof createTestDoctor>>;

const contextOf = ({ clinicId, ownerId }: Clinic) => ({
  actor: { actorUserId: ownerId, actorRole: "CLINIC_OWNER" as const, ...FROM },
  clinicId,
  clinicDb: createClinicDb(clinicId),
  role: "CLINIC_OWNER" as const,
});

beforeEach(async () => {
  vi.mocked(sendEmail).mockReset();
  clearAttempts();
  a = await createTestClinic("a");
  b = await createTestClinic("b");
  doctor = await createTestDoctor("dr-one");
});

/** Sends an invitation, and reads its token from the email. */
async function invite(
  clinic: Clinic,
  email: string,
  memberRole: "DOCTOR" | "STAFF",
) {
  await inviteMember(contextOf(clinic), { email, memberRole });
  const { link } = vi.mocked(sendEmail).mock.lastCall![0];
  return new URL(link).pathname.split("/").at(-1)!;
}

async function joinAsDoctor(clinic: Clinic) {
  const token = await invite(clinic, "dr-one@example.test", "DOCTOR");
  await answerInvitation(doctor.actor, { token }, true);
  return db.clinicMember.findFirstOrThrow({
    where: { clinicId: clinic.clinicId, userId: doctor.userId },
  });
}

describe("inviting a doctor", () => {
  it("makes them a member of that clinic only, once", async () => {
    const token = await invite(a, "dr-one@example.test", "DOCTOR");
    expect(await findInvitation(token)).toMatchObject({
      memberRole: "DOCTOR",
      clinic: { nameEn: "a" },
      hasAccount: true,
    });
    const saved = await db.clinicInvitation.findFirstOrThrow();
    expect(JSON.stringify(saved)).not.toContain(token);

    await answerInvitation(doctor.actor, { token }, true);
    const team = await getTeam(contextOf(a));
    expect(team.doctors).toMatchObject([{ name: "dr-one", isVerified: true }]);
    expect(team.invitations).toMatchObject([
      { email: "dr-one@example.test", status: "ACCEPTED" },
    ]);
    expect((await getTeam(contextOf(b))).doctors).toEqual([]);
    expect(await db.auditLog.count({ where: { action: "ROLE_CHANGED" } })).toBe(
      1,
    );

    expect(await findInvitation(token)).toBeNull();
    await expect(
      answerInvitation(doctor.actor, { token }, true),
    ).rejects.toMatchObject(NOT_FOUND);
    await expect(
      inviteMember(contextOf(a), {
        email: "dr-one@example.test",
        memberRole: "DOCTOR",
      }),
    ).rejects.toMatchObject({ message: "ALREADY_MEMBER" });
  });

  it("only works for the invited person, with the right kind of account", async () => {
    const other = await createTestDoctor("dr-two");
    const token = await invite(a, "dr-one@example.test", "DOCTOR");
    await expect(
      answerInvitation(other.actor, { token }, true),
    ).rejects.toMatchObject(NOT_FOUND);
    const patient = await createTestPatient("pat");
    const wrongRole = await invite(a, "pat@example.test", "DOCTOR");
    await expect(
      answerInvitation(patient.actor, { token: wrongRole }, true),
    ).rejects.toMatchObject(NOT_FOUND);
    // Neither used it up.
    await answerInvitation(doctor.actor, { token }, true);
  });

  it("stops when it is too old, cancelled or replaced", async () => {
    const first = await invite(a, "dr-one@example.test", "DOCTOR");
    const second = await invite(a, "dr-one@example.test", "DOCTOR");
    expect(await findInvitation(first)).toBeNull();
    const { id } = await db.clinicInvitation.findFirstOrThrow();
    await expect(cancelInvitation(contextOf(b), id)).rejects.toMatchObject(
      NOT_FOUND,
    );
    expect(await findInvitation(second)).not.toBeNull();
    await db.clinicInvitation.update({
      where: { id },
      data: { expiresAt: daysAfter(new Date(), -1) },
    });
    expect(await findInvitation(second)).toBeNull();
    await cancelInvitation(contextOf(a), id);
    expect(await db.clinicInvitation.count()).toBe(0);
  });

  it("isn't kept when the email fails, and has a limit for each address", async () => {
    vi.mocked(sendEmail).mockRejectedValueOnce(new Error("down"));
    const send = () => invite(a, "new@example.test", "DOCTOR");
    await expect(send()).rejects.toThrow("down");
    expect(await db.clinicInvitation.count()).toBe(0);
    for (let sent = 1; sent < MAX_ATTEMPTS; sent++) await send();
    await expect(send()).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });
});

describe("a doctor's answer from their own account", () => {
  const send = (clinic = a) =>
    inviteMember(contextOf(clinic), {
      email: "dr-one@example.test",
      memberRole: "DOCTOR",
    });
  const told = async (userId: string) =>
    (await listNotifications(userId, { limit: 20 })).items;
  const countMembers = () =>
    db.clinicMember.count({ where: { userId: doctor.userId } });

  beforeEach(() => db.user.updateMany({ data: { locale: "en" } }));

  it("is asked for in the app and by email, and nobody joins before it", async () => {
    await send();
    expect(vi.mocked(sendEmail).mock.lastCall![0]).toMatchObject({
      to: "dr-one@example.test",
      template: "clinicInvitation",
    });
    expect(await told(doctor.userId)).toMatchObject([
      { body: expect.stringContaining("a") as string, link: "/doctor" },
    ]);
    expect(await listOwnInvitations(doctor.actor)).toMatchObject([
      { clinic: { nameEn: "a" } },
    ]);
    expect(await countMembers()).toBe(0);
    expect((await getTeam(contextOf(a))).invitations).toMatchObject([
      { status: "PENDING", answeredAt: null },
    ]);
  });

  it("makes them a member when it is yes, and tells the clinic", async () => {
    await send();
    const [invitation] = await listOwnInvitations(doctor.actor);
    const key = { invitationId: invitation!.id };
    await answerInvitation(doctor.actor, key, true);
    expect((await getTeam(contextOf(a))).doctors).toMatchObject([
      { name: "dr-one" },
    ]);
    expect(await told(a.ownerId)).toMatchObject([
      {
        title: "A doctor joined your clinic",
        body: expect.stringContaining("dr-one") as string,
        link: "/clinic/doctors",
      },
    ]);
    expect(await listOwnInvitations(doctor.actor)).toEqual([]);
    // One answer only.
    await expect(
      answerInvitation(doctor.actor, key, false),
    ).rejects.toMatchObject(NOT_FOUND);
    expect(await countMembers()).toBe(1);
  });

  it("makes nobody a member when it is no, tells the clinic, and stays on its list", async () => {
    const token = await invite(a, "dr-one@example.test", "DOCTOR");
    const [invitation] = await listOwnInvitations(doctor.actor);
    await answerInvitation(
      doctor.actor,
      { invitationId: invitation!.id },
      false,
    );
    expect(await countMembers()).toBe(0);
    expect(await told(a.ownerId)).toMatchObject([
      {
        title: "A doctor declined your invitation",
        link: "/clinic/doctors",
      },
    ]);
    expect((await getTeam(contextOf(a))).invitations).toMatchObject([
      { status: "REJECTED", answeredAt: expect.any(Date) as Date },
    ]);
    // The link in the email doesn't work any more either.
    expect(await findInvitation(token)).toBeNull();
    await expect(
      answerInvitation(doctor.actor, { token }, true),
    ).rejects.toMatchObject(NOT_FOUND);

    // The clinic can ask again, and still sees the first answer.
    await send();
    expect(
      (await getTeam(contextOf(a))).invitations.map(({ status }) => status),
    ).toEqual(["PENDING", "REJECTED"]);
    const { id } = await db.clinicInvitation.findFirstOrThrow({
      where: { status: "REJECTED" },
    });
    await expect(cancelInvitation(contextOf(a), id)).rejects.toMatchObject(
      NOT_FOUND,
    );
  });

  it("can't be given by anyone else, nor when it is too late (TEST-02)", async () => {
    const other = await createTestDoctor("dr-two");
    await send();
    expect(await listOwnInvitations(other.actor)).toEqual([]);
    const { id: invitationId } = await db.clinicInvitation.findFirstOrThrow();
    for (const accept of [true, false])
      await expect(
        answerInvitation(other.actor, { invitationId }, accept),
      ).rejects.toMatchObject(NOT_FOUND);

    await db.clinicInvitation.updateMany({
      data: { expiresAt: daysAfter(new Date(), -1) },
    });
    expect(await listOwnInvitations(doctor.actor)).toEqual([]);
    await expect(
      answerInvitation(doctor.actor, { invitationId }, true),
    ).rejects.toMatchObject(NOT_FOUND);
    expect(
      await db.clinicMember.count({ where: { memberRole: "DOCTOR" } }),
    ).toBe(0);
  });

  it("counts once, when yes and no come at the same moment", async () => {
    await send();
    const { id: invitationId } = await db.clinicInvitation.findFirstOrThrow();
    const answers = await Promise.allSettled(
      [true, false].map((accept) =>
        answerInvitation(doctor.actor, { invitationId }, accept),
      ),
    );
    expect(answers.filter(({ status }) => status === "fulfilled")).toHaveLength(
      1,
    );
    const { status } = await db.clinicInvitation.findFirstOrThrow();
    expect(await countMembers()).toBe(status === "ACCEPTED" ? 1 : 0);
  });

  it("is asked for once, when the clinic sends two at the same moment", async () => {
    await Promise.allSettled([send(), send()]);
    expect(
      await db.clinicInvitation.count({ where: { status: "PENDING" } }),
    ).toBe(1);
  });

  it("isn't asked for in the app of someone who is no doctor", async () => {
    const patient = await createTestPatient("pat");
    await invite(a, "pat@example.test", "DOCTOR");
    expect(await told(patient.userId)).toEqual([]);
  });
});

describe("inviting staff", () => {
  it("is how they get an account", async () => {
    const token = await invite(a, "desk@example.test", "STAFF");
    expect(await findInvitation(token)).toMatchObject({ hasAccount: false });
    const account = {
      token,
      name: "Front Desk",
      password: PASSWORD,
      agreesToTerms: true,
      locale: "en",
    } as const;
    await createStaffAccount(account, FROM);
    expect(
      await db.user.findUniqueOrThrow({
        where: { email: "desk@example.test" },
        include: { clinicMemberships: true },
      }),
    ).toMatchObject({
      role: "CLINIC_STAFF",
      status: "APPROVED",
      twoFactorEnabled: false,
      clinicMemberships: [
        { clinicId: a.clinicId, memberRole: "STAFF", status: "ACTIVE" },
      ],
    });
    const { user } = await auth.api.signInEmail({
      body: { email: "desk@example.test", password: PASSWORD },
      headers: { [ACCOUNT_TYPE_HEADER]: "CLINIC" },
    });
    expect(user.name).toBe("Front Desk");
    await expect(createStaffAccount(account, FROM)).rejects.toMatchObject(
      NOT_FOUND,
    );
  });

  it("gives nobody an account from a doctor's invitation, or a second one", async () => {
    const account = {
      name: "Someone",
      password: PASSWORD,
      agreesToTerms: true,
      locale: "ar",
    } as const;
    const forDoctor = await invite(a, "new@example.test", "DOCTOR");
    await expect(
      createStaffAccount({ ...account, token: forDoctor }, FROM),
    ).rejects.toMatchObject(NOT_FOUND);
    const taken = await invite(a, "dr-one@example.test", "STAFF");
    await expect(
      createStaffAccount({ ...account, token: taken }, FROM),
    ).rejects.toMatchObject({ message: "HAS_ACCOUNT" });
  });

  it("makes one account from two invitations that are used at the same moment", async () => {
    const tokens = [
      await invite(a, "desk@example.test", "STAFF"),
      await invite(b, "desk@example.test", "STAFF"),
    ];
    const answers = await Promise.allSettled(
      tokens.map((token) =>
        createStaffAccount(
          {
            token,
            name: "Desk",
            password: PASSWORD,
            agreesToTerms: true,
            locale: "en",
          },
          FROM,
        ),
      ),
    );
    const refused = answers.filter(({ status }) => status === "rejected");
    expect(refused).toMatchObject([{ reason: { message: "HAS_ACCOUNT" } }]);
    expect(await db.user.count({ where: { email: "desk@example.test" } })).toBe(
      1,
    );
  });
});

describe("the team", () => {
  it("shows each doctor's room, hours and visits of today in this clinic", async () => {
    const member = await joinAsDoctor(a);
    await joinAsDoctor(b);
    const room = await db.room.create({
      data: { clinicId: a.clinicId, branchId: a.branchId, name: "Room 1" },
    });
    await assignRoom(contextOf(a), member.id, room.id);
    const { date } = toCairo(new Date());
    const rule = {
      doctorId: doctor.doctorId,
      visitType: "IN_CLINIC",
      weekday: weekdayOf(date),
      startTime: new Date("1970-01-01T09:00:00Z"),
      slotMinutes: 30,
      validFrom: new Date(date),
    } as const;
    await db.availabilityRule.createMany({
      data: [
        {
          ...rule,
          clinicId: a.clinicId,
          branchId: a.branchId,
          endTime: new Date("1970-01-01T11:00:00Z"),
        },
        {
          ...rule,
          clinicId: b.clinicId,
          branchId: b.branchId,
          startTime: new Date("1970-01-01T12:00:00Z"),
          endTime: new Date("1970-01-01T13:00:00Z"),
        },
      ],
    });
    await db.appointment.create({
      data: {
        doctorId: doctor.doctorId,
        clinicPatientId: a.clinicPatientId,
        clinicId: a.clinicId,
        branchId: a.branchId,
        bookedById: a.ownerId,
        visitType: "IN_CLINIC",
        status: "CONFIRMED",
        source: "CLINIC_DESK",
        startsAt: fromCairoLocal(date, "09:00"),
        endsAt: fromCairoLocal(date, "09:30"),
      },
    });
    expect((await getTeam(contextOf(a))).doctors).toMatchObject([
      {
        room: "Room 1",
        hours: [{ startTime: "09:00", endTime: "11:00" }],
        visitCount: 1,
        slotCount: 4,
      },
    ]);
    expect((await getTeam(contextOf(b))).doctors).toMatchObject([
      { room: null, visitCount: 0, slotCount: 2 },
    ]);
  });

  it("only takes rooms and members of the same clinic", async () => {
    const member = await joinAsDoctor(a);
    const { id: otherRoom } = await db.room.create({
      data: { clinicId: b.clinicId, branchId: b.branchId, name: "Room 1" },
    });
    await expect(
      assignRoom(contextOf(a), member.id, otherRoom),
    ).rejects.toMatchObject(NOT_FOUND);
    await expect(
      assignRoom(contextOf(b), member.id, otherRoom),
    ).rejects.toMatchObject({ code: "P2025" });
    await expect(removeMember(contextOf(b), member.id)).rejects.toMatchObject(
      NOT_FOUND,
    );
  });

  it("loses people who are removed, but never the owner", async () => {
    const member = await joinAsDoctor(a);
    expect(await removeMember(contextOf(a), member.id)).toEqual({
      bookedCount: 0,
    });
    expect((await getTeam(contextOf(a))).doctors).toEqual([]);
    await expect(removeMember(contextOf(a), a.memberId)).rejects.toMatchObject(
      NOT_FOUND,
    );
    // They can come back.
    expect((await joinAsDoctor(a)).id).toBe(member.id);
  });

  it("can only be changed by the owner", async () => {
    const token = await invite(a, "desk@example.test", "STAFF");
    await createStaffAccount(
      {
        token,
        name: "Desk",
        password: PASSWORD,
        agreesToTerms: true,
        locale: "en",
      },
      FROM,
    );
    const user = await db.user.update({
      where: { email: "desk@example.test" },
      data: { twoFactorEnabled: true },
    });
    const caller = createCaller({
      db,
      headers: new Headers(),
      session: {
        user,
        session: { userId: user.id, activeClinicId: a.clinicId },
      },
    } as unknown as Parameters<typeof createCaller>[0]);
    const FORBIDDEN = { code: "FORBIDDEN" };
    await expect(
      caller.clinicTeam.invite({
        email: "x@example.test",
        memberRole: "STAFF",
      }),
    ).rejects.toMatchObject(FORBIDDEN);
    await expect(
      caller.clinicTeam.remove({ memberId: a.memberId }),
    ).rejects.toMatchObject(FORBIDDEN);
    await invite(a, "secret@example.test", "DOCTOR");
    expect(await caller.clinicTeam.get()).toMatchObject({
      canManage: false,
      invitations: [],
    });
  });
});
