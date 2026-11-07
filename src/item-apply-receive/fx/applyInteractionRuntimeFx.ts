import { prepareLineSelectionFx } from "~/production-line/fx/prepareLineSelectionFx";
import type { LineSelectionPool } from "~/production-line/type/LineSelectionPool";

import { Effect, Option } from "effect";
import { match } from "ts-pattern";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import { assertOwnerIdleFx } from "~/production-job/fx/assertOwnerIdleFx";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import { selectImmediateLineFx } from "~/production-line/fx/selectImmediateLineFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { applyLineInputsFx } from "~/production-input/fx/applyLineInputsFx";
import { withOutcomeCascadeFx } from "~/outcome/fx/withOutcomeCascadeFx";
import { InteractionUnavailableError } from "~/item-apply-receive/error/InteractionUnavailableError";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

interface PreparedBranch {
	readonly branch: "dragged" | "target";
	readonly subject: RuntimeItemSchema.Type;
	readonly outcome?: resolveOutcomeTableFx.Result;
}

const assertInteractionAvailabilityFx = Effect.fnUntraced(function* ({
	rule,
	conditionUid,
	owner,
	subject,
	branch,
	conditionRuntime,
	contextRuntime,
}: {
	readonly rule: InteractionSchema.Type;
	readonly conditionUid: string;
	readonly owner: RuntimeItemSchema.Type;
	readonly subject: RuntimeItemSchema.Type;
	readonly branch?: PreparedBranch["branch"];
	readonly conditionRuntime: RuntimeSchema.Type;
	readonly contextRuntime: RuntimeSchema.Type;
}) {
	const availability = yield* evaluateConditionGateFx({
		definitions: owner.item,
		conditionUid,
		runtime: conditionRuntime,
		contextRuntime,
		origin: subject.location,
		subjectItemId: subject.id,
		subject,
	});
	if (!availability.active)
		return yield* new InteractionUnavailableError({
			interactionUid: rule.uid,
			branch,
			reason: "availability-unmet",
			conditionUid,
			ruleSetUid: availability.ruleSetUid,
			ruleIndex: availability.ruleIndex,
			hint: availability.hint,
		});
});

/** Both branches observe one pre-Apply/Receive world. Ordered claims deliberately do no backtracking. */
export const applyInteractionRuntimeFx = Effect.fnUntraced(
	// Selection, disjoint claims, payment and ordered Outcomes share one atomic attempt.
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
		readonly source: RuntimeItemSchema.Type;
		readonly target: RuntimeItemSchema.Type;
		readonly visitedInteractions?: ReadonlySet<string>;
	}) {
		if (rule.on === "apply")
			yield* assertOwnerIdleFx({
				ownerItemId: source.id,
				runtime,
			});
		const { owner, order } = match(rule.on)
			.with("apply", () => ({
				owner: source,
				order: [
					"dragged",
					"target",
				] as const,
			}))
			.with("receive", () => ({
				owner: target,
				order: [
					"target",
					"dragged",
				] as const,
			}))
			.exhaustive();
		const conditionRuntime = yield* readRuntimeFx();
		if (rule.available !== undefined)
			yield* assertInteractionAvailabilityFx({
				rule,
				conditionUid: rule.available,
				owner,
				subject: owner,
				conditionRuntime,
				contextRuntime: runtime,
			});
		const prepared: PreparedBranch[] = [];
		const payments: Parameters<typeof applyLineInputsFx>[0]["lines"][number][] = [];
		// The rule owner claims inputs and applies Outcomes before its counterparty.
		let selectionRuntime = runtime;
		for (const branch of order) {
			const { action, subject } = match(branch)
				.with("dragged", () => ({
					action: rule.dragged,
					subject: source,
				}))
				.with("target", () => ({
					action: rule.receiver,
					subject: target,
				}))
				.exhaustive();
			if (action === undefined) continue;
			const context = {
				definitions: owner.item,
				ownerItemId: subject.id,
				origin: subject.location,
				placementOrigin: target.location,
				contextRuntime: runtime,
				subject,
				interactionTargetItemId: target.id,
			};
			if (!Array.isArray(action)) {
				// An unavailable participant rejects the interaction before either branch settles.
				const available = action.available;
				if (available !== undefined)
					yield* assertInteractionAvailabilityFx({
						rule,
						conditionUid: available,
						owner,
						subject,
						branch,
						conditionRuntime,
						contextRuntime: selectionRuntime,
					});
				prepared.push({
					branch,
					subject,
					outcome: yield* resolveOutcomeTableFx({
						...context,
						outcome:
							available === undefined
								? action
								: {
										type: "sequence",
										outcome: action.outcome,
									},
						direct: true,
					}),
				});
				continue;
			}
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
				candidates: action,
				readLineUidFn: ({ uid }) => uid,
				runtime: selectionRuntime,
				conditionRuntime,
				origin: subject.location,
				subjectItemId: subject.id,
				subject,
			});
			selectionRuntime = selection.runtime;
			const candidates = selection.candidates.map((line) => ({
				line,
				weight: line.weight,
				available: line.available,
				executionUid: readItemLineUseUidFn({
					type: "interaction",
					uid: rule.uid,
					branch,
					lineUid: line.uid,
				}),
			}));
			const selected = yield* selectImmediateLineFx({
				definitions: owner.item,
				subjectItemId: subject.id,
				candidates,
				origin: subject.location,
				runtime: selectionRuntime,
				conditionRuntime,
				conditionSubject: subject,
				priorInput: payments.flatMap(({ input }) => input),
			});
			if (selected === undefined)
				return yield* new InteractionUnavailableError({
					interactionUid: rule.uid,
					branch,
					reason: "no-ready-line",
				});
			if (selected.input.length > 0)
				payments.push({
					ownerItemId: subject.id,
					executionUid: selected.executionUid,
					input: selected.input,
				});
			prepared.push({
				branch,
				subject,
				outcome:
					selected.line.outcome === undefined
						? undefined
						: yield* resolveOutcomeTableFx({
								...context,
								outcome: selected.line.outcome,
								selection: {
									pool,
									lineUid: selected.line.uid,
								},
							}),
			});
		}
		// All Counter payments precede all destructive input cleanup, across both branches.
		const paid =
			payments.length === 0
				? undefined
				: yield* applyLineInputsFx({
						lines: payments,
						runtime: selectionRuntime,
					});
		let draft = paid?.runtime ?? selectionRuntime;
		const runtimeItemIndex = Option.getOrUndefined(
			yield* Effect.serviceOption(RuntimeItemIndexFx),
		);

		const facts: EngineFact[] = [
			...(paid?.facts ?? []),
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
			if (live === undefined || live.item.uid !== subject.item.uid)
				return yield* new InteractionUnavailableError({
					interactionUid: rule.uid,
					branch,
					reason: "subject-changed",
				});
			if (outcome === undefined) continue;
			const applied = yield* applyOutcomeTableFx({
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
	(program) => withOutcomeCascadeFx(program),
);
