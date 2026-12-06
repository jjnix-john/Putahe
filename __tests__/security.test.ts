import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  enforceRateLimit,
  sanitizeUserText,
  toSafeErrorMessage,
  validateImageUpload,
  validateModeratedContent,
} from "../lib/security.ts";

describe("sanitizeUserText", () => {
  it("strips control chars, zero-width chars, and HTML tags", () => {
    const dirty = "Hello\u200B <script>alert(1)</script> <b>Chef</b>\u0000";
    assert.equal(sanitizeUserText(dirty), "Hello alert(1) bChef/b");
  });

  it("enforces maxLength", () => {
    assert.equal(sanitizeUserText("abcdefghij", 5), "abcde");
  });
});

describe("validateModeratedContent", () => {
  it("accepts clean text and trims it", () => {
    assert.equal(
      validateModeratedContent("  Classic Chicken Adobo tip!  ", "Title", 2, 120),
      "Classic Chicken Adobo tip!"
    );
  });

  it("rejects too-short text", () => {
    assert.throws(
      () => validateModeratedContent("a", "Title", 2, 120),
      /must be at least 2 characters/
    );
  });

  it("blocks malicious or spam patterns", () => {
    assert.throws(
      () => validateModeratedContent("Click javascript:alert(1)", "Body"),
      /restricted or unsafe content/
    );
  });
});

describe("validateImageUpload", () => {
  it("accepts valid JPEG base64 under size limit", () => {
    assert.doesNotThrow(() =>
      validateImageUpload("/9j/4AAQSkZJRgABAQAAAQABAAD/", "image/jpeg")
    );
  });

  it("rejects unsupported MIME types", () => {
    assert.throws(
      () => validateImageUpload("AAAA", "image/svg+xml"),
      /Unsupported file format/
    );
  });

  it("rejects oversized base64 payloads", () => {
    const big = "A".repeat(2_100_000);
    assert.throws(
      () => validateImageUpload(big, "image/jpeg", 1_500_000),
      /too large/
    );
  });
});

describe("enforceRateLimit", () => {
  it("allows up to maxRequests and blocks excess calls", () => {
    const key = `test_rate_${Date.now()}`;
    assert.doesNotThrow(() => enforceRateLimit(key, 2, 60_000));
    assert.doesNotThrow(() => enforceRateLimit(key, 2, 60_000));
    assert.throws(() => enforceRateLimit(key, 2, 60_000), /Too many requests/);
  });
});

describe("toSafeErrorMessage", () => {
  it("masks internal PostgreSQL / RLS errors", () => {
    const msg = toSafeErrorMessage(
      new Error("new row violates row-level security policy for table forum_posts")
    );
    assert.match(msg, /do not have permission/i);
    assert.doesNotMatch(msg, /forum_posts/);
  });

  it("preserves explicit user-facing validation errors", () => {
    const msg = toSafeErrorMessage(new Error("Please enter a valid email address."));
    assert.equal(msg, "Please enter a valid email address.");
  });
});
