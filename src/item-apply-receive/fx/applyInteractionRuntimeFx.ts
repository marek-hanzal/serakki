import { prepareLineSelectionFx } from "~/production-line/fx/prepareLineSelectionFx";
import type { LineSelectionPool } from "~/production-line/type/LineSelectionPool";

import { Effect, Option } from "effect";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import { assertOwnerIdleFx } from "~/production-job/fx/assertOwnerIdleFx";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { InputRun } from "~/production-input/type/InputRun";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import { selectImmediateLineFx } from "~/production-line/fx/selectImmediateLineFx";
import { LineNotFoundError } from "~/production-line/error/LineNotFoundError";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { applyImmediateLineInputsFx } from "~/production-input/fx/applyImmediateLineInputsFx";
import { withOutcomeCascadeFx } from "~/outcome/fx/withOutcomeCascadeFx";
import { withLineSelectionUnlocksFx } from "~/production-line/fx/withLineSelectionUnlocksFx";
import { InteractionUnavailableError } from "~/item-apply-receive/error/InteractionUnavailableError";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

interface PreparedBranch {
	readonly branch: "dragged" | "target";
	readonly subject: BoardRuntimeItemSchema.Type;
	readonly executionUid: string;
	readonly input: readonly InputRun.Plan[];
	readonly outcome?: resolveOutcomeTableFx.Result;
}

