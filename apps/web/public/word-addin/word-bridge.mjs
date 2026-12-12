// The only module allowed to read/write the Word document. No network calls.
export class WordBridge {
  constructor(word) { this.word = word; this.selection = null; }
  async clear() {
    const prior = this.selection; this.selection = null;
    if (prior) await this.word.run(prior.range, async (context) => {
      context.trackedObjects.remove(prior.range); await context.sync();
    }).catch(() => {});
  }
  async preview() {
    await this.clear();
    return this.word.run(async (context) => {
      const range = context.document.getSelection(); range.load("text");
      await context.sync();
      if (range.text.length > 150000) throw new Error("Select at most 150,000 characters.");
      context.trackedObjects.add(range); await context.sync();
      this.selection = { range, text: range.text };
      return range.text;
    });
  }
  async currentText() {
    const captured = this.selection;
    if (!captured) throw new Error("Preview the Word selection first.");
    return this.word.run(captured.range, async (context) => {
      const current = context.document.getSelection();
      captured.range.load("text");
      const relation = captured.range.compareLocationWith(current);
      await context.sync();
      if (relation.value !== "Equal" || captured.range.text !== captured.text) {
        throw new Error("Word selection or text changed. Preview it again before continuing.");
      }
      return captured.text;
    });
  }
  async write(text, mode) {
    if (!text.trim() || text.length > 150000) throw new Error("Choose non-empty wording of at most 150,000 characters.");
    const captured = this.selection;
    if (!captured) throw new Error("Preview the Word selection first.");
    // Recheck and write in the same Word batch. Do not rely on a text-only match:
    // another identical paragraph or a moved insertion point is a different target.
    try {
      await this.word.run(captured.range, async (context) => {
        const current = context.document.getSelection();
        captured.range.load("text");
        const relation = captured.range.compareLocationWith(current);
        await context.sync();
        if (relation.value !== "Equal" || captured.range.text !== captured.text) throw new Error("Word selection or text changed. Preview again.");
        if ((mode === "insert" && captured.text !== "") || (mode === "replace" && captured.text === "") || !["insert", "replace"].includes(mode)) throw new Error("Use insert for a cursor or replace for selected text.");
        captured.range.insertText(text, "Replace");
        await context.sync();
      });
    } finally { await this.clear(); }
  }
}
