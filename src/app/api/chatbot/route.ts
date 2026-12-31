import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { sessionUserId } from "@/lib/auth/dal";
import { configuredAiProvider, getMiniTrackSnapshot, runChatbotTurn } from "@/server/chatbot/engine";
import { getToday } from "@/server/today";

const bodySchema = z.object({
  message: z.string().trim().min(1).max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(4000),
      }),
    )
    .max(20)
    .default([]),
});

export async function GET() {
  const userId = await sessionUserId();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const user = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { id: true, name: true, activeWorkspaceId: true, settings: true, xp: true },
  });
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const today = await getToday();
  const mini = await getMiniTrackSnapshot(user, today);
  return Response.json({ provider: configuredAiProvider(), mini });
}

export async function POST(request: Request) {
  const userId = await sessionUserId();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: "Enter a message (1–2000 chars)." }, { status: 400 });
  }

  const user = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { id: true, name: true, activeWorkspaceId: true, settings: true, xp: true },
  });
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const today = await getToday();
  const result = await runChatbotTurn({
    user,
    today,
    message: parsed.data.message,
    history: parsed.data.history,
  });

  return Response.json(result);
}
