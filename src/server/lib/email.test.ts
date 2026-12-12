import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sendEmail } from "./email";

vi.mock("~/env", () => ({
  env: { RESEND_API_KEY: "test-key", EMAIL_FROM: "Atmen <no-reply@x.test>" },
}));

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
