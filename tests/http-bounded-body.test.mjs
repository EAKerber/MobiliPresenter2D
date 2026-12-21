import test from "node:test";
import assert from "node:assert/strict";
import { readBoundedText, readJson } from "../netlify/access/http.mjs";

function streamed(chunks, headers = {}) {
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
    cancel() { cancelled = true; }
  });
  return {
    request: new Request("https://example.invalid", { method: "POST", body: stream, duplex: "half", headers }),
    cancelled: () => cancelled
  };
}

test("bounded bodies count bytes across split UTF-8 sequences", async () => {
  const bytes = new TextEncoder().encode('{"x":"é"}');
  const split = [bytes.slice(0, 7), bytes.slice(7)];
  assert.deepEqual(await readJson(streamed(split).request, bytes.length), { ok: true, value: { x: "é" } });
  assert.deepEqual(await readBoundedText(streamed(split).request, bytes.length - 1), { ok: false, status: 413 });
});

test("declared and streamed limits reject before parsing", async () => {
  assert.deepEqual(await readJson(streamed([], { "content-length": "5000" }).request), { ok: false, status: 413 });
  assert.deepEqual(await readJson(streamed([new Uint8Array(4097)]).request), { ok: false, status: 413 });
  assert.deepEqual(await readJson(streamed([new TextEncoder().encode("[]")]).request), { ok: false, status: 400 });
});

test("stream errors fail closed", async () => {
  const body = new ReadableStream({ start(controller) { controller.error(new Error("interrupted")); } });
  const request = new Request("https://example.invalid", { method: "POST", body, duplex: "half" });
  assert.deepEqual(await readBoundedText(request, 100), { ok: false, status: 400 });
});

test("invalid UTF-8 is rejected rather than changing authored content", async () => {
  const bytes = Uint8Array.from([123, 34, 120, 34, 58, 34, 255, 34, 125]);
  assert.deepEqual(await readJson(streamed([bytes]).request), { ok: false, status: 400 });
});

test("oversized streams are cancelled without waiting for the producer", async () => {
  let cancelled = false;
  const body = new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(5)); },
    cancel() { cancelled = true; return new Promise(() => {}); }
  });
  const request = new Request("https://example.invalid", { method: "POST", body, duplex: "half" });
  assert.deepEqual(await readBoundedText(request, 4), { ok: false, status: 413 });
  assert.equal(cancelled, true);
});
