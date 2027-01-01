import test from "node:test";
import assert from "node:assert/strict";
import { GRANT_PAGE_SIZE, queryGrantPage, validGrantCursor } from "../netlify/access/grant-pagination.mjs";
const id = "00000000-0000-0000-0000-000000000001";
test("cursor is restricted before any database query", async () => {
  let calls = 0;
  for (const cursor of ["", "x", "' OR true", 42]) {
    assert.equal(validGrantCursor(cursor), false);
    await assert.rejects(queryGrantPage(async () => { calls++; }, cursor), /invalid_cursor/);
  }
  assert.equal(calls, 0);
});
test("bounded pages preserve cursor and use stable database ordering", async () => {
  const rows = Array.from({length:GRANT_PAGE_SIZE + 1}, (_, i) => ({id: i === GRANT_PAGE_SIZE - 1 ? id : String(i)}));
  const page = await queryGrantPage(async (sql, args) => {
    assert.match(sql, /ORDER BY created_at DESC, id DESC/);
    assert.match(sql, /SELECT created_at, id FROM access_control.access_grants/);
    assert.deepEqual(args, [GRANT_PAGE_SIZE + 1, null]);
    return {rows};
  });
  assert.equal(page.grants.length, GRANT_PAGE_SIZE);
  assert.equal(page.nextCursor, id);
  const last = await queryGrantPage(async (_, args) => {
    assert.equal(args[1], id); return {rows: []};
  }, id);
  assert.deepEqual(last, {grants:[], nextCursor:null});
});
