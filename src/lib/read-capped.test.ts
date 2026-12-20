import { describe, expect, it } from "vitest";
import { readTextCapped } from "./read-capped";

/** A streamed body with no Content-Length; counts how many chunks were pulled. */
function streamed(chunks: Uint8Array[], headers: Record<string, string> = {}) {
  let pulled = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (pulled < chunks.length) controller.enqueue(chunks[pulled++]);
      else controller.close();
    },
  });
  const request = new Request("http://localhost/api/import", { method: "POST", body, headers, duplex: "half" } as RequestInit);
  return { request, pulled: () => pulled };
}

const bytes = (s: string) => new TextEncoder().encode(s);

describe("readTextCapped", () => {
  it("reads a body within the limit, including multi-byte characters split across chunks", async () => {
    const all = bytes('{"note":"chai ☕ – ok"}');
    const cut = all.indexOf(0xe2) + 1; // inside "☕"
    const { request } = streamed([all.slice(0, cut), all.slice(cut)]);
    expect(await readTextCapped(request, 1000)).toBe('{"note":"chai ☕ – ok"}');
  });

  it("accepts exactly the limit and an empty body", async () => {
    expect(await readTextCapped(streamed([bytes("12345")]).request, 5)).toBe("12345");
    expect(await readTextCapped(new Request("http://localhost/", { method: "POST" }), 5)).toBe("");
  });

  it("stops reading a chunked body once it passes the limit", async () => {
    const chunk = new Uint8Array(10);
    const s = streamed(Array.from({ length: 1000 }, () => chunk));
    expect(await readTextCapped(s.request, 25)).toBeNull();
    expect(s.pulled()).toBeLessThan(10);
  });

  it("refuses a body bigger than it declares, and a declared size over the limit without reading", async () => {
    const lying = streamed([new Uint8Array(30)], { "content-length": "5" });
    expect(await readTextCapped(lying.request, 25)).toBeNull();
    const big = streamed([new Uint8Array(5)], { "content-length": "26" });
    expect(await readTextCapped(big.request, 25)).toBeNull();
    // A stream pre-fills one chunk when created; nothing beyond that was asked for.
    expect(big.pulled()).toBeLessThanOrEqual(1);
  });
});
