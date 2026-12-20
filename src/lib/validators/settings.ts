import { z } from "zod";
import { CURRENCIES } from "@/lib/money/math";

/** Preferences a user can change in Settings (all optional: a patch). */
export const prefsSchema = z
  .object({
    currency: z.enum(CURRENCIES),
    units: z.enum(["kg", "lb"]),
    weekStartsOn: z.union([z.literal(0), z.literal(1)]),
    workoutTarget: z.number().int().min(1).max(14),
    learningTarget: z.number().int().min(5).max(600),
    readingGoal: z.number().int().min(1).max(500),
    horoscopeLang: z.enum(["en", "hinglish", "hi"]),
  })
  .partial();
