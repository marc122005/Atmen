import { createHash, timingSafeEqual } from "node:crypto";

import { env } from "~/env";
import { isJobName } from "~/server/jobs/jobs";
import { runJob } from "~/server/jobs/run-job";

export const dynamic = "force-dynamic";
/** In seconds. Long enough for every try of a job. */
export const maxDuration = 300;

const hash = (text: string) => createHash("sha256").update(text).digest();

/** Takes the same time for every wrong secret, so it can't be guessed letter by letter. */
const isScheduler = (request: Request) =>
  timingSafeEqual(
    hash(request.headers.get("Authorization") ?? ""),
    hash(`Bearer ${env.CRON_SECRET}`),
  );

const respond = (status: number) =>
  new Response(null, { status, headers: { "Cache-Control": "no-store" } });

/** Starts a scheduled job. Vercel calls it with the secret at the times in vercel.json (JOB-02). */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ job: string }> },
) {
  // Before anything else, so strangers can't find out which jobs there are.
  if (!isScheduler(request)) return respond(401);
  const { job } = await params;
  if (!isJobName(job)) return respond(404);
  return respond((await runJob(job)) ? 204 : 500);
}
