import { test } from "node:test";
import assert from "node:assert/strict";
import { csvField, padEnd, progressBar, streakFlame, textLength, truncate } from "../src/format.ts";

test("progressBar fills proportionally", () => {
  assert.equal(progressBar(0, 4), "[----------] 0/4");
  assert.equal(progressBar(2, 4), "[#####-----] 2/4");
  assert.equal(progressBar(4, 4), "[##########] 4/4");
});

test("progressBar clamps over-achievement to a full bar", () => {
  assert.equal(progressBar(9, 4), "[##########] 9/4");
});

test("progressBar honours a custom width", () => {
  assert.equal(progressBar(1, 2, 4), "[##--] 1/2");
});

test("streakFlame tiers", () => {
  assert.equal(streakFlame(0), "-");
  assert.equal(streakFlame(1), "^ 1d");
  assert.equal(streakFlame(3), "^^ 3d");
  assert.equal(streakFlame(7), "^^^ 7d");
});

test("padEnd counts code points, not UTF-16 units", () => {
  assert.equal(padEnd("ab", 4), "ab  ");
  assert.equal(padEnd("日本語", 4), "日本語 ");
  assert.equal(padEnd("toolong", 3), "toolong");
  assert.equal(textLength("🙂x"), 2);
});

test("truncate keeps short text and marks cuts", () => {
  assert.equal(truncate("hello", 10), "hello");
  assert.equal(truncate("hello world", 5), "hell~");
  assert.equal(truncate("日本語テスト", 4), "日本語~");
});

test("csvField quotes only when needed", () => {
  assert.equal(csvField("Read 20 pages"), "Read 20 pages");
  assert.equal(csvField("a,b"), '"a,b"');
  assert.equal(csvField('say "hi"'), '"say ""hi"""');
  assert.equal(csvField("line\nbreak"), '"line\nbreak"');
});
