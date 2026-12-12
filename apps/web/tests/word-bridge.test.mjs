import test from "node:test";
import assert from "node:assert/strict";
import { WordBridge } from "../public/word-addin/word-bridge.mjs";

function host(text = "") {
  const state = { text, relation: "Equal", writes: [], tracked: 0, fail: false };
  const range = { load() {}, get text() { return state.text; }, compareLocationWith() { return { value: state.relation }; },
    insertText(value, mode) { state.writes.push({ value, mode }); } };
  const context = { document: { getSelection: () => range }, trackedObjects: { add() { state.tracked++; }, remove() { state.tracked--; } },
    async sync() { if (state.fail) throw new Error("Host unavailable"); } };
  const word = { async run(...args) { return args.at(-1)(context); } };
  return { state, bridge: new WordBridge(word) };
}

test("no document write without explicit preview", async () => {
  const { bridge, state } = host(); await assert.rejects(bridge.write("New", "insert"), /Preview/); assert.equal(state.writes.length, 0);
});
test("insert targets a reviewed empty cursor and releases tracking", async () => {
  const { bridge, state } = host(); assert.equal(await bridge.preview(), ""); assert.equal(state.writes.length, 0);
  await bridge.write("न्याय 😀", "insert"); assert.deepEqual(state.writes, [{ value: "न्याय 😀", mode: "Replace" }]); assert.equal(state.tracked, 0);
  await assert.rejects(bridge.write("Again", "insert"), /Preview/);
});
test("replacement writes only the reviewed selection", async () => {
  const { bridge, state } = host("Old"); assert.equal(await bridge.preview(), "Old");
  await bridge.write("New", "replace"); assert.equal(state.writes[0].value, "New");
});
for (const change of ["text", "location"]) test(`reject changed ${change} before write`, async () => {
  const { bridge, state } = host("Old"); await bridge.preview();
  if (change === "text") state.text = "New edit"; else state.relation = "After";
  await assert.rejects(bridge.write("Replacement", "replace"), /changed/); assert.equal(state.writes.length, 0); assert.equal(state.tracked, 0);
});
test("equal text at a different position cannot be imported", async () => {
  const { bridge, state } = host("Same words"); await bridge.preview(); state.relation = "Before";
  await assert.rejects(bridge.currentText(), /changed/); assert.equal(state.writes.length, 0);
});
test("insert mode cannot silently replace selected text", async () => {
  const { bridge, state } = host("Selected"); await bridge.preview();
  await assert.rejects(bridge.write("New", "insert"), /Use insert/); assert.equal(state.writes.length, 0);
});
test("replacement mode cannot silently insert at a cursor", async () => {
  const { bridge, state } = host(); await bridge.preview();
  await assert.rejects(bridge.write("New", "replace"), /Use insert/); assert.equal(state.writes.length, 0);
});
test("new previews release the old tracked selection", async () => {
  const { bridge, state } = host("A"); await bridge.preview(); state.text = "B"; await bridge.preview();
  assert.equal(state.tracked, 1); await bridge.clear(); assert.equal(state.tracked, 0);
});
test("empty or oversized wording cannot write", async () => {
  const { bridge, state } = host(); await bridge.preview();
  await assert.rejects(bridge.write(" ", "insert")); await assert.rejects(bridge.write("x".repeat(150001), "insert")); assert.equal(state.writes.length, 0);
});
