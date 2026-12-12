import { isDatabaseHealthy } from "~/server/services/health";

export const dynamic = "force-dynamic";

/** Uptime check (OPS-01). Returns a status only, never internal details. */
export async function GET() {
  const isHealthy = await isDatabaseHealthy();

  return Response.json(
    { status: isHealthy ? "ok" : "error" },
    {
      status: isHealthy ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
