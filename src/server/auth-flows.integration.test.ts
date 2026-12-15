import { symmetricDecrypt } from "better-auth/crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { env } from "~/env";
import { SESSION_IDLE_SECONDS } from "~/lib/constants";
import { auth } from "~/server/auth";
import { db } from "~/server/db";
import { clearAttempts } from "~/server/lib/ratelimit";
import { changeUserRole, suspendUser } from "~/server/services/account";
import {
  findPatientIdByNationalId,
  getPatientIdentity,
} from "~/server/services/patient";
import type { SignInType } from "~/schemas/auth";
import * as signUpService from "~/server/services/sign-up";
import {
  catchEmails,
  createBrowser,
  getLinkPath,
  type SentEmail,
  signUpBody,
} from "~/server/test/auth-client";
import { setupTestDatabase } from "~/server/test/database";
import { deleteStoredFiles, uploadLicense } from "~/server/test/files";
import type { UserRole } from "../../generated/prisma/enums";

// Next.js only allows `after` inside a request. Here the task has already started.
vi.mock("next/server", () => ({ after: vi.fn() }));

setupTestDatabase();

const EMAIL = "person@example.test";
const PASSWORD = "correct horse";
const ACTOR = {
  actorUserId: null,
  actorRole: "ADMIN",
  ip: null,
  userAgent: null,
} as const;

let emails: SentEmail[];
beforeEach(() => {
  clearAttempts();
  emails = catchEmails();
});
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  await deleteStoredFiles();
});

const signUp = (changes: object = {}, browser = createBrowser()) =>
  browser.post(
    "/sign-up/email",
    signUpBody({ email: EMAIL, password: PASSWORD, ...changes }),
  );

const signIn = (
  browser = createBrowser(),
  changes: object = {},
  accountType: SignInType = "PATIENT",
) =>
  browser.signIn({ email: EMAIL, password: PASSWORD, ...changes }, accountType);

/** What each role chooses on the sign-in page. Admins have a page of their own. */
const TYPE_OF: Record<UserRole, SignInType> = {
  PATIENT: "PATIENT",
  DOCTOR: "DOCTOR",
  CLINIC_OWNER: "CLINIC",
  CLINIC_STAFF: "CLINIC",
  ADMIN: "ADMIN",
};

const findUser = () => db.user.findUniqueOrThrow({ where: { email: EMAIL } });

/** An account with a confirmed email. */
async function createAccount(role: UserRole = "PATIENT") {
  await signUp();
  return db.user.update({
    where: { email: EMAIL },
    data: { emailVerified: true, role },
  });
}

const readAudit = () =>
  db.auditLog.findMany({
    orderBy: { createdAt: "asc" },
    select: { action: true, actorUserId: true, actorRole: true },
  });

const doctorFields = async () => {
  const { id } = await db.specialty.create({
    data: { slug: "test", nameAr: "Test", nameEn: "Test" },
  });
  return {
    accountType: "DOCTOR",
    specialtyId: id,
    licenseNumber: "D-1",
    licenseFile: await uploadLicense(),
  };
};

const clinicFields = async () => {
  const { id } = await db.area.create({
    data: {
      governorate: "CAIRO",
      slug: "test",
      nameAr: "منطقة",
      nameEn: "Area",
    },
  });
  return {
    accountType: "CLINIC",
    clinicNameAr: "عيادة",
    clinicNameEn: "Clinic",
    licenseNumber: "C-1",
    licenseFile: await uploadLicense(),
    areaId: id,
    addressLine: "1 Test Street",
  };
};

