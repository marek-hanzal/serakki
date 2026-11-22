# Translation exchange

## Serapack translation exchange

- Studio authors in English. Translatable languages are Czech (`cs`) and Simplified Chinese (`zh-Hans`).
- Entries cover game text, Item fields, Line fields, Space titles and descriptions, project Counter names and Condition hints. Each has `ref` (context), `value` (exact English source) and `translation` (what you edit).
- A blank translation falls back to English; a translation equal to English is valid.

## Translate missing entries incrementally (preferred)

Loop `export_translations({ language, missing: true })` → fill only `translation`, keeping every other field and the Markdown → `patch_translations`, until `missing` is 0.

**Pitfall:** never send a missing batch to `import_translations`: import replaces the whole language and deletes every omitted translation. Import a full export only to replace a whole language; any changed English source rejects it, so re-export and reconcile.
