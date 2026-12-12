import { vi } from "vitest";

import { auth } from "~/server/auth";
import { env } from "~/env";

/** A browser: sends requests to the real auth handler and keeps the cookies it gets back. */
export function createBrowser(headers: Record<string, string> = {}) {
  const cookies = new Map<string, string>();

  async function send(method: "GET" | "POST", path: string, body?: object) {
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
    return {
      status: response.status,
      setCookies: response.headers.getSetCookie(),
      body: (text ? JSON.parse(text) : null) as Record<string, unknown> | null,
    };
  }

  return {
    cookies,
    get: (path: string) => send("GET", path),
    post: (path: string, body: object = {}) => send("POST", path, body),
    isSignedIn: async () => (await send("GET", "/get-session")).body !== null,
  };
}

export type SentEmail = { to: string; subject: string; text: string };

/** Catches emails instead of sending them. Call inside beforeEach. */
export function catchEmails() {
  const sent: SentEmail[] = [];
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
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