/** Both branches observe one pre-Apply/Receive world. Ordered claims deliberately do no backtracking. */
export const applyInteractionRuntimeFx = Effect.fnUntraced(
	function* ({
		rule,
		runtime,
		source,
		target,
		visitedInteractions,
	}: {
		readonly rule: InteractionSchema.Type;
		readonly ruleIndex: number;
		readonly runtime: RuntimeSchema.Type;
		readonly source: BoardRuntimeItemSchema.Type;
		readonly target: BoardRuntimeItemSchema.Type;
		readonly visitedInteractions?: ReadonlySet<string>;
	}) {
		if (rule.on === "apply")
			yield* assertOwnerIdleFx({
				ownerItemId: source.id,
				runtime,
			});
		const owner = rule.on === "receive" ? target : source;
		const conditionRuntime = yield* readRuntimeFx();
		const availability = yield* evaluateConditionGateFx({
			definitions: owner.item,
			conditionUid: rule.available,
			runtime: conditionRuntime,
			contextRuntime: runtime,
			origin: owner.location,
			subjectItemId: owner.id,
			subject: owner,
		});
		if (rule.available !== undefined && !availability.active)
			return yield* new InteractionUnavailableError({
				interactionUid: rule.uid,
				reason: "availability-unmet",
				conditionUid: rule.available,
				ruleSetUid: availability.ruleSetUid,
				ruleIndex: availability.ruleIndex,
				hint: availability.hint,
			});
		const prepared: PreparedBranch[] = [];
		// The rule owner claims inputs and applies Outcomes before its counterparty.
		const order =
			rule.on === "apply"
				? ([
						"dragged",
						"target",
					] as const)
				: ([
						"target",
						"dragged",
					] as const);
		let selectionRuntime = runtime;
		for (const branch of order) {
			const references = branch === "dragged" ? rule.dragged : rule.receiver;
			if (references === undefined) continue;
			const subject = branch === "dragged" ? source : target;
			const pool: LineSelectionPool = {
				owner: {
					type: "item",
					itemId: owner.id,
					itemUid: owner.item.uid,
				},
				source: {
					type: "interaction",
					uid: rule.uid,
					branch,
				},
			};
			const selection = yield* prepareLineSelectionFx({
				pool,
				definitions: owner.item,
				references,
				runtime: selectionRuntime,
				conditionRuntime,
				origin: subject.location,
				subjectItemId: subject.id,
				subject,
			});
			selectionRuntime = selection.runtime;
			const candidates: selectImmediateLineFx.Candidate[] = [];
			for (const { lineUid, weight, available } of selection.references) {
				const line = owner.item.lines.find(({ uid }) => uid === lineUid);
				if (line === undefined)
					return yield* new LineNotFoundError({
						itemId: owner.id,
						lineUid,
					});
				candidates.push({
					line,
					weight,
					available,
					executionUid: readItemLineUseUidFn({
						type: "interaction",
						uid: rule.uid,
						branch,
						lineUid,
					}),
				});
			}
			const selected = yield* selectImmediateLineFx({
				definitions: owner.item,
				subjectItemId: subject.id,
				candidates,
				origin: subject.location,
				runtime: selectionRuntime,
				conditionRuntime,
				conditionSubject: subject,
				priorInput: prepared.flatMap(({ input }) => input),
			});
			if (selected === undefined)
				return yield* new InteractionUnavailableError({
					interactionUid: rule.uid,
					branch,
					reason: "no-ready-line",
				});
			prepared.push({
				branch,
				subject,
				executionUid: selected.executionUid,
				input: selected.input,
				outcome:
					selected.line.outcome === undefined
						? undefined
						: yield* resolveOutcomeTableFx({
								definitions: owner.item,
								ownerItemId: subject.id,
								origin: subject.location,
								placementOrigin: target.location,
								contextRuntime: runtime,
								subject,
								interactionTargetItemId: target.id,
								outcome: selected.line.outcome,
								selection: {
									pool,
									lineUid: selected.line.uid,
								},
							}),
			});
		}
		// All Counter payments precede all destructive input cleanup, across both branches.
		const paid = yield* applyImmediateLineInputsFx({
			lines: prepared.map(({ subject, executionUid, input }) => ({
				ownerItemId: subject.id,
				executionUid,
				input,
			})),
			runtime: selectionRuntime,
		});
		let draft = paid.runtime;
		const runtimeItemIndex = Option.getOrUndefined(
			yield* Effect.serviceOption(RuntimeItemIndexFx),
		);

		const facts: EngineFact[] = [
			...paid.facts,
		];
		// Advance before nested interactions; rejection discards this cursor along with the complete draft.
		// A profiled contact updates one cursor without allocating an Effect for every untouched Item.
		const interactionItems = draft.items.slice();
		const interactionIndex =
			runtimeItemIndex?.findSlotFn(draft.items, owner.id) ??
			draft.items.findIndex((item) => item.id === owner.id);
		if (interactionIndex !== -1) {
			const item = interactionItems[interactionIndex];
			interactionItems[interactionIndex] = yield* reviseRuntimeItemFx({
				item: {
					...item,
					interactionSequence: (item.interactionSequence ?? 0) + 1,
				},
			});
		}
		runtimeItemIndex?.shareTopologyFn(draft.items, interactionItems);
		draft = {
			...draft,
			items: interactionItems,
		};
		for (const { branch, subject, outcome } of prepared) {
			const liveIndex =
				runtimeItemIndex?.findSlotFn(draft.items, subject.id) ??
				draft.items.findIndex(({ id }) => id === subject.id);
			const live = draft.items[liveIndex];
			if (live?.location.scope !== "board" || live.item.uid !== subject.item.uid)
				return yield* new InteractionUnavailableError({
					interactionUid: rule.uid,
					branch,
					reason: "subject-changed",
				});
			if (outcome === undefined) continue;
			const applied = yield* applyOutcomeTableFx({
				ownershipRuntime: runtime,
				outcome,
				runtime: draft,
				visitedInteractions,
			});
			if (applied.type === "block") return yield* Effect.fail(applied.error);

			draft = applied.runtime;
			if (applied.effects.length > 0)
				facts.push({
					type: "outcome:applied",
					originItemId: subject.id,
					effects: applied.effects,
				});
		}
		return {
			runtime: draft,
			facts,
		};
	},
	(program) => withLineSelectionUnlocksFx(withOutcomeCascadeFx(program)),
);
