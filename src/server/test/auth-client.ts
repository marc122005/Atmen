import { vi } from "vitest";

import { auth } from "~/server/auth";
import { env } from "~/env";
import { ACCOUNT_TYPE_HEADER } from "~/lib/constants";
import type { SignInType } from "~/schemas/auth";

/** A browser: sends requests to the real auth handler and keeps the cookies it gets back. */
export function createBrowser(headers: Record<string, string> = {}) {
  const cookies = new Map<string, string>();

  async function send(
    method: "GET" | "POST",
    path: string,
    body?: object,
    extraHeaders: Record<string, string> = {},
  ) {
    const response = await auth.handler(
      new Request(`${env.BETTER_AUTH_URL}/api/auth${path}`, {
        method,
        headers: {
          "Content-Type": "application/json",
          Origin: env.BETTER_AUTH_URL,
          "User-Agent": "Test browser",
          "X-Forwarded-For": "203.0.113.7",
          Cookie: [...cookies]
            .map(([name, value]) => `${name}=${value}`)
            .join("; "),
          ...headers,
          ...extraHeaders,
        },
        body: body && JSON.stringify(body),
      }),
    );
    for (const cookie of response.headers.getSetCookie()) {
      const [pair = ""] = cookie.split(";");
      const separator = pair.indexOf("=");
      const name = pair.slice(0, separator);
      if (/max-age=0/i.test(cookie)) cookies.delete(name);
      else cookies.set(name, pair.slice(separator + 1));
    }
    const text = await response.text();
    // A path that is turned off answers "Not Found", as plain text.
    const isJson = /^[[{]/.test(text);
    return {
      status: response.status,
      setCookies: response.headers.getSetCookie(),
      body: (isJson ? JSON.parse(text) : null) as Record<
        string,
        unknown
      > | null,
    };
  }

  return {
    cookies,
    get: (path: string) => send("GET", path),
    post: (path: string, body: object = {}) => send("POST", path, body),
    /** With the account type that was chosen on the page. */
    signIn: (body: object, accountType: SignInType = "PATIENT") =>
      send("POST", "/sign-in/email", body, {
        [ACCOUNT_TYPE_HEADER]: accountType,
      }),
    isSignedIn: async () => (await send("GET", "/get-session")).body !== null,
  };
}

/** The headers of a request that this browser sends. */
export const getHeaders = ({
  cookies,
}: Pick<ReturnType<typeof createBrowser>, "cookies">) =>
  new Headers({
    Cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
  });

/** A complete patient sign-up. Pass the fields of another account type to change it. */
export const signUpBody = (changes: object = {}) => ({
  accountType: "PATIENT",
  name: "Test",
  email: "person@example.test",
  password: "correct horse",
  agreesToTerms: true,
  nationalId: "29203141234567",
  phone: "01002219044",
  dateOfBirth: "1992-03-14",
  ...changes,
});

export type SentEmail = { to: string; subject: string; text: string };

/** Catches emails instead of sending them. Files still go to the local storage. Call inside beforeEach. */
export function catchEmails() {
  const sent: SentEmail[] = [];
  const realFetch = globalThis.fetch;
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    if (String(url).startsWith(env.SUPABASE_URL)) return realFetch(url, init);
    sent.push(JSON.parse(init.body as string) as SentEmail);
    return Promise.resolve(new Response("{}"));
  });
  return sent;
}

/** The link inside an email, without the part before /api/auth. */
export const getLinkPath = (email?: SentEmail) => {
  const [link = ""] = /https?:\S+/.exec(email?.text ?? "") ?? [];
  return link.replace(`${env.BETTER_AUTH_URL}/api/auth`, "");
};
