import { once } from "node:events";
import { type AddressInfo, createServer, type Server } from "node:net";
import net from "node:net";

import { afterEach, expect, it, vi } from "vitest";

import { sendWithGmail } from "./gmail";

const { target } = vi.hoisted(() => ({ target: { port: 0 } }));
vi.mock("node:tls", () => ({
  connect: () => net.connect(target.port, "127.0.0.1"),
}));

const ACCOUNT = { user: "sender@gmail.test", appPassword: "abcdefghijklmnop" };
const MESSAGE = {
  to: "person@example.com",
  subject: "أكّد إيميلك",
  text: "النص",
  html: "<p>النص</p>",
};

let server: Server;
afterEach(() => server?.close());

/** A mail server that answers everything, except what `answers` changes. */
async function startServer(answers: Record<string, string> = {}) {
  const commands: string[] = [];
  let message = "";
  server = createServer((socket) => {
    let isMessage = false;
    let rest = "";
    // The other side may leave in the middle, such as after a refusal.
    socket.on("error", () => undefined);
    if (answers.hello === "nothing") return void socket.destroy();
    socket.write("220 ready\r\n");
    socket.on("data", (data) => {
      rest += data.toString();
      for (
        let end = rest.indexOf("\r\n");
        end >= 0;
        end = rest.indexOf("\r\n")
      ) {
        const line = rest.slice(0, end);
        rest = rest.slice(end + 2);
        if (isMessage && line !== ".") {
          message += `${line}\n`;
          continue;
        }
        const name = isMessage ? "." : line.split(" ")[0]!;
        isMessage = false;
        commands.push(line);
        const standard =
          {
            EHLO: "250-hello\r\n250 AUTH PLAIN",
            AUTH: "235 ok",
            DATA: "354 go",
          }[name] ?? "250 ok";
        const answer = answers[name] ?? standard;
        isMessage = answer.startsWith("354");
        socket.write(`${answer}\r\n`);
      }
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  target.port = (server.address() as AddressInfo).port;
  return { commands, getMessage: () => message };
}

const decode = (text: string) => Buffer.from(text, "base64").toString();

it("signs in and sends the text in both forms", async () => {
  const { commands, getMessage } = await startServer();
  await sendWithGmail(ACCOUNT, MESSAGE);

  expect(decode(commands[1]!.replace("AUTH PLAIN ", ""))).toBe(
    `\0${ACCOUNT.user}\0${ACCOUNT.appPassword}`,
  );
  expect(commands.slice(2, 5)).toEqual([
    `MAIL FROM:<${ACCOUNT.user}>`,
    `RCPT TO:<${MESSAGE.to}>`,
    "DATA",
  ]);
  const message = getMessage();
  expect(message).toContain(`From: Atmen <${ACCOUNT.user}>`);
  const subject = [...message.matchAll(/=\?UTF-8\?B\?(.*?)\?=/g)];
  expect(subject.map(([, part]) => decode(part!)).join("")).toBe(
    MESSAGE.subject,
  );
  const bodies = [...message.matchAll(/base64\n\n([\w+/=\n]+?)\n--/g)];
  expect(bodies.map(([, body]) => decode(body!))).toEqual([
    MESSAGE.text,
    MESSAGE.html,
  ]);
});

it("fails without repeating the address or the password", async () => {
  await startServer({ RCPT: `550 no such user ${MESSAGE.to}` });
  await expect(sendWithGmail(ACCOUNT, MESSAGE)).rejects.toThrow(
    /^Gmail refused an email \(550\)$/,
  );
});

it("says when the app password is wrong", async () => {
  await startServer({ AUTH: "535 bad credentials" });
  await expect(sendWithGmail(ACCOUNT, MESSAGE)).rejects.toThrow(
    /^Gmail refused an email \(535\)$/,
  );
});

it("fails when the connection breaks or can't be made", async () => {
  await startServer({ hello: "nothing" });
  await expect(sendWithGmail(ACCOUNT, MESSAGE)).rejects.toThrow();
  server.close();
  await once(server, "close");
  await expect(sendWithGmail(ACCOUNT, MESSAGE)).rejects.toThrow("ECONNREFUSED");
});

it("never lets an address add commands", async () => {
  const { commands } = await startServer();
  await expect(
    sendWithGmail(ACCOUNT, { ...MESSAGE, to: "a@b.com>\r\nRCPT TO:<c@d.com" }),
  ).rejects.toThrow("Not an address Gmail can send to");
  expect(commands).toEqual([]);
});
