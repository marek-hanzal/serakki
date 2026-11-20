# Extending Serakki

Ordered change lists for recurring extensions. Paths are repo-relative. Each step names the owner and what changes there; semantics stay in the linked contracts. Pre-release there is no backward compatibility: update content, schemas and fixtures in the same change ([version.md](version.md)).

Shared closing steps referenced below as **content**:

- C1. Update affected `project/*/project.json` content (`serakki`, `serakki-mini`, `serakki-press`, `serakki-web`).
- C2. Regenerate each `project/<name>/schema.json` when an authored schema changed: `mise -C @cli run run -- game schema --output <abs path to project/<name>/schema.json>`.
- C3. Update synthetic test fixtures that construct the changed shape (search `@*/test` for an existing sibling literal).

Validation follows [testing.md](testing.md): focused tests, then `mise -C @engine run test` + `test-sanitize`, `mise -C @game run check`, `mise -C @studio run check`, `mise -C @web run check`, `mise -C @cli run check` as touched; root `mise run check` runs all.

## 1. New Outcome type

Example to trace: `space-reset` (receipt, reference, graph target) or `counter-transfer` (plan-local, no receipt).

1. `docs/game/game.md` — gameplay semantics first (Outcomes and randomness, or the owning section).
2. `@game/src/outcome/schema/<Name>OutcomeSchema.ts` — new strict Zod variant with `.meta({ id })` and `.describe()` texts.
3. `@game/src/outcome/schema/OutcomeEnumSchema.ts` — add the tag; `@game/src/outcome/schema/OutcomeSchema.ts` — add to the union and its description.
4. `@game/src/game-config-validation/fn/validateConfigReferencesFn.ts` — reference checks, only if the Outcome names a UID.
5. `@studio/src/game-config/fn/optimizeGameConfigFn.ts`, `@studio/src/outcome/fn/optimizeOutcomeTableFn.ts` — normally untouched (they rearrange leaves generically); change only if the new type merges or simplifies.
6. `@game/src/game-config/fn/readCoreGameConfigFn.ts` — normally untouched: Outcomes cross inside `production.lines` / `interactions` unchanged. Strip here only presentation-only fields.
7. `@engine/src/catalog/schema/outcome_program.hpp` — new `*Effect` struct and `EffectValue` variant member.
8. `@engine/src/catalog/service/catalog.cpp` — `effect()` lowering branch on the tag (wire decode is generic `WireValue`); reference resolution in the post-lowering `std::visit` over `output.effects_`.
9. `@engine/src/outcome/schema/selected_plan.hpp` — `Selected*` step, only if planning produces a distinct selection.
10. `@engine/src/outcome/service/outcome_planner.cpp` — planning, admission and the effect visit.
11. `@engine/src/outcome/service/outcome_executor.cpp` — World mutation inside the transaction; append receipts. World writers in `@engine/src/world/service/world.hpp` / `construction.cpp` if new.
12. Receipt/event — only if the result is observable: follow recipe 3.
13. Persisted state — only if the Outcome adds canonical World data: follow recipe 5.
14. `@engine/test/outcomes.cpp`, `@engine/test/outcome_application.cpp` — native proof; `@game/test/outcome/fx/<Name>Outcome.test.ts` only for a distinct boundary risk.
15. Graph, only if the Outcome references a definition: `@studio/src/graph/schema/GraphEdgeKindSchema.ts` (edge kinds), `@studio/src/graph/constant/GraphEdgeKindLabels.ts`, `@studio/src/graph/fn/compileGraphFactsFn.ts` (facts/edges), `@studio/src/graph/fn/compileGraphOperationIndexFn.ts` (operation roles), `@studio/src/graph/fn/readGraphFlowEvidenceFn.ts`, `@studio/src/graph/fn/readGraphDiscoveryFn.ts` + `@studio/src/graph/type/GraphDiscoveryEdge.ts`, `@studio/src/graph/ui/GraphEdgeRow.tsx`; consequence edges also `@studio/src/graph/fn/readItemChainQueryFn.ts`, `@studio/src/graph/fn/readItemConnectionQueryFn.ts`. Contract: [graph.md](../domains/graph.md#edge-kinds).
16. `@studio/src/authoring-mcp/fn/readGraphSchemaTextFn.ts` — `graph_schema_json` edge-kind text, with step 15.
17. Studio projection: `@studio/src/outcome/type/OutcomeProjection.ts`, `@studio/src/outcome/fn/projectAuthoredOutcomeFn.ts`, `@studio/src/outcome/ui/Outcomes.tsx`.
18. Studio authoring: `@studio/src/production-authoring/ui/OutcomeList.tsx` (type label in the panel title), `readOutcomeAddOptionsFn.tsx` (plus-menu label + default), `OutcomeFields.tsx` (field form; a non-trivial form lives in its own `<Kind>OutcomeFields.tsx`), `OutcomeOption.tsx`, `ProductionLineOption.tsx` (summaries), `@studio/src/production-authoring/fn/readOutcomePresentationFn.ts`. Follow [studio-control.md](../domains/studio-control.md).
19. `docs/mcp/gameplay-outcomes.md` — `Hint:` keyword line and the Outcome table row.
20. `wiki/studio/outcomes.md` (and `wiki/studio/outcome-flow.md` if plan semantics change) — public author documentation.
21. Content C1–C3.
22. Validate: `mise -C @engine run test`, `mise -C @game run test -- test/outcome`, `mise -C @studio run test -- test/graph test/production-authoring`, then module `check`s.

## 2. New Condition Rule kind

Example to trace: `in-space` (reference) or `atmosphere-phase` (nested scope).

1. `docs/game/game.md` — Rule semantics (Conditions, In Space and Pattern Rules).
2. `@game/src/rule/schema/RuleSchema.ts` — new union member extended with the shared `fields` (`not`, `hint`); a large schema gets its own file beside `PatternRuleSchema.ts` or in its owning domain (`@game/src/counter/schema/CounterRuleSchema.ts`).
3. `@game/src/game-config-validation/fn/validateConfigReferencesFn.ts` — reference checks, if the Rule names a UID.
4. `@game/src/game-config/fn/readCoreGameConfigFn.ts` — `readRuleFn` passes Rules through; change only for presentation-only fields.
5. `@engine/src/catalog/schema/condition_program.hpp` — `ConditionCode` value, operand struct, `ConditionOperand` variant member.
6. `@engine/src/catalog/service/catalog.cpp` — Rule lowering branch (beside `kind == "in-space"`): code, `spatial` flag, operand, fault for missing references; then the reference-resolution visit.
7. `@engine/src/condition/service/conditions.cpp` — evaluation `case ConditionCode::…` and failure witness (`reject(...)` details).
8. `@engine/test/conditions.cpp` — native proof.
9. `@studio/src/condition/fn/optimizeConditionsFn.ts` — only if the Rule simplifies or merges.
10. `@studio/src/rule/constant/RuleTypeOptions.ts` — type option (icon, short description); `@studio/src/rule/ui/readRuleAddOptionsFn.tsx` — default value; `@studio/src/rule/ui/RulePredicateFields.tsx` — fields; `@studio/src/rule/ui/readRuleSentenceFn.tsx` — summary text.
11. Studio references, if the Rule names a definition: `@studio/src/condition/fn/readConditionItemUidsFn.ts` (Items), `@studio/src/atmosphere/fn/readAtmosphereRuleReferencesFn.ts` (Atmospheres), `@studio/src/item-authoring/fn/readCapabilityRelatedTermsFn.ts` (search terms).
12. Graph, if referenced: `@studio/src/graph/fn/compileGraphFactsFn.ts`, `@studio/src/graph/schema/GraphEdgeKindSchema.ts`, `@studio/src/graph/constant/GraphEdgeKindLabels.ts`, `@studio/src/graph/fn/compileGraphOperationIndexFn.ts`, `@studio/src/graph/fn/compileGraphAuditFn.ts`, `@studio/src/authoring-mcp/fn/readGraphSchemaTextFn.ts`.
13. `docs/mcp/gameplay-rules.md` and `wiki/studio/rules.md`.
14. Content C1–C3. Validate: `mise -C @engine run test`, `mise -C @studio run test -- test/condition test/graph`, module `check`s.

## 3. New committed event / receipt

Example to trace: `ResetRecord` → `EventTag::space_reset` → `space:reset`. Boundary map: [engine-worker.md](../domains/engine-worker.md#changing-this-island).

1. `@engine/src/receipt/schema/receipt.hpp` — new `*Record` struct and `Receipt` variant member.
2. Writer — `receipts.append<…Record>(…)` where the fact commits: `@engine/src/outcome/service/outcome_executor.cpp`, `@engine/src/session/service/engine.cpp` or `@engine/src/receipt/service/retirement.cpp`.
3. `@engine/src/session/service/project_receipts.cpp` — publication filter; the default branch publishes, add a branch only if the record can be superseded within the command.
4. `@engine/src/wire/schema/skb2.hpp` — `EventTag` value; `@engine/src/wire/service/binary_reply.cpp` — encoding branch.
5. `@game/src/engine-worker/constant/Skb2.ts` — mirror `EventTag`; `@game/src/engine-worker/fn/decodeEngineMessageFn.ts` — decode case.
6. `@game/src/game-event/schema/GameEventEnumSchema.ts` and `@game/src/game-event/schema/GameEventSchema.ts` — event name and variant (parsed in `@game/src/engine-worker/fx/createEngineWorkerExecutionFx.ts`).
7. SFX, only if assignable: `@game/src/sfx-event/schema/SfxEventEnumSchema.ts` (remove from the exclusion list), `@engine/src/session/service/presentation.hpp` (`Sound`), `@engine/src/session/service/presentation.cpp` (cue and `sound_name`), `@studio/src/sfx-authoring/constant/SfxEventPresentation.ts` (label); content C2 because `SfxSchema` changes. Contract: [presentation.md](../game/presentation.md#sfx).
8. Board visuals, only if visible: `@engine/src/session/service/presentation.cpp` fact push → `@game/src/game-view/schema/GameViewSchema.ts` → `@game/src/game-scene/ui/useBoardSurfaceController.ts`.
9. Proof: `@engine/test/receipts.cpp`; codec `@game/test/engine-worker/fn/engineMessageCodec.test.ts`.
10. Validate: `mise -C @engine run test`, `mise -C @game run test -- test/engine-worker`, module `check`s.

## 4. New Game Worker protocol operation

Steps live in [game-worker.md](../domains/game-worker.md#changing-this-island) (protocol schema, server admission, execution owner, client settlement class) and, for a new engine command or query, [engine-worker.md](../domains/engine-worker.md#changing-this-island). Exact files:

1. `@game/src/game-worker/schema/GameWorkerProtocolSchema.ts`
2. `@game/src/game-worker/fx/createGameWorkerServerFx.ts`
3. `@game/src/engine-worker/fx/createEngineWorkerExecutionFx.ts`
4. `@game/src/game-worker/fx/createGameWorkerClientFx.ts`
5. Engine op only: `@engine/src/wire/schema/skb2.hpp` + `@game/src/engine-worker/constant/Skb2.ts` (disjoint `op` code), `@game/src/engine-worker/fn/encodeEngineMessageFn.ts`, `@engine/src/session/service/engine.cpp` (dispatch `switch`).
6. Add the row to the operations table in `docs/domains/game-worker.md`.
7. Validate: `mise -C @engine run test` (engine op), `mise -C @game run test -- test/game-worker test/engine-worker`, `mise -C @web run test -- test/engine-worker` (WASM host), module `check`s.

## 5. New persisted World field

Engine-side steps: [engine.md](../domains/engine.md#adding-persisted-world-state) (world.hpp → world image/import/admission → wire → `Skb2.ts`/`decodeEngineMessageFn.ts`/`StateSchema.ts`/`CheckpointSchema.ts` → `@engine/test/import.cpp`). Also:

1. `@game/src/game-persistence/schema/StateItemSchema.ts` — when the field is per Item rather than per World.
2. `@engine/src/world/service/world_inspector.cpp` — only if `studio.inspectState` should show it.
3. GameView — only if visible: `@engine/src/game_view/service/game_view.cpp` → `@game/src/game-view/schema/GameViewSchema.ts`.
4. Save fixtures: State literals in Game tests (`grep -rl "currentSpace:" @game/test`, e.g. `@game/test/game-persistence/fx/SerakkiSaveCodec.test.ts`, `@game/test/game-persistence/fx/fromStateFx.test.ts`). No migration ([version.md](version.md)).
5. Validate: `mise -C @engine run test` + `test-sanitize`, `mise -C @game run test -- test/game-persistence test/engine-worker`, module `check`s.

## 6. New player preference reaching the Worker/engine

Example to trace: Simple mode (`simpleMode`). Preferences are host state, never saved in World State ([game-worker.md](../domains/game-worker.md#projection-and-traffic)).

1. `docs/game/presentation.md` — Player settings section.
2. `@game/src/application-settings/schema/PreferencesSchema.ts` — stored field with default.
3. `@game/src/application-settings/fx/createPreferencesFx.ts` — read/write accessor; `@game/src/application-settings/service/SimpleModePreferences.ts` — sibling service tag.
4. Backend transport: `@game/src/application-backend/serverfn/preferencesSimpleModeReadFn.ts` / `preferencesSimpleModeWriteFn.ts`, `@game/src/application-backend/type/LocalServices.ts`, `@game/src/application-backend/layer/LocalLayer.ts`, `@game/src/application-settings/fx/createHttpSimpleModePreferencesFx.ts`, `@game/src/application-runtime/layer/HttpBackendLayer.ts`.
5. Renderer state: `@game/src/application-settings/atom/SimpleModePreferenceAtom.ts`, `setSimpleModePreferenceAtom.ts`, `@game/src/application-settings/fx/bootstrapSimpleModeFx.ts` (called from `@game/src/renderer-bootstrap/fx/bootstrapRendererFx.ts`), `@game/src/application-settings/atom/SettingsCommandAtom.ts`.
6. Settings UI: `@game/src/application-settings/ui/SettingsSimpleMode.tsx`, `SettingsGame.tsx`, `useSettingsModel.ts`.
7. Session open: `@game/src/installed-game/fx/createInstalledGameFactoryFx.ts` (provide service), `@game/src/installed-game/fx/createGameFx.ts` (initial `preferences`).
8. Live change: `@game/src/installed-game/fx/bindInstalledGamePreferencesFx.ts` — subscribe and compare the new field.
9. Protocol: `@game/src/game-worker/schema/GameWorkerProtocolSchema.ts` — `openSchema.shape.preferences` (reused by `session.preferences`); `@game/src/game-worker/fx/createGameWorkerServerFx.ts` if the server reads it.
10. `@game/src/engine-worker/fx/createEngineWorkerExecutionFx.ts` — forwards `open.preferences` to engine create and the `session.preferences` command; usually unchanged.
11. `@engine/src/session/service/engine.cpp` — both `keys(...)` checks (`Engine::create` and the `session_preferences` command) plus the field in `@engine/src/session/service/engine.hpp` (candidate + committed pair).
12. Every other session creator must supply the field: `@game/src/game-onboarding/fx/createTutorialGameFx.ts`, `@game/src/game-config-validation/fx/validateStartStateFx.ts`, `@studio/src/studio-board/fx/createStudioBoardGameFx.ts`, `@web/src/demo-game/fx/createDemoGameFx.ts`, `@web/src/board-demo/fx/createDemoBoardFx.ts`, and test support `createEngineFixtureFx.ts` in `@game/test/engine-worker/support/`, `@studio/test/engine-worker/support/`, `@web/test/engine-worker/support/`.
13. Validate: `mise -C @engine run test`, `mise -C @game run check`, `mise -C @studio run check`, `mise -C @web run check`.

## 7. New Studio editor field for an existing schema field

No Game schema change, so no C2. Rules: [studio-control.md](../domains/studio-control.md).

1. Locate the owner schema (`@game/src/item-definition/schema/ItemSchema.ts`, `@game/src/space/schema/SpaceSchema.ts`, Line/Outcome schemas) and its `.describe()` text (the ⓘ source).
2. Draft default: `@studio/src/item-authoring/fn/createDraftFn.ts` (Item), `@studio/src/production-authoring/ui/DraftDefaults.ts` (Lines/inputs/Outcomes) — only for required fields.
3. Draft ↔ saved shape: `@studio/src/item-authoring/schema/FormSchema.ts` / `createFormSchema.ts`, `@studio/src/item-authoring/fn/prepareItemForSaveFn.ts`, `@studio/src/production-authoring/fn/normalizeLineDraftFn.ts` — only if the draft differs from the saved value.
4. Field: `form.AppField name="…"` in the section detail (e.g. `@studio/src/item-authoring/ui/ItemInterfaceField.tsx` inside `IdentityDetail.tsx`; Lines `@studio/src/production-authoring/ui/LineFields.tsx`; Outcomes `OutcomeFields.tsx`). Nested objects open a `StudioFormDetailPanel`.
5. Validation display: `@studio/src/item-authoring/fn/readSectionForPathFn.ts` maps a new top-level path to its section; `@studio/src/item-authoring/ui/useFormValidationIssues.ts`; Outcome unions `@studio/src/production-authoring/fn/readOutcomeSchemaIssuesFn.ts`.
6. Read-only facts, if shown: `@studio/src/item-authoring/ui/DetailFacts.tsx`.
7. MCP item patch, if editable via `edit_items`: `@studio/src/item-authoring/schema/ItemPatchSchema.ts`.
8. Graph, only if the field references a definition: recipe 1 step 15.
9. Validate: `mise -C @studio run test -- test/item-authoring` (or the touched domain), `mise -C @studio run check`.

## 8. New MCP tool

Owners and invariants: [authoring-mcp.md](../domains/authoring-mcp.md).

1. Input schema: inline in the family file or `@studio/src/authoring-mcp/schema/<Name>InputSchema.ts`, strict, with `$id: "urn:serakki:schema:mcp:…"`, `title`, `description`; reuse `ProjectDetailTokenSchema` / `CollectionPageTokenSchema` for pinned reads and writes.
2. Large or serialized input: limits in `@studio/src/authoring-mcp/constant/McpInputLimits.ts`, parsing through `@studio/src/authoring-mcp/fx/parseToolInputJsonFx.ts`.
3. Operation: `@studio/src/authoring-mcp/fx/<verb><Noun>Fx.ts`; writes go through `commitProjectConfigFx.ts` then `notifyProjectChangedFx.ts`; stale tokens through `readStaleProjectReadResultFn.ts` / `readStaleCollectionPageResultFn.ts`.
4. Registration: `server.registerTool(name, { description, inputSchema, annotations: StudioToolAnnotations.* }, …)` in the matching `@studio/src/authoring-mcp/fx/register*ToolsFx.ts`; a new family is wired into `@studio/src/authoring-mcp/fx/createServerFx.ts`. Annotation vocabulary: `@studio/src/authoring-mcp/constant/StudioToolAnnotations.ts` (no new values without need).
5. Evidence resources, only if published: `@studio/src/authoring-mcp/fx/createMcpEvidenceFx.ts`.
6. Knowledge: tool name in the `Hint:` line and workflow of the owning `docs/mcp/*.md` topic; a new topic also needs `@studio/src/authoring-mcp/constant/KnowledgeCatalog.ts` and must fit the knowledge read budget.
7. Product scenario: `@studio/test/authoring-mcp/http/<tool>.test.ts`, using `@studio/test/authoring-mcp/http/support/`.
8. Validate: `mise -C @studio run test -- test/authoring-mcp`, `mise -C @studio run check`.

## 9. New per-step behavior

1. Add the phase to `StepPhase` in [`world.hpp`](../../@engine/src/world/service/world.hpp) at its place in the step order.
2. Run it from `Simulation::advance` in [`simulation.hpp`](../../@engine/src/simulation/service/simulation.hpp) / `simulation.cpp`, keeping the documented phase order and fixed 100 ms step.
3. Document the new order in [game.md "Step phases"](../game/game.md#step-phases) (cross-owner gameplay order).
4. Add a native proof in [`@engine/test/simulation.cpp`](../../@engine/test/simulation.cpp); then the closing steps C1–C3 if authored config changes.

## Uncertain owners

- `@engine/src/game_view/service/game_view.cpp`: no current Outcome or Rule is projected there by type; the exact hook for a visible persisted field is inferred, not traced.
- `benchmark/engine-template.json`: may need updating when authored config shape changes; ownership of that update is not stated.
- Recipe 6 cheats differ: `CheatAvailabilityAtom` plus a separate `cheats` StateSchema record; trace them separately.
- Studio Space and Atmosphere editors (`@studio/src/space-authoring`, `@studio/src/atmosphere-authoring`) were not traced for recipe 7; they follow the same form rules but their draft/validation owners differ.
