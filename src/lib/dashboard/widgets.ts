import type { DashboardWidgetConfig, WidgetKind } from "@/db/schema/users";

export type WidgetCatalogItem = {
  kind: WidgetKind;
  defaultTitle: string;
  description: string;
  defaultSpan: 2 | 3 | 4 | 6;
  tint: string;
  href: string;
};

export const WIDGET_CATALOG: Record<WidgetKind, WidgetCatalogItem> = {
  level: {
    kind: "level",
    defaultTitle: "Level & XP",
    description: "Greeting, level progress, and recent badges",
    defaultSpan: 4,
    tint: "accent",
    href: "/progress",
  },
  life_score: {
    kind: "life_score",
    defaultTitle: "Life Score",
    description: "Daily 0–100 score across active modules",
    defaultSpan: 2,
    tint: "accent",
    href: "/progress",
  },
  habits: {
    kind: "habits",
    defaultTitle: "Today’s Habits",
    description: "Check off or swipe habits right on the canvas",
    defaultSpan: 4,
    tint: "habits",
    href: "/habits",
  },
  streak: {
    kind: "streak",
    defaultTitle: "Top Streak",
    description: "Your longest active habit streak",
    defaultSpan: 2,
    tint: "habits",
    href: "/habits",
  },
  money: {
    kind: "money",
    defaultTitle: "Money & Spend",
    description: "Spent today, net worth, and quick expense launch",
    defaultSpan: 2,
    tint: "money",
    href: "/money",
  },
  budget: {
    kind: "budget",
    defaultTitle: "Monthly Budget",
    description: "Monthly limit vs spending pace",
    defaultSpan: 2,
    tint: "money",
    href: "/budget",
  },
  gym: {
    kind: "gym",
    defaultTitle: "Workouts & Weight",
    description: "Weekly workouts and instant weight logging",
    defaultSpan: 2,
    tint: "fitness",
    href: "/gym",
  },
  learning: {
    kind: "learning",
    defaultTitle: "Learning & TILs",
    description: "Study minutes today and quick TIL logger",
    defaultSpan: 2,
    tint: "learning",
    href: "/learning",
  },
  books: {
    kind: "books",
    defaultTitle: "Reading",
    description: "Current book progress and quick page logger",
    defaultSpan: 2,
    tint: "reading",
    href: "/books",
  },
  journal: {
    kind: "journal",
    defaultTitle: "Journal & Mood",
    description: "1-tap mood check-in and reflection",
    defaultSpan: 2,
    tint: "mind",
    href: "/journal",
  },
  notes: {
    kind: "notes",
    defaultTitle: "Notes",
    description: "Quick capture and jump to notes",
    defaultSpan: 2,
    tint: "mind",
    href: "/notes",
  },
  goals: {
    kind: "goals",
    defaultTitle: "Goals",
    description: "Active long-term goals and progress",
    defaultSpan: 3,
    tint: "accent",
    href: "/goals",
  },
  progress: {
    kind: "progress",
    defaultTitle: "XP & Achievements",
    description: "Overall level, XP, and recent unlocks",
    defaultSpan: 3,
    tint: "accent",
    href: "/progress",
  },
  horoscope: {
    kind: "horoscope",
    defaultTitle: "Today’s Sky",
    description: "Vedic daily reading, Moon & Rahu Kaal",
    defaultSpan: 6,
    tint: "astro",
    href: "/horoscope",
  },
  week_compare: {
    kind: "week_compare",
    defaultTitle: "This Week vs Last",
    description: "Week-over-week comparison across modules",
    defaultSpan: 6,
    tint: "accent",
    href: "/progress",
  },
};

export const ROUTE_TO_WIDGET: Record<string, WidgetKind> = {
  "/": "level",
  "/habits": "habits",
  "/journal": "journal",
  "/horoscope": "horoscope",
  "/money": "money",
  "/budget": "budget",
  "/gym": "gym",
  "/learning": "learning",
  "/books": "books",
  "/notes": "notes",
  "/goals": "goals",
  "/progress": "progress",
};

export const DEFAULT_DASHBOARD_WIDGETS: DashboardWidgetConfig[] = [
  { id: "w-level", kind: "level", span: 4, x: 272, y: 76, w: 620, h: 290, z: 1 },
  { id: "w-life", kind: "life_score", span: 2, x: 912, y: 76, w: 320, h: 290, z: 2 },
  { id: "w-habits", kind: "habits", span: 4, x: 272, y: 386, w: 620, h: 260, z: 3 },
  { id: "w-streak", kind: "streak", span: 2, x: 912, y: 386, w: 320, h: 170, z: 4 },
  { id: "w-money", kind: "money", span: 2, x: 912, y: 576, w: 320, h: 180, z: 5 },
  { id: "w-gym", kind: "gym", span: 2, x: 272, y: 666, w: 300, h: 180, z: 6 },
  { id: "w-learning", kind: "learning", span: 2, x: 592, y: 666, w: 300, h: 180, z: 7 },
  { id: "w-books", kind: "books", span: 2, x: 272, y: 866, w: 300, h: 180, z: 8 },
  { id: "w-horoscope", kind: "horoscope", span: 6, x: 592, y: 866, w: 640, h: 230, z: 9 },
  { id: "w-week", kind: "week_compare", span: 6, x: 272, y: 1116, w: 960, h: 240, z: 10 },
];

export function defaultSizeForSpan(span: 2 | 3 | 4 | 6): { w: number; h: number } {
  switch (span) {
    case 2:
      return { w: 310, h: 190 };
    case 3:
      return { w: 460, h: 220 };
    case 4:
      return { w: 620, h: 270 };
    case 6:
      return { w: 940, h: 250 };
  }
}
