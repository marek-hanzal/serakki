import { readFile, writeFile } from "node:fs/promises";

const [flag, notes] = process.argv.slice(2);
if (flag !== "--wait" || !notes) process.exit(2);
const state = JSON.parse(await readFile(".mock/state.json", "utf8"));
await writeFile(".mock/editor-template.md", await readFile(notes));
await writeFile(notes, process.env.EDITED_CHANGELOG);
if (state.editorChangesCheckout) await writeFile("unrelated.txt", "Keep this work\n");
process.exit(state.editorExit ?? 0);
