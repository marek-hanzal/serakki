# Translation exchange

## Serapack translation exchange

Hint: export_translations missing patch_translations import_translations delete_translations JSON English cs zh-Hans translation language source fields

- Studio authors in English. Translatable languages are Czech (`cs`) and Simplified Chinese (`zh-Hans`).
- Entries cover game text, Item fields, Line fields, Space titles and descriptions, project Counter names and Condition hints. Each has `ref` (context), `value` (exact English source) and `translation` (what you edit).
- A blank translation falls back to English; a translation equal to English is valid.

## Translate missing entries incrementally (preferred)

Hint: missing batch patch_translations limit loop

1. `export_translations({ language: "cs", missing: true })` → `{ token, total, missing, returned, document }` with up to 20 missing or stale-source entries.
2. Fill `translation` only; keep every other field unchanged. Preserve Markdown.
3. `patch_translations({ input: JSON.stringify({ token, document }) })`.
4. Export missing again (no cursor) until `missing` is 0.

**Pitfall:** never send a missing batch to `import_translations`: import replaces the whole language and deletes every omitted translation.

## Replace or delete a whole language

Hint: import_translations delete_translations complete language replace

- Use a full export → `import_translations` only to replace a whole language or drop translations of deleted source fields. A full export is `{ token, document }`, exactly the import input.
- Any changed English source rejects the import; re-export and reconcile.
