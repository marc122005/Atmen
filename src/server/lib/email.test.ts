import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sendEmail } from "./email";
import { sendWithGmail } from "./gmail";

const { env } = vi.hoisted(() => {
  const env: Record<string, string | undefined> = {
    RESEND_API_KEY: "test-key",
    EMAIL_FROM: "Atmen <no-reply@x.test>",
  };
  return { env };
});
vi.mock("~/env", () => ({ env }));
vi.mock("./gmail", () => ({ sendWithGmail: vi.fn() }));

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

const EMAIL = {
  to: "person@example.test",
  locale: "ar",
  template: "verifyEmail",
  link: 'https://atmen.test/verify?a=1&b="><script>',
} as const;

describe("sendEmail", () => {
  it("sends the link in the person's language", async () => {
    fetchMock.mockResolvedValue(new Response("{}"));
    await sendEmail(EMAIL);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer test-key",
    );
    const body = JSON.parse(init?.body as string) as Record<string, string>;
    expect(body).toMatchObject({
      from: "Atmen <no-reply@x.test>",
      to: EMAIL.to,
      subject: "أكّد إيميلك",
    });
    expect(body.text).toContain(EMAIL.link);
    expect(body.html).toContain('dir="rtl"');
    expect(body.html).toContain("a=1&amp;b=&quot;>");
    expect(body.html).not.toContain('"><script>');
  });

  it("fails without repeating the address when Resend refuses", async () => {
    fetchMock.mockResolvedValue(
      new Response(`bad address ${EMAIL.to}`, { status: 422 }),
    );
    await expect(sendEmail(EMAIL)).rejects.toThrow(
      /^Resend refused an email \(422\)$/,
    );
  });
});

describe("with a Gmail account", () => {
  const GMAIL = {
    NODE_ENV: "development",
    GMAIL_SMTP_USER: "sender@gmail.com",
    GMAIL_SMTP_APP_PASSWORD: "abcdefghijklmnop",
  };
  const email = { ...EMAIL, to: "person@example.com" };

  beforeEach(() => {
    vi.mocked(sendWithGmail).mockClear();
    fetchMock.mockResolvedValue(new Response("{}"));
    Object.assign(env, GMAIL);
  });
  afterEach(() => {
    for (const name of [...Object.keys(GMAIL), "RESEND_FROM_EMAIL"])
      delete env[name];
  });

  it("sends from there", async () => {
    await sendEmail(email);
    expect(sendWithGmail).toHaveBeenCalledWith(
      { user: "sender@gmail.com", appPassword: "abcdefghijklmnop" },
      expect.objectContaining({ to: email.to, subject: "أكّد إيميلك" }),
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("goes back to Resend once there is a domain", async () => {
    env.RESEND_FROM_EMAIL = "Atmen <no-reply@domain.example>";
    await sendEmail(email);
    expect(sendWithGmail).not.toHaveBeenCalled();
    expect(fetchMock.mock.calls[0]![1]?.body).toContain("domain.example");
  });

  it("sends nothing to made-up addresses, and nothing in tests", async () => {
    await sendEmail(EMAIL);
    env.NODE_ENV = "test";
    await sendEmail(email);
    expect(sendWithGmail).not.toHaveBeenCalled();
  });
});
