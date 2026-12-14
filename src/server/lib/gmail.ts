import "server-only";

import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { connect } from "node:tls";

const HOST = "smtp.gmail.com";
const PORT = 465;
const TIMEOUT_MS = 10_000;
/** Visible ASCII without < and >, so an address can't add a command of its own. */
const SAFE_ADDRESS = /^[!-;=?-~]+@[!-;=?-~]+$/;

type Account = { user: string; appPassword: string };
type Message = { to: string; subject: string; text: string; html: string };

const toBase64 = (text: string) => Buffer.from(text).toString("base64");
/** Lines in an email have a longest length. */
const toLines = (text: string) =>
  toBase64(text).replace(/.{76}(?=.)/g, "$&\r\n");
/** The same for each encoded part of a header. Ten letters always fit. */
const encodeHeader = (text: string) =>
  (text.match(/.{1,10}/gsu) ?? [])
    .map((part) => `=?UTF-8?B?${toBase64(part)}?=`)
    .join("\r\n ");

function createMessage(from: string, { to, subject, text, html }: Message) {
  const boundary = randomUUID();
  const part = (type: string, body: string) => [
    `--${boundary}`,
    `Content-Type: ${type}; charset=utf-8`,
    "Content-Transfer-Encoding: base64",
    "",
    toLines(body),
  ];
  return [
    `From: Atmen <${from}>`,
    `To: <${to}>`,
    `Subject: ${encodeHeader(subject)}`,
    `Date: ${new Date().toUTCString().replace("GMT", "+0000")}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    ...part("text/plain", text),
    ...part("text/html", html),
    `--${boundary}--`,
  ].join("\r\n");
}

/**
 * Sends an email from a Gmail account, with an app password. For until there is a domain: Resend only
 * reaches other people from a domain of your own. Throws if Gmail doesn't accept it.
 */
export async function sendWithGmail(
  { user, appPassword }: Account,
  message: Message,
) {
  if (![user, message.to].every((address) => SAFE_ADDRESS.test(address)))
    throw new Error("Not an address Gmail can send to");

  const socket = connect({ host: HOST, port: PORT, servername: HOST });
  const failed = new Promise<never>((_, reject) => {
    socket.on("error", reject);
    socket.once("close", () => reject(new Error("Gmail hung up")));
  });
  // Also when nothing is waiting for an answer.
  failed.catch(() => undefined);
  const timer = setTimeout(
    () => socket.destroy(new Error("Gmail took too long")),
    TIMEOUT_MS,
  );
  const lines = createInterface({ input: socket })[Symbol.asyncIterator]();

  /** An answer can have more lines: only the last one has a space after the number. */
  const expectAnswer = async (code: string) => {
    let line: string;
    do {
      const next = await Promise.race([lines.next(), failed]);
      if (next.done) throw new Error("Gmail hung up");
      line = next.value;
    } while (/^\d{3}-/.test(line));
    // The answer can repeat the address, so only the number is kept (PRIV-04).
    if (!line.startsWith(code))
      throw new Error(`Gmail refused an email (${line.slice(0, 3)})`);
  };
  const send = (command: string, code: string) => {
    socket.write(`${command}\r\n`);
    return expectAnswer(code);
  };

  try {
    await expectAnswer("220");
    await send("EHLO atmen", "250");
    await send(`AUTH PLAIN ${toBase64(`\0${user}\0${appPassword}`)}`, "235");
    await send(`MAIL FROM:<${user}>`, "250");
    await send(`RCPT TO:<${message.to}>`, "250");
    await send("DATA", "354");
    await send(`${createMessage(user, message)}\r\n.`, "250");
    socket.end("QUIT\r\n");
  } finally {
    clearTimeout(timer);
    socket.destroySoon();
  }
}
