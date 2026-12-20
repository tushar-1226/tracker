import { sessionUserId } from "@/lib/auth/dal";
import { readTextCapped } from "@/lib/read-capped";
import { type ExportFile, importUserData } from "@/server/data-transfer";

const MAX_BYTES = 50 * 1024 * 1024;

export async function POST(request: Request) {
  const userId = await sessionUserId();
  if (!userId) return new Response("Unauthorized", { status: 401 });
  const text = await readTextCapped(request, MAX_BYTES);
  if (text === null) return Response.json({ error: "File is too large." }, { status: 413 });
  let file: ExportFile;
  try {
    file = JSON.parse(text);
  } catch {
    return Response.json({ error: "Couldn’t read that file as JSON." }, { status: 400 });
  }
  try {
    const counts = await importUserData(userId, file);
    return Response.json({ ok: true, counts });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}
