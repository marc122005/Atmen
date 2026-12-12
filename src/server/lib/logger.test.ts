import { Writable } from "node:stream";

import { describe, expect, it } from "vitest";

import { createLogger } from "./logger";

const PRIVATE = [
  "Salma Hassan",
  "29803141234567",
  "+201002219044",
  "salma@example.com",
  "hunter2",
  "Diabetes type 2",
  "cries at night",
];
const [name, nationalId, phone, email, password, diagnosis, notes] = PRIVATE;

const capture = () => {
  let output = "";
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      output += chunk.toString();
      done();
    },
  });
  const logger = createLogger({ level: "debug", stream });
  const line = () => JSON.parse(output) as Record<string, unknown>;
  return { logger, line, output: () => output };
};

const expectNothingPrivate = (output: string) => {
  expect(output).not.toBe("");
  for (const secret of PRIVATE) expect(output).not.toContain(secret);
};

describe("logger (PRIV-04)", () => {
  it("keeps ids and plain values", () => {
    const { logger, line } = capture();
    logger.info({ appointmentId: "apt_1", durationMs: 12 }, "booked");
    expect(line()).toMatchObject({
      level: "info",
      appointmentId: "apt_1",
      durationMs: 12,
      msg: "booked",
    });
  });

  it("redacts private fields at any depth", () => {
    const { logger, output } = capture();
    const patient = { name, nationalId, phone, email, password };
    logger.info({
      ...patient,
      patient,
      page: { items: [{ visit: { patient, diagnosis, notes } }] },
    });
    expectNothingPrivate(output());
  });

  it("redacts other spellings of the same fields", () => {
    const { logger, output } = capture();
    logger.info({
      fullName: name,
      national_id: nationalId,
      phoneNumber: phone,
      userEmail: email,
      newPassword: password,
      privateNotes: notes,
    });
    expectNothingPrivate(output());
  });

  it("redacts whole request bodies and inputs", () => {
    const { logger, output } = capture();
    logger.info({
      body: { anything: name },
      input: [diagnosis],
      req: { body: notes, headers: { cookie: password } },
    });
    expectNothingPrivate(output());
  });

  it("redacts child logger fields", () => {
    const { logger, output } = capture();
    const child = logger.child({ requestId: "req_1", user: { phone } });
    child.child({ email }).info("hello");
    expectNothingPrivate(output());
    expect(output()).toContain("req_1");
  });

  it("never prints extra format arguments", () => {
    const { logger, output } = capture();
    logger.info("patient %o", { anything: name });
    expectNothingPrivate(output());
  });

  it("logs an error by type, code and stack, without its message", () => {
    const { logger, line, output } = capture();
    const error = Object.assign(
      new TypeError(`Unique constraint failed for ${email}`, {
        cause: new Error(`Key (phone)=(${phone}) already exists`),
      }),
      { code: "P2002" },
    );
    logger.error({ err: error });
    expectNothingPrivate(output());
    expect(line().err).toMatchObject({
      type: "TypeError",
      code: "P2002",
      cause: { type: "Error" },
    });
    expect(output()).toContain("logger.test.ts");
  });

  it("hides the message of an error logged directly", () => {
    const { logger, output } = capture();
    logger.error(new Error(`No record for ${name}`));
    expectNothingPrivate(output());
  });

  it("survives circular objects", () => {
    const { logger, line } = capture();
    const loop: Record<string, unknown> = { id: 1 };
    loop.self = loop;
    logger.info({ loop }, "ok");
    expect(line().msg).toBe("ok");
  });
});
