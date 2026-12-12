import { WordBridge } from "./word-bridge.mjs";
const el = (id) => document.getElementById(id);
let token = null, refreshToken = null, busy = false, ready = false, bridge = null, saved = null, target = null, offset = 0, attempt = { key: "", id: "" };
function show(id, text) { el(id).textContent = text; el(id).hidden = !text; }
function resetPreview() { saved = null; el("wording").textContent = ""; el("revision").textContent = ""; el("ack").checked = false; }
function controls() {
  for (const control of document.querySelectorAll("button,input,select")) control.disabled = busy;
  el("preview").disabled = busy || !ready;
  el("insert").disabled = busy || !ready || !saved || target !== "" || !el("ack").checked;
  el("replace").disabled = busy || !ready || !saved || !target || !el("ack").checked;
  el("import").disabled = busy || !ready || !target || !el("matter").value || !el("title").value.trim() || !el("import-ack").checked;
}
function signout() {
  token = refreshToken = null; resetPreview(); target = null; attempt = { key: "", id: "" };
  void bridge?.clear(); el("selection").textContent = "No target previewed.";
  el("draft").replaceChildren(new Option("Choose a draft", "")); el("matter").replaceChildren(new Option("Choose a matter", ""));
  el("workspace").hidden = true; el("login").hidden = false; el("identity").textContent = "";
  el("title").value = ""; el("import-ack").checked = false; el("password").value = ""; controls();
}
async function request(path, method = "GET", body, retry = true) {
  const response = await fetch(`/word-api/${path}`, { method, cache: "no-store", credentials: "omit", headers: {
    "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(25000) });
  if (response.status === 401 && refreshToken && retry) {
    const refresh = await fetch("/word-api/auth/refresh", { method: "POST", cache: "no-store", credentials: "omit", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: refreshToken }), signal: AbortSignal.timeout(15000) });
    if (refresh.ok) { const value = await refresh.json(); token = value.access_token; refreshToken = value.refresh_token; return request(path, method, body, false); }
  }
  if (response.status === 401 && token) signout();
  const value = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof value.detail === "string" ? value.detail : "Request failed. Check your access, connection and saved revision.");
  return value;
}
async function run(action) {
  if (busy) return; busy = true; controls(); show("error", ""); show("notice", "");
  try { await action(); } catch (err) { show("error", err instanceof Error ? err.message : "Unable to complete the operation. Review before retrying."); }
  finally { busy = false; controls(); }
}
async function drafts(more = false) {
  resetPreview();
  el("draft").value = "";
  if (!more) { offset = 0; el("draft").replaceChildren(new Option("Choose a draft", "")); }
  if (!el("matter").value) { el("more").hidden = true; return; }
  const page = await request(`studio/matters/${el("matter").value}/drafts?offset=${offset}&limit=30`);
  page.items.forEach((item) => el("draft").append(new Option(item.title, item.id)));
  offset += page.items.length; el("more").hidden = offset >= page.total;
}
el("login").addEventListener("submit", (event) => { event.preventDefault(); void run(async () => {
  const password = el("password").value; el("password").value = "";
  const result = await request("auth/login", "POST", { email: el("email").value, password }, false);
  token = result.access_token; refreshToken = result.refresh_token;
  try {
    const user = await request("auth/me"), cases = await request("cases");
    el("identity").textContent = `${user.full_name || user.email} · ${user.organization_name || "Your firm"}`;
    cases.forEach((item) => el("matter").append(new Option(item.title, item.id)));
    el("login").hidden = true; el("workspace").hidden = false;
  } catch (err) { signout(); throw err; }
}); });
el("logout").onclick = () => { signout(); show("notice", "Signed out of this pane. Close Word when finished with the document."); };
el("matter").onchange = () => { el("import-ack").checked = false; void run(() => drafts()); };
el("refresh").onclick = () => void run(() => drafts());
el("more").onclick = () => void run(() => drafts(true));
el("draft").onchange = () => void run(async () => {
  resetPreview(); if (!el("draft").value) return;
  saved = await request(`studio/matters/${el("matter").value}/drafts/${el("draft").value}`);
  el("wording").textContent = saved.content.body_markdown;
  el("revision").textContent = `${saved.content.title} · saved revision ${saved.version} · unverified private working copy`;
});
el("preview").onclick = () => void run(async () => {
  target = null; el("ack").checked = el("import-ack").checked = false;
  el("selection").textContent = "Reading the current selection…";
  target = await bridge.preview(); el("selection").textContent = target || "Insertion point (no selected text).";
});
async function write(mode) {
  if (!saved || !el("ack").checked) return;
  const prior = saved;
  // Check continued author/matter access and saved revision immediately before writing.
  const current = await request(`studio/matters/${prior.case_id}/drafts/${prior.id}`);
  if (current.version !== prior.version || current.archived || current.content.body_markdown !== prior.content.body_markdown) {
    resetPreview(); throw new Error("Saved draft changed. Load and review it again.");
  }
  try {
    await bridge.write(current.content.body_markdown, mode);
    show("notice", "Wording written to Word as plain text. Inspect the result and save the document yourself. Use Word Undo if needed.");
  } catch (err) { throw new Error(`${err.message} If Word reported a connection error, inspect the document before retrying; a write may already have completed.`); }
  finally { target = null; el("selection").textContent = "Preview again for another write."; el("ack").checked = false; }
}
el("insert").onclick = () => void run(() => write("insert"));
el("replace").onclick = () => void run(() => write("replace"));
el("import").onclick = () => void run(async () => {
  if (!el("import-ack").checked || !target) return;
  const text = await bridge.currentText();
  const content = { title: el("title").value.trim(), body_markdown: text, instructions: "", language: "en" };
  const key = JSON.stringify({ case: el("matter").value, content });
  if (attempt.key !== key) attempt = { key, id: crypto.randomUUID() };
  await request(`studio/matters/${el("matter").value}/drafts`, "POST", { id: attempt.id, content });
  el("import-ack").checked = false; await drafts(); show("notice", "Selection saved as a new author-private Studio draft. Existing drafts were not changed.");
});
for (const id of ["ack", "import-ack", "title"]) el(id).addEventListener("input", controls);
el("title").addEventListener("input", () => { el("import-ack").checked = false; controls(); });
window.addEventListener("beforeunload", (event) => { if (busy) { event.preventDefault(); event.returnValue = ""; } });
controls();
const timer = setTimeout(() => { if (!ready) show("host", "Open this pane from the Word add-in. Word actions are unavailable in an ordinary browser or if Office.js cannot load."); }, 8000);
if (globalThis.Office) Office.onReady((info) => {
  clearTimeout(timer);
  ready = info.host === Office.HostType.Word && Office.context.requirements.isSetSupported("WordApi", "1.3");
  if (ready) bridge = new WordBridge(globalThis.Word);
  show("host", ready ? "Connected to Word · explicit reads and writes only" : "Word with WordApi 1.3 or newer is required. Document actions are disabled."); controls();
});
