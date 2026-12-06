import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatChefName,
  formatRelativeTime,
  getFallbackAvatarId,
} from "../lib/format.ts";

describe("formatRelativeTime", () => {
  it("returns empty string for invalid or null dates", () => {
    assert.equal(formatRelativeTime(null), "");
    assert.equal(formatRelativeTime("not-a-date"), "");
  });

  it("formats recent timestamps cleanly", () => {
    const now = new Date().toISOString();
    assert.equal(formatRelativeTime(now), "Just now");

    const fiveMinAgo = new Date(Date.now() - 5 * 60_000).toISOString();
    assert.equal(formatRelativeTime(fiveMinAgo), "5m");

    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60_000).toISOString();
    assert.equal(formatRelativeTime(twoHoursAgo), "2h");
  });
});

describe("getFallbackAvatarId", () => {
  it("deterministically maps IDs to companion-1..5", () => {
    const a = getFallbackAvatarId("user-abc-123");
    const b = getFallbackAvatarId("user-abc-123");
    assert.equal(a, b);
    assert.match(a, /^companion-[1-5]$/);
  });
});

describe("formatChefName", () => {
  it("prefixes Chef without duplicating it", () => {
    assert.equal(formatChefName("Kusinero"), "Chef Kusinero");
    assert.equal(formatChefName("Chef Kusinero"), "Chef Kusinero");
    assert.equal(formatChefName("chef mia"), "chef mia");
    assert.equal(formatChefName("   "), "Chef");
  });
});
