import { z } from "zod";
import { WIDGET_KINDS } from "@/db/schema/users";
import { CURRENCIES } from "@/lib/money/math";

export const dashboardWidgetSchema = z.object({
  id: z.string().trim().min(1).max(64),
  kind: z.enum(WIDGET_KINDS),
  title: z.string().trim().max(40).optional(),
  span: z.union([z.literal(2), z.literal(3), z.literal(4), z.literal(6)]),
  minimized: z.boolean().optional(),
  x: z.number().min(0).max(10_000).optional(),
  y: z.number().min(0).max(10_000).optional(),
  w: z.number().min(200).max(2000).optional(),
  h: z.number().min(48).max(2000).optional(),
  z: z.number().int().min(0).max(10_000).optional(),
});

export const dashboardLayoutSchema = z.array(dashboardWidgetSchema).max(30);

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