describe("sign-up (AUTH-02, AUTH-03)", () => {
  it("as a patient opens their medical file, with nothing readable in it", async () => {
    expect((await signUp()).status).toBe(200);
    expect(await findUser()).toMatchObject({
      role: "PATIENT",
      status: "APPROVED",
      emailVerified: false,
    });
    const patient = await db.patient.findFirstOrThrow();
    expect(patient).toMatchObject({
      userId: (await findUser()).id,
      fullName: "Test",
      dateOfBirth: new Date("1992-03-14"),
      // From the national ID.
      sex: "FEMALE",
    });
    expect(patient.mrn).toMatch(/^MRN-\d{4}-\d{8}$/);
    expect(JSON.stringify(patient)).not.toMatch(/29203141234567|1002219044/);
    expect(await getPatientIdentity(patient.id)).toEqual({
      nationalId: "29203141234567",
      phone: "+201002219044",
    });
    expect(await db.session.count()).toBe(0);
  });

  it("as a doctor waits for approval", async () => {
    const fields = await doctorFields();
    expect((await signUp(fields)).status).toBe(200);
    expect(await findUser()).toMatchObject({
      role: "DOCTOR",
      status: "PENDING",
      emailVerified: false,
    });
    expect(
      await db.doctor.findFirst({
        include: {
          specialties: true,
          verificationRequests: { include: { licenseFile: true } },
        },
      }),
    ).toMatchObject({
      licenseNumber: "D-1",
      verificationStatus: "PENDING",
      specialties: [{ specialtyId: fields.specialtyId, isPrimary: true }],
      verificationRequests: [
        {
          subjectType: "DOCTOR",
          status: "PENDING",
          licenseFile: {
            ownerUserId: (await findUser()).id,
            patientId: null,
            purpose: "LICENSE",
          },
        },
      ],
    });
  });

  it("as a clinic waits for approval, with its owner and first branch", async () => {
    const fields = await clinicFields();
    expect((await signUp(fields)).status).toBe(200);
    const { id } = await findUser();
    expect(await findUser()).toMatchObject({
      role: "CLINIC_OWNER",
      status: "PENDING",
    });
    expect(
      await db.clinic.findFirst({
        include: { members: true, branches: true, verificationRequests: true },
      }),
    ).toMatchObject({
      nameAr: "عيادة",
      nameEn: "Clinic",
      verificationStatus: "PENDING",
      members: [{ userId: id, memberRole: "OWNER", status: "ACTIVE" }],
      branches: [{ areaId: fields.areaId, isMain: true }],
      verificationRequests: [{ subjectType: "CLINIC", status: "PENDING" }],
    });
  });

  it("saves nothing at all when a profile can't be saved", async () => {
    const create = vi
      .spyOn(signUpService, "createProfile")
      .mockRejectedValueOnce(new Error("failed"));
    expect((await signUp()).status).toBe(500);
    create.mockRestore();
    expect(await db.user.count()).toBe(0);
    expect(emails).toEqual([]);
  });

  it("says when a license is taken", async () => {
    const fields = await doctorFields();
    await signUp(fields);
    expect(
      await signUp({ ...fields, email: "new@example.test" }),
    ).toMatchObject({ status: 409, body: { code: "LICENSE_TAKEN" } });

    const unknown = {
      ...fields,
      email: "new@example.test",
      specialtyId: crypto.randomUUID(),
    };
    expect((await signUp(unknown)).status).toBe(400);
  });

  it("needs a license file of its own", async () => {
    const fields = { ...(await doctorFields()), licenseNumber: "D-2" };
    const { licenseFile: _, ...without } = fields;
    expect((await signUp(without)).status).toBe(400);

    await signUp({ ...fields, licenseNumber: "D-1" });
    expect(
      await signUp({ ...fields, email: "new@example.test" }),
    ).toMatchObject({ status: 400, body: { code: "LICENSE_FILE_EXPIRED" } });
    expect(await db.user.count()).toBe(1);
  });

  it("gives a national ID only to someone with a confirmed email", async () => {
    // Someone types another person's number, with an email they can't open.
    await signUp({ email: "other@example.test" });
    expect((await signUp()).status).toBe(200);
    expect(await db.patient.count({ where: { nationalIdHash: null } })).toBe(2);

    await createBrowser().get(getLinkPath(emails[1]));
    const { id } = await findUser();
    const patient = await db.patient.findUniqueOrThrow({
      where: { userId: id },
    });
    expect(await findPatientIdByNationalId("29203141234567")).toBe(patient.id);

    // The second one can still confirm, but doesn't get the number.
    await createBrowser().get(getLinkPath(emails[0]));
    expect(await db.user.count({ where: { emailVerified: true } })).toBe(2);
    expect(await findPatientIdByNationalId("29203141234567")).toBe(patient.id);
  });

  it.each([
    { accountType: "ADMIN" },
    { accountType: "CLINIC_STAFF" },
    { accountType: undefined },
    { password: "1234567" },
    { phoneHash: "x" },
    { nationalId: "123" },
    { dateOfBirth: "2999-01-01" },
    { agreesToTerms: false },
    { accountType: "DOCTOR" },
  ])("refuses %j", async (changes) => {
    expect((await signUp(changes)).status).toBe(400);
    expect(await db.user.count()).toBe(0);
  });

  it("ignores a role or status in the request", async () => {
    await signUp({
      ...(await doctorFields()),
      role: "ADMIN",
      status: "APPROVED",
      emailVerified: true,
    });
    expect(await findUser()).toMatchObject({
      role: "DOCTOR",
      status: "PENDING",
      emailVerified: false,
    });
  });

  const EMAIL_TAKEN = { status: 409, body: { code: "EMAIL_TAKEN" } };

  it("refuses an email that has an account of any kind", async () => {
    const doctor = await doctorFields();
    const clinic = await clinicFields();
    await signUp();
    emails.length = 0;
    for (const fields of [{}, doctor, clinic, { email: "Person@Example.TEST" }])
      expect(await signUp(fields)).toMatchObject(EMAIL_TAKEN);
    expect(await db.user.count()).toBe(1);
    expect(await db.doctor.count()).toBe(0);
    expect(await db.clinic.count()).toBe(0);
    expect(emails).toEqual([]);

    // The other way around too.
    clearAttempts();
    expect((await signUp({ ...doctor, email: "dr@example.test" })).status).toBe(
      200,
    );
    expect(await signUp({ email: "dr@example.test" })).toMatchObject(
      EMAIL_TAKEN,
    );
  });

  it("makes one account when many requests come at the same moment", async () => {
    const answers = await Promise.all(
      Array.from({ length: 4 }, (_, index) =>
        // Each from its own address, so the limit on attempts doesn't help.
        signUp(
          {},
          createBrowser({ "X-Forwarded-For": `203.0.113.${index + 20}` }),
        ),
      ),
    );
    expect(answers.filter(({ status }) => status === 200)).toHaveLength(1);
    for (const { status, body } of answers)
      if (status !== 200) expect(body).toMatchObject({ code: "EMAIL_TAKEN" });
    expect(await db.user.count()).toBe(1);
    expect(await db.patient.count()).toBe(1);
    expect(emails).toHaveLength(1);
  });

  it("is refused by the database itself, whatever the check before said", async () => {
    await signUp();
    const check = vi
      .spyOn(signUpService, "findSignUpProblem")
      .mockResolvedValueOnce(null);
    const answer = await signUp({ password: "another password" });
    check.mockRestore();
    expect(answer).toMatchObject(EMAIL_TAKEN);

    const { id: _, ...user } = await findUser();
    for (const email of [EMAIL, EMAIL.toUpperCase()])
      await expect(
        db.user.create({ data: { ...user, email } }),
      ).rejects.toThrow();
    expect(await db.user.count()).toBe(1);
  });

  it("sends the confirmation email in the language being used", async () => {
    const browser = createBrowser();
    browser.cookies.set("NEXT_LOCALE", "en");
    await signUp({}, browser);
    expect(emails).toMatchObject([
      { to: EMAIL, subject: "Confirm your email" },
    ]);
    expect((await findUser()).locale).toBe("en");
  });
});

