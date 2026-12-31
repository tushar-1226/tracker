import { describe, expect, it } from "vitest";
import { parseChatCommand } from "./engine";

describe("parseChatCommand", () => {
  it("parses expense and income commands", () => {
    expect(parseChatCommand("spent 250 chai")).toEqual({
      kind: "txn",
      type: "expense",
      amountMinor: 25000,
      note: "chai",
    });
    expect(parseChatCommand("income ₹5,000 freelance")).toEqual({
      kind: "txn",
      type: "income",
      amountMinor: 500000,
      note: "freelance",
    });
  });

  it("parses habit, study, weight, reading, til, note, and mood commands", () => {
    expect(parseChatCommand("done reading")).toEqual({ kind: "habit_done", query: "reading" });
    expect(parseChatCommand("create habit Drink 3L water")).toEqual({ kind: "habit_create", name: "Drink 3L water" });
    expect(parseChatCommand("studied 45 min React")).toEqual({ kind: "study", minutes: 45, skillQuery: "React" });
    expect(parseChatCommand("weight 71.5 kg")).toEqual({ kind: "weight", value: 71.5 });
    expect(parseChatCommand("kharch 250 chai")).toEqual({ kind: "txn", type: "expense", amountMinor: 25000, note: "chai" });
    expect(parseChatCommand("read 20 pages")).toEqual({ kind: "reading", pages: 20 });
    expect(parseChatCommand("til React cache deduplicates RSC queries")).toEqual({
      kind: "til",
      text: "React cache deduplicates RSC queries",
    });
    expect(parseChatCommand("note Buy new shoes")).toEqual({
      kind: "note",
      title: "Buy new shoes",
      text: "Buy new shoes",
    });
    expect(parseChatCommand("mood good")).toEqual({ kind: "mood", mood: 4 });
  });

  it("returns null for conversational questions", () => {
    expect(parseChatCommand("How is my day going?")).toBeNull();
    expect(parseChatCommand("What habits are left?")).toBeNull();
  });
});
