import { asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NoteEditor } from "@/components/notes/note-editor";
import { db } from "@/db";
import { books, skills } from "@/db/schema";
import { verifySession } from "@/lib/auth/dal";
import { getNote } from "@/server/queries/notes";

export const metadata: Metadata = { title: "Note" };

export default async function NotePage({ params }: PageProps<"/notes/[id]">) {
  const [{ userId }, { id }] = await Promise.all([verifySession(), params]);
  const [note, bookRows, skillRows] = await Promise.all([
    getNote(userId, id),
    db.select({ id: books.id, title: books.title }).from(books).where(eq(books.userId, userId)).orderBy(asc(books.title)),
    db.select({ id: skills.id, name: skills.name }).from(skills).where(eq(skills.userId, userId)).orderBy(asc(skills.name)),
  ]);
  if (!note) notFound();
  return (
    <NoteEditor
      key={note.id}
      note={{
        id: note.id,
        title: note.title,
        content: note.content,
        tags: note.tags,
        pinned: note.pinned,
        bookId: note.bookId,
        skillId: note.skillId,
        updatedAt: note.updatedAt.getTime(),
      }}
      books={bookRows}
      skills={skillRows}
    />
  );
}