describe("sign-in", () => {
  it("works once the email is confirmed, and ends with sign-out", async () => {
    await signUp();
    const browser = createBrowser();
    expect((await signIn(browser)).status).toBe(401);
    // Signing in sent the link again.
    expect(emails).toHaveLength(2);

    await browser.get(getLinkPath(emails[1]));
    expect((await signIn(browser)).status).toBe(200);
    expect(await browser.isSignedIn()).toBe(true);
    expect((await findUser()).lastLoginAt).not.toBeNull();

    expect((await browser.post("/sign-out")).status).toBe(200);
    expect(await browser.isSignedIn()).toBe(false);
    expect(await db.session.count()).toBe(0);
  });

  it("gives one answer for every failure (AUTH-09)", async () => {
    await createAccount();
    // More failures than one address or account may have.
    const signIn = (_browser?: undefined, changes: object = {}) => {
      clearAttempts();
      return createBrowser().signIn({
        email: EMAIL,
        password: PASSWORD,
        ...changes,
      });
    };
    const failures = [
      await signIn(undefined, { password: "wrong password" }),
      await signIn(undefined, { email: "nobody@example.test" }),
      await signIn(undefined, { email: "not an email" }),
      await signIn(undefined, { password: "x".repeat(500) }),
      await signIn(undefined, { password: undefined }),
      await createBrowser().post("/passkey/verify-authentication", {
        response: {},
      }),
    ];
    await db.user.updateMany({ data: { emailVerified: false } });
    failures.push(await signIn());
    await db.user.updateMany({
      data: { emailVerified: true, status: "SUSPENDED" },
    });
    failures.push(await signIn());
    await db.user.updateMany({ data: { status: "CLOSED" } });
    failures.push(await signIn());

    for (const failure of failures) {
      expect(failure.status).toBe(401);
      expect(failure.body).toEqual(failures[0]!.body);
      expect(failure.setCookies.join()).not.toMatch(/session_token=[^;]/);
    }
  });

  it("keeps the cookie away from scripts and other sites (AUTH-08)", async () => {
    await createAccount();
    const { setCookies } = await signIn();
    const cookie = setCookies.find((text) => text.includes("session_token"));
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  it("refuses requests from another site", async () => {
    await createAccount();
    const browser = createBrowser({ Origin: "https://evil.example" });
    browser.cookies.set("any", "cookie");
    expect((await signIn(browser)).status).toBeGreaterThanOrEqual(400);
    expect(await db.session.count()).toBe(0);
  });
});

describe("the account type that is chosen at sign-in", () => {
  const ROLES = Object.keys(TYPE_OF) as UserRole[];
  const TYPES: SignInType[] = ["PATIENT", "DOCTOR", "CLINIC", "ADMIN"];

  it.each(ROLES)("has to be the one of the account: %s", async (role) => {
    await createAccount(role);
    for (const type of TYPES) {
      const browser = createBrowser();
      const answer = await signIn(browser, {}, type);
      const isRight = type === TYPE_OF[role];
      expect(answer.status).toBe(isRight ? 200 : 403);
      if (!isRight)
        expect(answer.body).toMatchObject({ code: "ACCOUNT_TYPE_MISMATCH" });
      expect(await browser.isSignedIn()).toBe(isRight);
    }
    expect(await db.session.count()).toBe(1);
  });

  it("can't be left out or made up", async () => {
    await createAccount();
    const body = { email: EMAIL, password: PASSWORD };
    const without = await createBrowser().post("/sign-in/email", body);
    const madeUp = await createBrowser({ "x-account-type": "patient" }).post(
      "/sign-in/email",
      body,
    );
    for (const { status, body } of [without, madeUp])
      expect({ status, body }).toMatchObject({
        status: 403,
        body: { code: "ACCOUNT_TYPE_MISMATCH" },
      });
    expect(await db.session.count()).toBe(0);
  });

  it("says nothing to someone who doesn't know the password (AUTH-09)", async () => {
    await createAccount("DOCTOR");
    const wrong = { password: "wrong password" };
    const asPatient = await signIn(undefined, wrong, "PATIENT");
    const asDoctor = await signIn(undefined, wrong, "DOCTOR");
    expect(asPatient.status).toBe(401);
    expect(asPatient.body).toEqual(asDoctor.body);
    // Nor about an account that is blocked.
    await db.user.updateMany({ data: { status: "SUSPENDED" } });
    expect((await signIn(undefined, {}, "PATIENT")).body).toEqual(
      asDoctor.body,
    );
  });

  it("is checked before the code of two-step sign-in, and is in the audit log", async () => {
    const { id } = await createAccount("DOCTOR");
    await db.user.update({ where: { id }, data: { twoFactorEnabled: true } });
    const browser = createBrowser();
    expect((await signIn(browser)).status).toBe(403);
    expect([...browser.cookies.keys()].join()).not.toContain("two_factor");
    expect(await readAudit()).toEqual([
      { action: "LOGIN_FAILED", actorUserId: id, actorRole: "DOCTOR" },
    ]);
  });

  it("doesn't count as a guess of the password", async () => {
    await createAccount("DOCTOR");
    // More than the attempts that one account and one clinic's address have.
    for (let mistake = 0; mistake < 7; mistake++)
      expect((await signIn()).status).toBe(403);
    expect((await signIn(undefined, {}, "DOCTOR")).status).toBe(200);
  });
});

describe("audit of sign-ins (AUDIT-01)", () => {
  it("records good and bad ones, with who and from where", async () => {
    const { id } = await createAccount("DOCTOR");
    await signIn(undefined, { password: "wrong password" }, "DOCTOR");
    await signIn(undefined, { email: "nobody@example.test" }, "DOCTOR");
    await signIn(undefined, {}, "DOCTOR");
    const actor = { actorUserId: id, actorRole: "DOCTOR" };
    expect(await readAudit()).toEqual([
      { action: "LOGIN_FAILED", ...actor },
      { action: "LOGIN_FAILED", actorUserId: null, actorRole: null },
      { action: "LOGIN_SUCCEEDED", ...actor },
    ]);
    const [entry] = await db.auditLog.findMany();
    expect(entry).toMatchObject({
      ip: "203.0.113.7",
      userAgent: "Test browser",
      resourceType: "session",
    });
  });
});

describe("two-factor", () => {
  const getCode = async () => {
    const { secret } = await db.twoFactor.findFirstOrThrow();
    const plain = await symmetricDecrypt({
      key: env.BETTER_AUTH_SECRET,
      data: secret,
    });
    const { code } = await auth.api.generateTOTP({ body: { secret: plain } });
    return code;
  };

  it("needs the code, and only then counts as signed in", async () => {
    await createAccount("DOCTOR");
    const setup = createBrowser();
    await signIn(setup, {}, "DOCTOR");
    await setup.post("/two-factor/enable", { password: PASSWORD });
    const enabled = await setup.post("/two-factor/verify-totp", {
      code: await getCode(),
    });
    expect(enabled.status).toBe(200);
    expect(await findUser()).toMatchObject({ twoFactorEnabled: true });
    // Turning it on is not a sign-in.
    expect(await readAudit()).toMatchObject([{ action: "LOGIN_SUCCEEDED" }]);

    const browser = createBrowser();
    const firstStep = await signIn(browser, {}, "DOCTOR");
    expect(firstStep.body).toMatchObject({ twoFactorRedirect: true });
    expect(await browser.isSignedIn()).toBe(false);
    expect(await readAudit()).toHaveLength(1);

    const wrong = await browser.post("/two-factor/verify-totp", {
      code: "000000",
    });
    expect(wrong.status).toBe(401);
    const right = await browser.post("/two-factor/verify-totp", {
      code: await getCode(),
    });
    expect(right.status).toBe(200);
    expect(await browser.isSignedIn()).toBe(true);

    const { id } = await findUser();
    expect(await readAudit()).toMatchObject([
      { action: "LOGIN_SUCCEEDED" },
      { action: "LOGIN_FAILED", actorUserId: id },
      { action: "LOGIN_SUCCEEDED", actorUserId: id },
    ]);
  });
});

describe("idle sign-out on the server (AUTH-05)", () => {
  const roles = Object.keys(SESSION_IDLE_SECONDS) as UserRole[];
  const MINUTE = 60_000;

  it.each(
    roles.flatMap((role) => [
      { role, rememberMe: true },
      { role, rememberMe: false },
    ]),
  )("$role, keep me signed in: $rememberMe", async ({ role, rememberMe }) => {
    await createAccount(role);
    const limit = SESSION_IDLE_SECONDS[role] * 1_000;
    const browser = createBrowser();
    // Only the clock is fake, so the database still works.
    vi.useFakeTimers({ toFake: ["Date"] });
    await signIn(browser, { rememberMe }, TYPE_OF[role]);

    // Used again and again, it lasts much longer than the limit.
    for (let use = 0; use < 4; use++) {
      vi.setSystemTime(Date.now() + limit - MINUTE);
      expect(await browser.isSignedIn()).toBe(true);
    }
    vi.setSystemTime(Date.now() + limit + MINUTE);
    expect(await browser.isSignedIn()).toBe(false);
    expect(await db.session.count()).toBe(0);
  });

  it("can be checked without extending it", async () => {
    await createAccount("DOCTOR");
    const browser = createBrowser();
    await signIn(browser, { rememberMe: false }, "DOCTOR");
    const before = await db.session.findFirstOrThrow();
    await browser.get("/get-session?disableRefresh=true");
    const after = await db.session.findFirstOrThrow();
    expect(after.expiresAt).toEqual(before.expiresAt);
  });
});

describe("closing other sessions (AUTH-10)", () => {
  const signInTwice = async () => {
    const user = await createAccount();
    const [here, there] = [createBrowser(), createBrowser()];
    await signIn(here);
    await signIn(there);
    return { user, here, there };
  };

  it("when the password is changed, even if the request says not to", async () => {
    const { here, there } = await signInTwice();
    const changed = await here.post("/change-password", {
      currentPassword: PASSWORD,
      newPassword: "a new password",
      revokeOtherSessions: false,
    });
    expect(changed.status).toBe(200);
    expect(await here.isSignedIn()).toBe(true);
    expect(await there.isSignedIn()).toBe(false);
    expect((await signIn()).status).toBe(401);
    // A password change is not a sign-in: two good ones, then the failed one.
    expect(await readAudit()).toHaveLength(3);
  });

  it("when the password is reset with the emailed link", async () => {
    const { here, there } = await signInTwice();
    emails.length = 0;
    const visitor = createBrowser();
    await visitor.post("/request-password-reset", {
      email: EMAIL,
      redirectTo: "/reset",
    });
    const token = /reset-password\/([^?]+)/.exec(getLinkPath(emails[0]))?.[1];
    const reset = { token, newPassword: "a new password" };
    expect((await visitor.post("/reset-password", reset)).status).toBe(200);
    expect(await here.isSignedIn()).toBe(false);
    expect(await there.isSignedIn()).toBe(false);
    expect(
      (await signIn(undefined, { password: "a new password" })).status,
    ).toBe(200);
    // The link works once.
    expect((await visitor.post("/reset-password", reset)).status).toBe(400);
  });

  it("lets an admin without a password choose the first one (AUTH-02)", async () => {
    const email = "boss@example.test";
    await db.user.create({
      data: {
        name: "Admin",
        email,
        emailVerified: true,
        role: "ADMIN",
        status: "APPROVED",
      },
    });
    const visitor = createBrowser();
    await visitor.post("/request-password-reset", {
      email,
      redirectTo: "/reset",
    });
    const token = /reset-password\/([^?]+)/.exec(
      getLinkPath(emails.at(-1)),
    )?.[1];
    const password = "a new password";
    await visitor.post("/reset-password", { token, newPassword: password });
    const { status } = await visitor.signIn({ email, password }, "ADMIN");
    expect(status).toBe(200);
  });

  it("answers a reset for an unknown email the same way", async () => {
    await createAccount();
    emails.length = 0;
    const ask = (email: string) =>
      createBrowser().post("/request-password-reset", { email });
    const known = await ask(EMAIL);
    const unknown = await ask("nobody@example.test");
    expect(unknown.status).toBe(known.status);
    expect(unknown.body).toEqual(known.body);
    expect(emails).toHaveLength(1);
  });

  it("when the role changes", async () => {
    const { user, here, there } = await signInTwice();
    await changeUserRole(user.id, "ADMIN", ACTOR);
    expect(await here.isSignedIn()).toBe(false);
    expect(await there.isSignedIn()).toBe(false);
    expect((await findUser()).role).toBe("ADMIN");
    const entry = await db.auditLog.findFirst({
      where: { action: "ROLE_CHANGED" },
    });
    expect(entry).toMatchObject({
      resourceId: user.id,
      metadata: { previousRole: "PATIENT", newRole: "ADMIN" },
    });
  });

  it("when the account is suspended, and it can't sign in again", async () => {
    const { user, here } = await signInTwice();
    await suspendUser(user.id, ACTOR);
    expect(await here.isSignedIn()).toBe(false);
    expect((await signIn()).status).toBe(401);
    expect(
      await db.auditLog.count({ where: { action: "ACCOUNT_SUSPENDED" } }),
    ).toBe(1);
  });
});
