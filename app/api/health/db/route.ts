import { connection } from "next/server";
import { getDb } from "@/lib/db";

export async function GET() {
  await connection();

  const headers = { "Cache-Control": "no-store" };

  try {
    await getDb().query("SELECT 1");
    return Response.json({ status: "ok" }, { headers });
  } catch {
    console.error("PostgreSQL health check failed.");
    return Response.json({ status: "unavailable" }, { status: 503, headers });
  }
}
