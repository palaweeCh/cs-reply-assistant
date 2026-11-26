import { describe, expect, it } from "vitest";
import type { GroundTruthEntry } from "../../src/ingest/ground-truth.js";
import { chatsLeftPending } from "../../src/ingest/seed.js";

function entry(id: string, startedAt: string, leavePending?: boolean): GroundTruthEntry {
  return {
    id,
    started_at: startedAt,
    _ground_truth: {
      quality: "good",
      pii: [],
      case_values: [],
      order_refs: [],
      ...(leavePending === undefined ? {} : { leave_pending: leavePending }),
    },
  };
}

describe("chatsLeftPending", () => {
  it("keeps exactly the chats flagged leave_pending, whatever their age", () => {
    const pending = chatsLeftPending([
      entry("chat-old", "2026-01-01T09:00:00+07:00", true),
      entry("chat-new", "2026-09-01T09:00:00+07:00", false),
      entry("chat-mid", "2026-05-01T09:00:00+07:00"),
    ]);
    expect([...pending]).toEqual(["chat-old"]);
  });

  it("falls back to the newest 15% when no chat carries the flag", () => {
    const chats = Array.from({ length: 20 }, (_unused, index) =>
      entry(`chat-${String(index + 1).padStart(2, "0")}`, `2026-01-${String(index + 1).padStart(2, "0")}T09:00:00+07:00`),
    );
    expect([...chatsLeftPending(chats)].sort()).toEqual(["chat-18", "chat-19", "chat-20"]);
  });
});
