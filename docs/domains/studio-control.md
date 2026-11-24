# studio-control: Studio form workspace

Shared Studio form, panel and collection controls; reviewers check Studio editor surfaces against this contract. Reference pattern for a nested detail pane: [`DropTargetFields`](../../@studio/src/production-authoring/ui/DropTargetFields.tsx). Panel behavior is proven in [`FormSession.references.test.tsx`](../../@studio/test/item-authoring/ui/FormSession.references.test.tsx) and [`FormSession.settlement.test.tsx`](../../@studio/test/item-authoring/ui/FormSession.settlement.test.tsx).

Owners live in `@studio/src/studio-control/ui`: `StudioFormLayout` (page forms), `StudioFormPanels` (the panel host), `StudioFormDetailPanel`, `StudioCollectionPanel` and `StudioPanelControls`. [`ConditionControl`](../../@studio/src/condition/ui/ConditionControl.tsx) binds one central `Item.conditions` definition and opens its Rules panel.

## Cross-owner invariants

- `StudioFormPanels` is the only panel host; it is never nested in another half-width layout. Fields stay inside that one host.
- Item Artwork and Space General previews open on demand in a detail panel, never as a reserved passive column.
- Board editing keeps its full-width viewport and independent tools; square cells fit both axes.
- Controlled domain compositions are bound by their parent: `ProductionFields` takes its `line` and reports a partial change, `OutcomeControl` and `OutcomeFields` take `value`/`onChangeFn`. They read the Item draft from the form session and their subtree scope from `LineAuthoringContext`, which each Production Line, Interval and Interaction branch provides with the form selection narrowed to itself. They own no panel host, placement, scrolling, draft persistence or Save, and render inside the form's `StudioFormPanels` host.
- Outgoing pane controls become inert immediately, including portalled events, so they cannot mutate a shifted draft index.
- Changing a selected parent renews its visit before a descendant can act; only removing its last row closes the editor.
- Draft values, validation, Save/Discard, Line identities and engine contracts keep their own owners; panels own navigation only.
- Conditions have no catalogue navigation entry. UID-targeted inspection/repair routes (invalid hidden definitions) open the same Rules panel flow.

## Editor surface rules

- Every saved catalogue entry opens on a read-only View with an Edit action (E) to its separate Edit route; Save and Discard return to the View, and deletion is reached from the View. An Item or Atmosphere return names the collection entry open in Edit and the View reveals it once ([`ItemDetailSearch`](../../@studio/src/item-authoring/type/ItemDetailSearch.ts), [`AtmosphereDetailSearchSchema`](../../@studio/src/atmosphere-authoring/schema/AtmosphereDetailSearchSchema.ts), [`useRevealEntry`](../../@studio/src/authoring-shell/ui/useRevealEntry.ts)). A new entry starts in Edit and its first Save opens the View. An entry whose page is directly an editable form is a violation.
- Field explanations and examples live in the inline information affordance (ⓘ); page-wide guidance lives in the page help (?). Explanatory copy placed directly in a form, including Rules, is a violation. Ordinary input labels and the short descriptions in selector options stay visible.
- A control bound to a schema field takes that Zod field through its `field` prop: the field's `.describe()` or `.meta()` description is the ⓘ text, and a number or duration control takes its bounds from it, so arrow and wheel stepping stay inside them (a number control also takes the `multipleOf` step) ([`readFieldMetaFn`](../../@studio/src/studio-control/fn/readFieldMetaFn.ts), the same schema text the MCP schema tool serves). Wrong or agent-only wording is fixed in the schema, never forked in Studio. An explicit `description`, `min` or `max` overrides it only where the UI must differ, with the reason at the call site; a control that shows another unit (‰, %, seconds) converts the schema bounds once beside its value mapping. Workflow guidance and controls without a schema field keep hand-written help; an input-format hint, such as a clock input's "Enter 6 for 06:00", follows the schema text at the call site.
- Reuse the established Studio controls, layout and interaction patterns, including grid controls, Floating UI popups and selects. Standard selector choices have an icon and a short description.
- Nested values, schemas and sub-objects open in the next column under their owning field: `StudioFormDetailPanel` for a directly bound detail, `StudioCollectionPanel` for collection entries. `StudioCollectionPanel` is the one collection editor; callers render it directly. A nested object such as Atmosphere Fog gets its own detail pane; inline expansion in the parent form is a violation. An optional object with a single field, such as an Atmosphere phase's Sun / Moon strength, is instead a clearable field of its parent. Reusable inner forms keep their standalone composition outside the column workspace.

## Form validation and controls

- Every catalogue Edit form, Item and Project included, keeps one local draft in [`useStudioCatalogEntryDraft`](../../@studio/src/authoring-session/ui/useStudioCatalogEntryDraft.ts); controls read its value and write through `editFn`/`updateFn`. Item fields and the nested Line, Outcome and Condition controls reach it through `useFormSession`; `LineAuthoringContext` carries only a subtree's Interaction, Self ownership and narrowed selection.
- The draft owns validation feedback. Only a Save attempt navigates: the Item, Project and Atmosphere forms open the section of its first issue. Item collection and Rule focus and the Atmosphere phase and its Transition pane follow only that attempt's first issue, once per attempt until the next edit, never the live list; the Atmosphere form controller owns that reveal so remounted timelines never replay it.
- Save and repository admission remain separate validation boundaries. Back-arrow field controls clear a value and may leave a required field empty in the draft; bin controls remove collection entries or definitions.
- Collection plus menus choose the Rule, Condition, roll or Outcome type before appending; the chosen type is not switched inside the entry detail. Available types follow the owning context.

## Impact

Likely affected: every Studio editor using the panel workspace, collection editing, Condition binding; a schema description or bound change reaches every control bound to that field.

Explicit non-impact: authored data, schemas, engine evaluation, draft persistence and Save/Discard ownership.
