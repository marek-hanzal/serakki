# Extending Serakki

Ordered change lists for recurring extensions. Paths are repo-relative. Each step names the owner and what changes there; semantics stay in the linked contracts. Pre-release there is no backward compatibility: update content, schemas and fixtures in the same change ([version.md](version.md)).

Shared closing steps referenced below as **content**:

- C1. Update affected `project/*/project.json` content (`serakki`, `serakki-mini`, `serakki-press`, `serakki-tutorial`, `serakki-web`).
- C2. Regenerate each `project/<name>/schema.json` when an authored schema changed: `mise -C @cli run run -- game schema --output <abs path to project/<name>/schema.json>`.
- C3. Update synthetic test fixtures that construct the changed shape (search `@*/test` for an existing sibling literal).

Validation follows [testing.md](testing.md): focused tests, then `mise -C @engine run test` + `test-sanitize`, `mise -C @game run check`, `mise -C @studio run check`, `mise -C @web run check`, `mise -C @cli run check` as touched; root `mise run check` runs all.

## 1. New Outcome type

Trace `space-reset` for a command record and a reference, or `counter-transfer` for state scoped to the plan.

1. `docs/game/game.md` — gameplay semantics first (Outcomes and randomness, or the owning section).
2. `@game/src/outcome/schema/<Name>OutcomeSchema.ts` — new strict Zod variant with `.meta({ id })` and `.describe()` texts; field texts are also the Studio ⓘ (step 16).
3. `@game/src/outcome/schema/OutcomeEnumSchema.ts` — add the tag; `@game/src/outcome/schema/OutcomeSchema.ts` — add to the union and its description.
4. `@studio/src/game-config-validation/fn/validateConfigReferencesFn.ts` — reference checks, only if the Outcome names a UID.
5. `@studio/src/game-config/fn/optimizeGameConfigFn.ts`, `@studio/src/outcome/fn/optimizeOutcomeTableFn.ts` — normally untouched (they rearrange leaves generically); change only if the new type merges or simplifies.
6. [Construct operand positions](../skb3.md#constructconfig-records) and [TS layout](../../@game/src/skb3-config/constant/ConstructLayout.ts) — add the Effect's operand record. The CoreGameConfig projection strips presentation-only fields.
7. Define the compiled value in `@engine/src/outcome/schema/` and add it to [Operation](../../@engine/src/outcome/schema/operation.hpp).
8. [Outcome compilation](../../@engine/src/outcome/fn/compile.cpp) lowers the authored tag and resolves references at their admission boundary.
9. [Outcome Plan schema](../../@engine/src/outcome-plan/schema/effect.hpp) — an effect value when selection captures data for application.
10. [Outcome selection](../../@engine/src/outcome-plan/fn/select.cpp) — resolve the effect and its pinned inputs.
11. [Outcome application](../../@engine/src/outcome/fn/apply.cpp) dispatches the step to its [domain writer](../domains/engine.md#ownership).
12. If the operation produces a presented result, add its record as described in [recipe 3](#3-new-committed-record).
13. Persisted state — only if the Outcome adds canonical World data: follow recipe 5.
14. Prove the behavior at its owner in `@engine/test/` or `@game/test/outcome/`.
15. Studio presentation: `@studio/src/outcome/fn/readOutcomePresentationFn.ts` (label, summary, search terms) and `@studio/src/outcome/ui/OutcomeOption.tsx` (reference chips); the Edit lists and the read-only Item View both render these rows.
16. Studio authoring: `@studio/src/production-authoring/ui/OutcomeList.tsx` (type label in the panel title), `readOutcomeAddOptionsFn.tsx` (plus-menu label + default), `OutcomeFields.tsx` (field form, each control passing its schema `field`; a non-trivial form lives in its own `<Kind>OutcomeFields.tsx`), `ProductionLineOption.tsx` (summaries). Follow [studio-control.md](../domains/studio-control.md).
17. `docs/mcp/gameplay-outcomes.md` — the Outcome table row.
18. `wiki/studio/outcomes.md` (and `wiki/studio/outcome-flow.md` if plan semantics change) — public author documentation.
19. Content C1–C3.
20. Validate: `mise -C @engine run test`, `mise -C @game run test -- test/outcome`, `mise -C @studio run test -- test/production-authoring`, then module `check`s.

## 2. New Condition Rule kind

Example to trace: `in-space` (reference) or `atmosphere-phase` (nested scope).

1. `docs/game/game.md` — Rule semantics (Conditions, In Space and Pattern Rules).
2. `@game/src/rule/schema/RuleSchema.ts` — new union member extended with the shared `fields` (`not`, `hint`); a large schema gets its own file beside `PatternRuleSchema.ts` or in its owning domain (`@game/src/counter/schema/CounterRuleSchema.ts`).
3. `@studio/src/game-config-validation/fn/validateConfigReferencesFn.ts` — reference checks, if the Rule names a UID.
4. [Construct operand positions](../skb3.md#constructconfig-records) and [TS layout](../../@game/src/skb3-config/constant/ConstructLayout.ts) — add the Rule's operand record. The CoreGameConfig projection strips presentation-only fields.
5. Add the compiled [Operation](../../@engine/src/condition/schema/operation.hpp) and its [Operand](../../@engine/src/condition/schema/operand.hpp).
6. [Condition compilation](../../@engine/src/condition/fn/compile.cpp) binds the rule and admits its references before creating a Session.
7. [Condition evaluation](../../@engine/src/condition/fn/evaluate.cpp) selects the deciding rule.
8. Prove the Rule in the affected native or Game Condition tests.
9. `@studio/src/condition/fn/optimizeConditionsFn.ts` — only if the Rule simplifies or merges.
10. `@studio/src/rule/constant/RuleTypeOptions.ts` — type option (icon, short description); `@studio/src/rule/ui/readRuleAddOptionsFn.tsx` — default value; `@studio/src/rule/ui/RulePredicateFields.tsx` — fields; `@studio/src/rule/ui/readRuleSentenceFn.tsx` — summary text.
11. `docs/mcp/gameplay-rules.md` and `wiki/studio/rules.md`; deletion blockers derive from step 3.
12. Content C1–C3. Validate: `mise -C @engine run test`, `mise -C @studio run test -- test/condition`, module `check`s.

## 3. New committed record

Command records describe one commit for presentation only: audio cues, Detail and Board visuals. They never reach the command reply. Trace [`ResetRecord`](../../@engine/src/space-record/schema/reset_record.hpp) → [presentation collection](../../@engine/src/presentation/fn/collect.cpp).

1. Define the struct in `@engine/src/<domain>-record/schema/` and add it to [`Record`](../../@engine/src/record/schema/record.hpp).
2. Append the Record at the operation's writer, as in [Space reset](../../@engine/src/space-reset/fn/replace.cpp).
3. Select records for presentation through [`record::select`](../../@engine/src/record/fn/select.hpp) during [command settlement](../../@engine/src/session/fn/command.cpp).
4. Consume the record in [presentation preparation](../../@engine/src/presentation/fn/prepare.cpp) or [collection](../../@engine/src/presentation/fn/collect.cpp).
5. For an assignable sound, add the [cue sound](../../@engine/src/presentation-fact/schema/sound.hpp) and its name in `@game/src/game-event/schema/GameEventEnumSchema.ts`, then update `@game/src/sfx-event/schema/SfxEventEnumSchema.ts`, the audio hint decoder in `@game/src/engine-worker/fn/decodeEngineMessageFn.ts`, the label in `@studio/src/sfx-authoring/constant/SfxEventPresentation.ts`, the [wire specification](../skb3.md) and content C2. See the [SFX contract](../game/presentation.md#sfx).
6. For a Board visual, trace [presentation collection](../../@engine/src/presentation/fn/collect.cpp) → `@game/src/game-view/schema/GameViewSchema.ts` → `@game/src/game-scene/ui/useBoardSurfaceController.ts`.
7. Prove the presented result through the affected engine scenario (a `publication.read` view or hint). When encoding changes, prove the codec boundary in `@game/test/engine-worker/fn/engineMessageCodec.test.ts`.
8. Validate: `mise -C @engine run test`, `mise -C @game run test -- test/engine-worker`, module `check`s.

## 4. New Game Worker protocol operation

Steps live in [game-worker.md](../domains/game-worker.md#changing-this-island) (protocol schema, server admission, execution owner, client settlement class) and, for a new engine command or query, [engine-worker.md](../domains/engine-worker.md#changing-this-island). Exact files:

1. `@game/src/game-worker/schema/GameWorkerProtocolSchema.ts`
2. `@game/src/game-worker/fx/createGameWorkerServerFx.ts`
3. `@game/src/engine-worker/fx/createEngineWorkerExecutionFx.ts`
4. `@game/src/game-worker/fx/createGameWorkerClientFx.ts`
5. For an engine op, document its layout in `docs/skb3.md` and mirror its code in the matching [C++ operation schema](../domains/engine-worker.md) and `@game/src/engine-worker/constant/Skb3.ts`. Update `@game/src/engine-worker/fn/encodeEngineMessageFn.ts`, `@game/src/engine-worker/fn/decodeEngineMessageFn.ts`, and the matching [command dispatch](../../@engine/src/skb3-command/fn/dispatch.cpp), [Session query](../../@engine/src/session/fn/query.cpp) or [control handler](../../@engine/src/skb3-control/fn/handle.cpp).
6. Add the row to the operations table in `docs/domains/game-worker.md`.
7. Validate: `mise -C @engine run test` (engine op), `mise -C @game run test -- test/game-worker test/engine-worker`, `mise -C @web run test -- test/engine-worker` (WASM host), module `check`s.

## 5. New persisted World field

Use these owners alongside the [persisted World state map](../domains/engine.md#adding-persisted-world-state).

1. `@game/src/game-persistence/schema/StateItemSchema.ts` — when the field is per Item rather than per World.
2. Add its invariants to the [State validator](../../@engine/src/session-state/fn/validate.hpp) when needed.
3. For a visible value, update the [C++ projection owner](../domains/engine.md#ownership) and `@game/src/game-view/schema/GameViewSchema.ts`.
4. Save fixtures: State literals in Game tests (`grep -rl "currentSpace:" @game/test`, e.g. `@game/test/game-persistence/fx/SerakkiSaveCodec.test.ts`, `@game/test/game-persistence/fx/fromStateFx.test.ts`). No migration ([version.md](version.md)).
5. Validate: `mise -C @engine run test` + `test-sanitize`, `mise -C @game run test -- test/game-persistence test/engine-worker`, module `check`s.

## 6. New player preference reaching the Worker/engine

Example to trace: Simple mode (`simpleMode`). Preferences are host state, never saved in World State ([game-worker.md](../domains/game-worker.md#projection-and-traffic)).

1. `docs/game/presentation.md` — Player settings section.
2. `@game/src/settings/schema/PlayerPreferencesSchema.ts` — stored field with default; Game's player schema extends `PreferencesSchema.ts`, which holds what every desktop app stores.
3. No patch or merge change: `@game/src/settings/type/PreferencesPatch.ts` derives the patch from the snapshot, and `@game/src/settings/fx/createPreferencesFx.ts` merges and validates it against the schema.
4. Backend transport needs no change: `@game/src/settings/serverfn/preferencesReadFn.ts` / `preferencesWriteFn.ts` carry the whole snapshot and patch for any desktop backend through `@game/src/settings/fx/createHttpPreferencesFx.ts`.
5. Renderer state: `@game/src/settings/atom/SimpleModePreferenceAtom.ts`, `setSimpleModePreferenceAtom.ts`, `@game/src/settings/fx/bootstrapPlayerPreferencesFx.ts` (called from `@game/src/renderer/fx/bootstrapRendererFx.ts`).
6. Settings UI: `@game/src/settings/ui/usePlayerSettings.ts` admits the write as a `preference` command (`@game/src/settings/type/SettingsCommand.ts`); `SettingsSimpleMode.tsx`, `SettingsGame.tsx`.
7. Session open: `@game/src/installed-game/fx/createGameFx.ts` (initial `preferences`; `InstalledGameLayer` provides its captured services).
8. Live change: `@game/src/installed-game/fx/bindInstalledGamePreferencesFx.ts` — subscribe and compare the new field.
9. Protocol: `@game/src/game-worker/schema/GameWorkerProtocolSchema.ts` — `openSchema.shape.preferences` (reused by `session.preferences`); `@game/src/game-worker/fx/createGameWorkerServerFx.ts` if the server reads it.
10. `@game/src/engine-worker/fx/createEngineWorkerExecutionFx.ts` — forwards `open.preferences` to engine create and the `session.preferences` command; usually unchanged.
11. Read the preference in the [Construct reader](../../@engine/src/skb3-construct/fn/read.cpp). [Session creation](../../@engine/src/session/fn/create.cpp) initializes it, and the [`session_preferences` command](../../@engine/src/skb3-command/fn/dispatch.cpp) changes it. The command [Draft](../../@engine/src/session/schema/draft.hpp) carries the candidate. [Session](../../@engine/src/session/schema/session.hpp) owns the committed value.
12. Every other session creator must supply the field: `@game/src/playable-game/fx/createExampleGameFx.ts` with its callers `@game/src/game-onboarding/fx/createTutorialGameFx.ts` and `@web/src/demo-game/fx/createDemoGameFx.ts` (the production demo's default; `@web/src/board-demo/fx/createDemoBoardFx.ts` forwards the Board demo's value), `@studio/src/game-config-validation/fx/validateStartStateFx.ts`, `@studio/src/studio-board/fx/createStudioBoardGameFx.ts`, and test support `createEngineFixtureFx.ts` in `@game/test/engine-worker/support/`, `@studio/test/engine-worker/support/`, `@web/test/engine-worker/support/`.
13. Validate: `mise -C @engine run test`, `mise -C @game run check`, `mise -C @studio run check`, `mise -C @web run check`.

## 7. New Studio editor field for an existing schema field

No Game schema change, so no C2. Rules: [studio-control.md](../domains/studio-control.md).

1. Locate the owner schema (`@game/src/item-definition/schema/ItemSchema.ts`, `@game/src/space/schema/SpaceSchema.ts`, Line/Outcome schemas). Its `.describe()` text and numeric bounds are the control's ⓘ and limits; write or fix them there so they serve Studio and MCP ([studio-control.md](../domains/studio-control.md#editor-surface-rules)).
2. Draft default: `@studio/src/item-authoring/fn/createDraftFn.ts` (Item); a nested entry's default lives in the control that adds it (`@studio/src/item-authoring/ui/ProductionBindingsControl.tsx` Lines, `@studio/src/production-authoring/ui/InputsControl.tsx` inputs, `@studio/src/production-authoring/ui/readOutcomeAddOptionsFn.tsx` Outcomes, `createPlanFn` in `@studio/src/production-authoring/ui/OutcomeControl.tsx` Outcome plans, `@studio/src/production-authoring/ui/RollList.tsx` Rolls, `@studio/src/production-authoring/ui/OutcomeSetsControl.tsx` weighted sets), except Intervals, whose default `@studio/src/production-authoring/fn/createIntervalFn.ts` serves both the Interval collection and capability seeding (`useCapabilitySeeding.ts`) — only for required fields.
3. Draft ↔ saved shape: `@studio/src/item-authoring/schema/createFormSchema.ts`, `@studio/src/item-authoring/fn/prepareItemForSaveFn.ts` — only if the draft differs from the saved value.
4. Field: a control bound to the Item draft (`useFormSession()` `value` with `editFn`/`updateFn`) that passes the schema field as `field={…}` instead of copying `description`, `min` or `max`, in the section detail (e.g. `@studio/src/item-authoring/ui/ItemInterfaceField.tsx` inside `IdentitySection.tsx`; Lines `@studio/src/production-authoring/ui/ProductionFields.tsx`; Outcomes `OutcomeFields.tsx`). Nested objects open a `StudioFormDetailPanel`.
5. Validation display: `@studio/src/item-authoring/fn/readSectionForPathFn.ts` maps a new top-level path to its section; `@studio/src/item-authoring/ui/useFormValidation.ts` reads a control's issues and failed-Save focus at the schema path its parent passes down; Outcome unions `@studio/src/production-authoring/fn/readOutcomeSchemaIssuesFn.ts`.
6. Read-only facts, if shown: `@studio/src/studio-control/ui/FactList.tsx` with `@studio/src/studio-control/ui/Fact.tsx`.
7. MCP item patch, if editable via `edit_items`: `@studio/src/item-authoring/schema/ItemPatchSchema.ts`.
8. Validate: `mise -C @studio run test -- test/item-authoring` (or the touched domain), `mise -C @studio run check`.

## 8. New MCP tool

Owners and invariants: [authoring-mcp.md](../domains/authoring-mcp.md).

1. Input schema: inline in the family file or `@studio/src/authoring-mcp/schema/<Name>InputSchema.ts`, strict, with `$id: "urn:serakki:schema:mcp:…"`, `title`, `description`; a write takes the current `token` (`OpaqueIdSchema`), a read takes none.
2. Large or serialized input: limits in `@studio/src/authoring-mcp/constant/McpInputLimits.ts`, parsing through `@studio/src/authoring-mcp/fx/parseToolInputJsonFx.ts`.
3. Operation: `@studio/src/authoring-mcp/fx/<verb><Noun>Fx.ts`; writes go through `commitProjectConfigFx.ts` then `notifyProjectChangedFx.ts` inside `writeProjectFx` and return only their receipt fields; reads return one JSON document with the current `token` through `readMcpJsonResultFn.ts`; failures stay typed and reach `readToolFailureResultFn.ts`.
4. Registration: `server.registerTool(name, { description, inputSchema, annotations: StudioToolAnnotations.* }, …)` in the matching `@studio/src/authoring-mcp/fx/register*ToolsFx.ts`; a new family is wired into `@studio/src/authoring-mcp/fx/createServerFx.ts`. Annotation vocabulary: `@studio/src/authoring-mcp/constant/StudioToolAnnotations.ts` (no new values without need).
5. Knowledge: a workflow the tool description cannot carry goes into the owning `docs/mcp/*.md` topic; a new topic registers in `@studio/src/authoring-mcp/constant/KnowledgeCatalog.ts`.
6. Product scenario: `@studio/test/authoring-mcp/http/<tool>.test.ts`, using `@studio/test/authoring-mcp/http/support/`.
7. Validate: `mise -C @studio run test -- test/authoring-mcp`, `mise -C @studio run check`.

## 9. New per-step behavior

1. Use the simulation's [phase writers](../../@engine/src/simulation/fn/step.cpp).
2. Run the phase from [`simulation::advance`](../../@engine/src/simulation/fn/advance.cpp) in fixed-step order.
3. Document the new order in [game.md "Step phases"](../game/game.md#step-phases) (cross-owner gameplay order).
4. Prove the changed phase at its owner and run content C1–C3 if authored config changes.

## Uncertain owners

- `benchmark/engine-template.json`: may need updating when authored config shape changes; ownership of that update is not stated.
- Cheats (`CheatAvailabilityAtom`): recipe 6 steps 7–12 do not apply ([game.md](../game/game.md#cheats-and-speed-up)); UI gates: [presentation.md](../game/presentation.md#cheat-controls).
- Studio Space and Atmosphere editors (`@studio/src/space-authoring`, `@studio/src/atmosphere-authoring`) keep their draft in [`useStudioCatalogEntryDraft`](../../@studio/src/authoring-session/ui/useStudioCatalogEntryDraft.ts) like Items, through `useSpaceFormController` and `useStudioAtmosphereFormController`; recipe 7 names only Item owners for draft defaults, fields and validation display, and was not traced for them.
