# studio-control: Studio form workspace

Shared Studio form, panel and collection controls; reviewers check Studio editor surfaces against this contract. Reference pattern for a nested detail pane: [`DropTargetFields`](../../@studio/src/production-authoring/ui/DropTargetFields.tsx). Panel behavior is proven in [`FormSession.references.test.tsx`](../../@studio/test/item-authoring/ui/FormSession.references.test.tsx) and [`FormSession.settlement.test.tsx`](../../@studio/test/item-authoring/ui/FormSession.settlement.test.tsx).

Owners live in `@studio/src/studio-control/ui`: `StudioFormLayout` (page forms), `StudioFormPanels` (the panel host), `StudioFormDetailPanel`, `StudioCollectionPanel` and `StudioPanelControls`. [`ConditionControl`](../../@studio/src/condition/ui/ConditionControl.tsx) binds one central `Item.conditions` definition and opens its Rules panel.

## Cross-owner invariants

- `StudioFormPanels` is the only panel host; it is never nested in another half-width layout. Fields stay inside that one host.
- Item Artwork and Space General previews open on demand in a detail panel, never as a reserved passive column.
- Board editing keeps its full-width viewport and independent tools; square cells fit both axes.
- Controlled domain compositions (`LineFields`, `RollControl`, `OutcomeFields`) take `value`/`onChangeFn` and the owning `LineAuthoringContext`; they own no panel host, placement, scrolling, draft persistence or Save. Without a host they render inline.
- Outgoing pane controls become inert immediately, including portalled events, so they cannot mutate a shifted draft index.
- Changing a selected parent renews its visit before a descendant can act; only removing its last row closes the editor.
- Draft values, validation, Save/Discard, Line identities and engine contracts keep their own owners; panels own navigation only.
- Conditions have no catalogue navigation entry. UID-targeted inspection/repair routes (invalid hidden definitions) open the same Rules panel flow.
- Space draft guides and Save projection belong to Studio Space authoring: [`readSpaceSaveBoardFn`](../../@studio/src/space-authoring/fn/readSpaceSaveBoardFn.ts) and [`useSpaceFormController`](../../@studio/src/space-authoring/ui/useSpaceFormController.ts).

## Editor surface rules

- Every saved catalogue entry opens on a read-only View with an Edit action (E) to its separate Edit route; Save and Discard return to the View, and deletion is reached from the View. A new entry starts in Edit and its first Save opens the View. An entry whose page is directly an editable form is a violation.
- Field explanations and examples live in the inline information affordance (ⓘ); page-wide guidance lives in the page help (?). Explanatory copy placed directly in a form, including Rules, is a violation. Ordinary input labels and the short descriptions in selector options stay visible.
- Reuse the established Studio controls, layout and interaction patterns, including grid controls, Floating UI popups and selects. Standard selector choices have an icon and a short description.
- Nested values, schemas and sub-objects open in the next column under their owning field: `StudioFormDetailPanel` for a directly bound detail, `StudioCollectionPanel` for collection entries. A nested object such as Atmosphere Fog gets its own detail pane; inline expansion in the parent form is a violation. Reusable inner forms keep their standalone composition outside the column workspace.

## Form validation and controls

- Every catalogue Edit form, Item and Project included, keeps one local draft in [`useStudioCatalogEntryDraft`](../../@studio/src/authoring-session/ui/useStudioCatalogEntryDraft.ts); controls read its value and write through `editFn`/`updateFn`. Item fields reach it through `useFormSession`, nested Line, Outcome and Condition controls through `LineAuthoringContext`.
- Validation feedback has one model, owned by the draft: before the first Save attempt a form shows no issues; a failed Save turns on live feedback, which rechecks the current draft against its save schema whenever the draft value or a project-relative schema changes, until the draft is saved or discarded. No form keeps its own touched or attempted state; the draft also records each failed Save as `submission`, its attempt number and issues. Only a Save attempt navigates: the Item and Project forms open the section of its first issue, and Item collection and Rule focus follow that attempt's issues until the next edit, never the live list.
- A new config snapshot invalidates prepared Line ownership even when the revision marker is unchanged.
- Save and repository admission remain separate validation boundaries. Back-arrow field controls clear a value and may leave a required field empty in the draft; bin controls remove collection entries or definitions.
- Collection plus menus choose the Rule, Condition, roll or Outcome type before appending; the chosen type is not switched inside the entry detail. Available types follow the owning context.
- The Rules editor limits added nesting to two levels, rejects empty groups on Save, and offers **Item exists**, **Exact item count** and **Item count range** as presentations of one `range` Rule.

## Impact

Likely affected: every Studio editor using the panel workspace, collection editing, Condition binding.

Explicit non-impact: authored data, schemas, engine evaluation, draft persistence and Save/Discard ownership.
